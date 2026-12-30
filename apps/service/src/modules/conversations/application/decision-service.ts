import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  criticalCategoryFor,
  decisionTopicFor,
  Duties,
  heldToCap,
  OTHER_TOPIC,
  RoleCards,
  type DecisionTopicKey,
  type SessionRole,
} from "../../people/index.js";
import {
  answerForUserProblems,
  answerGivenBy,
  closedDecisionRefusal,
  decisionSummary,
  firstPutToInAutoMode,
  hasOptions,
  isApproval,
  isOnTask,
  type Answerer,
  formAnswerWords,
  type AutoModeRouting,
  type Decision,
  type DecisionAnswer,
  type DecisionDraft,
  type GivenAnswer,
} from "../domain/decision.js";
import { autoModeSwitchOf, type AskedIn } from "../domain/auto-mode-switch.js";
import { DecisionNotFound } from "../domain/decision-not-found.js";
import { valueOnSubject } from "../domain/office-tool-ruling.js";
import { latestWriter } from "../domain/message.js";
import { isPersonsThread, type Home, type StartedByTool, type Thread } from "../domain/thread.js";
import { userWords } from "../domain/user.js";
import {
  closeDecision,
  dismissDecision,
  openDecision,
  openDecisionOf,
  recordDecisionAnswer,
  SHAPING_DECISION_ON_A_TASK,
  type InitiativeThreadKind,
} from "../domain/thread-changes.js";
import { ThreadRefused } from "../domain/thread-refused.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { ThreadRunner } from "./thread-runner.js";
import { WorkRecords } from "./work-records.js";

/**
 * A Decision waiting on the user, with the Initiative it is about when it is on no Task, or the
 * Shelf tool that started the chat Thread it is in.
 */
export type DecisionWaitingOnTheUser = Decision & {
  readonly initiativeId?: string;
  readonly startedByTool?: StartedByTool;
};

/**
 * A Decision routed in Auto mode as a History reads it: to whom it was put, each pass-on with its
 * critical category, and who answered.
 */
export interface AutoModeRecord {
  readonly decisionId: string;
  readonly at: Date;
  readonly topicWords: string;
  readonly putTo: string | undefined;
  readonly passedOn: readonly {
    readonly name: string;
    readonly at: Date;
    readonly criticalWords: string | undefined;
  }[];
  readonly answered: { readonly at: Date; readonly by: string } | undefined;
  readonly question: string | undefined;
  readonly choice: string | undefined;
  readonly closedAt: Date | undefined;
}

/**
 * A Decision just opened, the home of the Thread it was opened in and, on an Initiative, which of
 * its Threads that is.
 */
export interface OpenedDecision {
  readonly decision: Decision;
  readonly home: Home;
  readonly initiativeThread?: InitiativeThreadKind | undefined;
}

/**
 * The Decisions use cases (spec §2.4): an Agent opens one in the Thread it works in on a Task, and
 * the user answers it there. Nothing waits in a tool call meanwhile: opening returns at once, and
 * the answer reaches the asking session as its next message.
 */
@Injectable()
export class DecisionService {
  constructor(
    private readonly repository: ThreadRepository,
    private readonly runner: ThreadRunner,
    private readonly events: EventBus,
    private readonly work: WorkRecords,
    private readonly roleCards: RoleCards,
    private readonly duties: Duties,
  ) {}

  /**
   * Opens a Decision in the Thread whose engine session is `sessionId`, on the Thread's Task, or in
   * an Initiative's planning Thread on `taskId`, one of the Initiative's Tasks; in an Initiative's
   * Thread naming no Task, on the Initiative as a whole, one at a time; or in a person's chat on no
   * Task, where it waits on the user inline (spec §2.7). Refused for a session no Thread has now,
   * while the Thread waits on another on the same Task (or on no Task; in a chat, on any), for a
   * Task outside the Initiative, for any Task in the shaping Thread, and with what is asked wrong,
   * such as an Attachment that isn't the Task's, or the Initiative's on no Task.
   *
   * A form an Agent opens in a Stage Thread or a planning Thread in Auto mode, put to nobody, is
   * put to the holder of its `topic`'s duty instead of the user (`routedInAutoMode`, spec §2.1.5).
   */
  async open(
    sessionId: string,
    draft: DecisionDraft,
    {
      putTo,
      taskId,
      topic = OTHER_TOPIC,
    }: {
      readonly putTo?: string;
      readonly taskId?: string;
      readonly topic?: DecisionTopicKey;
    } = {},
  ): Promise<OpenedDecision> {
    const thread = await this.repository.findBySession(sessionId);
    if (!thread) throw new ThreadRefused(["The Office doesn't know this session's Thread."]);
    const initiativeThread = await this.initiativeThreadKind(thread);
    if (initiativeThread === "shaping" && taskId !== undefined) {
      throw new ThreadRefused([SHAPING_DECISION_ON_A_TASK]);
    }
    const attachmentsOfTheTask = await this.attachmentsToCheck(thread, draft, taskId);
    const id = randomUUID();
    const routing =
      putTo === undefined
        ? await this.routedInAutoMode(thread, draft, topic, { taskId, initiativeThread })
        : undefined;
    const { thread: waiting, event } = await this.repository.update(thread.id, (latest) =>
      openDecision(latest, {
        ...draft,
        ...(routing === undefined
          ? { putTo }
          : { putTo: routing.putTo, autoMode: routing.autoMode }),
        taskId,
        attachmentsOfTheTask,
        initiativeThread,
        id,
        askedAt: new Date(),
      }),
    );
    if (event) await this.events.publish(event);
    const decision = openDecisionOf(waiting, id);
    if (!decision) throw new Error(`Thread ${thread.id} opened no Decision.`);
    return { decision, home: waiting.home, initiativeThread };
  }

  /**
   * Who a form the Thread's Agent opens goes to in the user's place, when the switch it follows
   * (`autoModeSwitchOf`: a Stage Thread's or a planning Thread's) is in Auto mode; undefined for
   * any other Decision. The asker is passed over; nobody to answer leaves it on the user, with the
   * record of why.
   */
  private async routedInAutoMode(
    thread: Thread,
    { kind }: DecisionDraft,
    topic: DecisionTopicKey,
    asked: Omit<AskedIn, "thread" | "plansTheTask">,
  ): Promise<
    { readonly putTo: string | undefined; readonly autoMode: AutoModeRouting } | undefined
  > {
    if ((kind ?? "form") !== "form") return undefined;
    if (!(await this.inAutoMode(thread, asked))) return undefined;
    const { answer, passedOver } = await this.duties.answererInAutoMode(topic, [
      thread.session?.roleKey ?? thread.roleKey,
    ]);
    return {
      putTo: answer?.roleKey,
      autoMode: { topic, duty: answer?.duty, fellBack: answer?.fellBack ?? false, passedOver },
    };
  }

  /** Whether the Auto mode switch a form asked in the Thread follows is on now (spec §2.1.5). */
  private async inAutoMode(
    thread: Thread,
    asked: Omit<AskedIn, "thread" | "plansTheTask">,
  ): Promise<boolean> {
    const { home } = thread;
    const plansTheTask =
      home.kind === "task" &&
      isPersonsThread(thread) &&
      (await this.work.plansTask(home.taskId, thread.roleKey));
    const autoModeSwitch = autoModeSwitchOf({ thread, ...asked, plansTheTask });
    if (autoModeSwitch === undefined) return false;
    return autoModeSwitch.kind === "task"
      ? this.work.taskAutoMode(autoModeSwitch.taskId)
      : this.work.initiativeAutoMode(autoModeSwitch.initiativeId);
  }

  /**
   * Answers the Decision for the user, as the person whose engine session is `sessionId`, when the
   * user asked them to in that Thread (spec §2.4): the person's word is trusted, and the answer is
   * recorded as given at the user's request, by the user who wrote the latest message in that
   * Thread, then follows every rule of `answer`; answers the Decision as answered. Refused outside a
   * Thread the user talks to them in, for a Decision put to a Consultant, one in the person's
   * own Thread, and an approval of a call their Authority doesn't let them give (`answerForUserProblems`).
   */
  async answerForUser(sessionId: string, id: string, answer: DecisionAnswer): Promise<Decision> {
    const caller = await this.repository.findBySession(sessionId);
    if (!caller) throw new ThreadRefused(["The Office doesn't know this session's Thread."]);
    const decision = await this.repository.decision(id);
    if (!decision) throw new DecisionNotFound(id);
    const person = await this.roleCards.find(caller.roleKey);
    const problems = answerForUserProblems(decision, caller, {
      approvesHeldCalls: person !== undefined && approvesHeldCalls(caller.roleKey, person),
    });
    if (problems.length > 0) throw new ThreadRefused(problems);
    const user = latestWriter(await this.repository.messages(caller.id)) ?? null;
    await this.answer(id, answer, {
      kind: "at-users-request",
      roleKey: caller.roleKey,
      threadId: caller.id,
      user,
      name: person?.card.name ?? caller.roleKey,
    });
    return (await this.repository.decision(id)) ?? decision;
  }

  /**
   * Answers the Decision as `answerer`: a user, any signed-in one, as Decisions are shared; the
   * Consultant it was put to, a person the user asked to answer it for them, or The Office. The
   * person who asked takes the answer in its Thread as their next message.
   * The answer to The Office's Decision, or to one in a Stage Thread, goes to the Task's Pipeline
   * instead, which runs on from it, even when given while the asking Stage still runs: the
   * Pipeline reads it as the Stage ends. Refused once it is answered, and while the person is
   * still answering, and once it is closed. The user's dismissal closes it as answered at once, so
   * it leaves Needs you, but the person learns of it only with the user's next message in the
   * Thread; it is refused where something waits on the answer (`dismissProblems`).
   */
  async answer(id: string, answer: DecisionAnswer, answerer: Answerer): Promise<Thread> {
    const decision = await this.repository.decision(id);
    if (!decision) throw new DecisionNotFound(id);
    if (decision.answer) throw new ThreadRefused(["This Decision is answered already."]);
    if (decision.closedAt) throw new ThreadRefused([closedDecisionRefusal(decision)]);
    if (answer.kind === "dismissed") return this.dismiss(decision, answer, answerer);
    const thread = await this.repository.find(decision.threadId);
    if (!thread) throw new Error(`Decision ${id}'s Thread is gone.`);
    if (decision.roleKey !== undefined && !thread.stageThread) {
      return this.runner.answerDecision(decision.threadId, id, answer, answerer);
    }
    const { thread: answered, event } = await this.repository.update(thread.id, (latest) =>
      recordDecisionAnswer(latest, {
        decisionId: id,
        answer,
        messageId: randomUUID(),
        answeredAt: new Date(),
        ...answerGivenBy(answerer),
      }),
    );
    if (event) await this.events.publish(event);
    return answered;
  }

  /**
   * The user dismisses the Decision (spec §2.4): it is answered at once, whether the person answers
   * or not, so it leaves Needs you and its Notification clears (`DecisionAnswered`), and no turn
   * starts: its line waits for the user's next message in the Thread, which carries its note
   * (`ThreadRunner.send`), or, in an Initiative's Thread, for the waiting answers' hand-over.
   * Only the user dismisses, and only where nothing waits on the answer (`dismissProblems`).
   */
  private async dismiss(
    decision: Decision,
    answer: Extract<DecisionAnswer, { kind: "dismissed" }>,
    answerer: Answerer,
  ): Promise<Thread> {
    if (answerer.kind !== "user") {
      throw new ThreadRefused(["Only the user dismisses a Decision, on its card."]);
    }
    const { thread, event } = await this.repository.update(decision.threadId, (latest) =>
      dismissDecision(latest, {
        decisionId: decision.id,
        answer,
        messageId: randomUUID(),
        answeredAt: new Date(),
        ...answerGivenBy(answerer),
      }),
    );
    if (event) await this.events.publish(event);
    return thread;
  }

  /**
   * The Task was dropped (spec §2.4): every Decision still open on it, waiting on the user or put
   * to a Consultant, in any of its Threads, is closed, so it leaves Needs you and can no longer be
   * answered. A Consultation's session isn't stopped here: the Task's Drop stops its work.
   */
  async closeOnDroppedTask(taskId: string): Promise<void> {
    const open = await this.repository.unansweredOn(taskId);
    for (const { id, threadId } of open) {
      const { event } = await this.repository.update(threadId, (latest) =>
        closeDecision(latest, id, new Date()),
      );
      if (event) await this.events.publish(event);
    }
  }

  /**
   * The Initiative ended, Done or Dropped (spec §2.4): every Decision on no Task still open in its
   * Threads, waiting on the user or put to a Consultant, is closed, as on a dropped Task, so it
   * leaves Needs you and can no longer be answered. Those on its Tasks stay with their Tasks.
   */
  async closeOnInitiative(initiativeId: string): Promise<void> {
    const threads = await this.repository.listIn({ kind: "initiative", initiativeId });
    for (const thread of threads) {
      for (const { id } of thread.openDecisions.filter(({ taskId }) => taskId === undefined)) {
        const { event } = await this.repository.update(thread.id, (latest) =>
          closeDecision(latest, id, new Date()),
        );
        if (event) await this.events.publish(event);
      }
    }
  }

  /**
   * The Thread is being deleted (spec §2.4.1): every Decision it still waits on is closed, so it
   * leaves Needs you and can no longer be answered. A Decision a Consultant is to answer isn't
   * closed here, as the Thread's deletion is refused while one is out.
   */
  async closeInDeletedThread(threadId: string): Promise<void> {
    const thread = await this.repository.find(threadId);
    for (const { id } of thread?.openDecisions ?? []) {
      const { event } = await this.repository.update(threadId, (latest) =>
        closeDecision(latest, id, new Date()),
      );
      if (event) await this.events.publish(event);
    }
  }

  /**
   * Every Decision waiting on the user, the first asked first: what Needs you shows. Each is on a
   * Task, or on an Initiative as a whole in one of its Threads (`initiativeId` set); a chat's
   * Decision waits on the user inline in the chat, never here (spec §2.7), but for one in a Thread a
   * Shelf tool started where no user wrote yet (`startedByTool` set), as nobody may have it open.
   */
  async listOpen(): Promise<readonly DecisionWaitingOnTheUser[]> {
    const [onTasks, onInitiatives, inToolThreads] = await Promise.all([
      this.repository.openDecisions(),
      this.repository.openInInitiativeThreads(),
      this.repository.openInToolThreads(),
    ]);
    return [...onTasks.filter(isOnTask), ...onInitiatives, ...inToolThreads].toSorted(
      (first, second) =>
        first.askedAt.getTime() - second.askedAt.getTime() || first.id.localeCompare(second.id),
    );
  }

  /**
   * Every Decision on the Task nobody has answered, in any of its Threads, the first asked first:
   * those waiting on the user, and those put to a Consultant, which the user may take over.
   */
  listUnansweredOn(taskId: string): Promise<readonly Decision[]> {
    return this.repository.unansweredOn(taskId);
  }

  /**
   * The Decisions on the Task waiting on the user, in any of its Threads, the first asked first: as
   * the Task's record lists them, for a person to answer one for the user when they ask.
   */
  async waitingOnTheUserOn(taskId: string): Promise<
    readonly {
      readonly id: string;
      readonly questions: readonly {
        readonly question: string;
        readonly options: readonly string[];
        readonly ofSeveral: boolean;
      }[];
      readonly approval: boolean;
    }[]
  > {
    const open = await this.repository.openDecisions();
    return open
      .filter((decision) => decision.taskId === taskId)
      .map((decision) => ({
        id: decision.id,
        questions: decision.questions.map((asked) => ({
          question: asked.question,
          options: hasOptions(asked) ? asked.options : [],
          ofSeveral: asked.kind === "choice-of-several",
        })),
        approval: isApproval(decision),
      }));
  }

  /**
   * The Decisions on the Task routed in Auto mode, answered or not, the first asked first: to whom
   * each was put, each pass-on with its critical category, and who answered, for the Task's History
   * (spec §2.1.3).
   */
  async autoModeRecordsOn(taskId: string): Promise<readonly AutoModeRecord[]> {
    const [answered, unanswered] = await Promise.all([
      this.repository.answeredOn(taskId),
      this.repository.unansweredOn(taskId),
    ]);
    return this.autoModeRecordsOf([...answered, ...unanswered]);
  }

  /**
   * As `autoModeRecordsOn`, for the Decisions on the Initiative as a whole (on no Task) routed in
   * Auto mode in its planning Threads, for the Initiative's History.
   */
  async autoModeRecordsOnInitiative(initiativeId: string): Promise<readonly AutoModeRecord[]> {
    const threads = await this.repository.listIn({ kind: "initiative", initiativeId });
    const inThreads = await this.repository.decisionsInEach(threads.map(({ id }) => id));
    return this.autoModeRecordsOf(inThreads.filter(({ taskId }) => taskId === undefined));
  }

  private autoModeRecordsOf(decisions: readonly Decision[]): Promise<AutoModeRecord[]> {
    const routed = decisions
      .filter(({ autoMode }) => autoMode !== undefined)
      .toSorted(
        (first, second) =>
          first.askedAt.getTime() - second.askedAt.getTime() || first.id.localeCompare(second.id),
      );
    return Promise.all(
      routed.map(async (decision) => {
        const firstPutTo = firstPutToInAutoMode(decision);
        return {
          decisionId: decision.id,
          at: decision.askedAt,
          topicWords: decisionTopicFor(decision.autoMode!.topic).words,
          putTo: firstPutTo === undefined ? undefined : await this.nameOf(firstPutTo),
          passedOn: await Promise.all(
            decision.passedOn.map(async ({ roleKey, passedOnAt, critical }) => ({
              name: await this.nameOf(roleKey),
              at: passedOnAt,
              criticalWords:
                critical === undefined ? undefined : criticalCategoryFor(critical).words,
            })),
          ),
          answered: decision.answer
            ? { at: decision.answer.answeredAt, by: await this.answeredByWords(decision.answer) }
            : undefined,
          question: decision.questions[0]?.question,
          choice: decision.answer ? formAnswerWords(decision, decision.answer) : undefined,
          closedAt: decision.closedAt,
        };
      }),
    );
  }

  private async nameOf(roleKey: string): Promise<string> {
    return (await this.roleCards.find(roleKey))?.card.name ?? roleKey;
  }

  private async answeredByWords(answer: GivenAnswer): Promise<string> {
    if (answer.answeredBy !== undefined) return this.nameOf(answer.answeredBy);
    if (answer.byTheOffice) return "The Office";
    if (answer.atUsersRequest) {
      const name = await this.nameOf(answer.atUsersRequest.roleKey);
      return `${name}, at ${userWords(answer.atUsersRequest.user)}'s request`;
    }
    return userWords(answer.user ?? null);
  }

  /** The ids of the Tasks a Decision waiting on the user is open on, each once. */
  async tasksWithOpenDecisions(): Promise<readonly string[]> {
    const open = await this.repository.openDecisions();
    return [...new Set(open.filter(isOnTask).map(({ taskId }) => taskId))];
  }

  /**
   * How many Decisions on the Task await the answer the user would give, in any of its Threads:
   * those waiting on the user and those routed in Auto mode to a person in the user's place (spec
   * §2.1.5). A call put to a person by name isn't one.
   */
  async awaitingTheUsersAnswerOn(taskId: string): Promise<number> {
    const unanswered = await this.repository.unansweredOn(taskId);
    return unanswered.filter(({ putTo, autoMode }) => putTo === undefined || autoMode !== undefined)
      .length;
  }

  /** How many Decisions on the Task wait on the user, in any of its Threads. */
  async openOn(taskId: string): Promise<number> {
    const open = await this.repository.openDecisions();
    return open.filter((decision) => decision.taskId === taskId).length;
  }

  /** As `openOn` for each of the Tasks, by its id, from one read; no entry for one with none. */
  async openOnEach(taskIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const asked = new Set(taskIds);
    const counts = new Map<string, number>();
    for (const { taskId } of await this.repository.openDecisions()) {
      if (taskId === undefined || !asked.has(taskId)) continue;
      counts.set(taskId, (counts.get(taskId) ?? 0) + 1);
    }
    return counts;
  }

  /**
   * The Decisions the Thread waits on, the first asked first, by their Task (undefined for one on
   * no Task, such as on an Initiative as a whole) and the Decision in one line.
   */
  async openInThread(
    threadId: string,
  ): Promise<readonly { readonly taskId: string | undefined; readonly question: string }[]> {
    const thread = await this.repository.find(threadId);
    return (thread?.openDecisions ?? []).map((decision) => ({
      taskId: decision.taskId,
      question: decisionSummary(decision),
    }));
  }

  /** The Thread's Decisions, open and answered, which its log's cards show. */
  listInThread(threadId: string): Promise<readonly Decision[]> {
    return this.repository.decisionsIn(threadId);
  }

  /** Which of its Initiative's Threads the Thread is, as Work tells them apart; undefined off one. */
  private async initiativeThreadKind({
    id,
    home,
  }: Thread): Promise<InitiativeThreadKind | undefined> {
    if (home.kind !== "initiative") return undefined;
    return (await this.work.isInitiativePlanningThread(home.initiativeId, id))
      ? "planning"
      : "shaping";
  }

  /**
   * The Task's Attachments, read only for a Decision that names some; in an Initiative's Thread
   * read always for one on a Task, as they tell whether the Task is the Initiative's, refused when
   * it isn't, and the Initiative's own for one on no Task that names some.
   */
  private async attachmentsToCheck(
    { home }: Thread,
    { attachmentIds = [] }: DecisionDraft,
    taskId: string | undefined,
  ): Promise<readonly string[]> {
    if (home.kind === "initiative") {
      if (taskId === undefined) {
        if (attachmentIds.length === 0) return [];
        return this.work.initiativeAttachmentIds(home.initiativeId);
      }
      const ids = await this.work.initiativeTaskAttachmentIds(home.initiativeId, taskId);
      if (!ids) {
        throw new ThreadRefused([
          `The Task ${taskId} isn't one of this Initiative's Tasks: open the Decision on one of them.`,
        ]);
      }
      return ids;
    }
    if (home.kind !== "task" || attachmentIds.length === 0) return [];
    return this.work.taskAttachmentIds(home.taskId);
  }
}

/** Whether the person's Authority lets them approve held calls, past no cap that holds their row. */
function approvesHeldCalls(roleKey: string, { authority }: SessionRole): boolean {
  const group = "approveHeldCallsAndApplyProposals";
  return heldToCap(roleKey, group, valueOnSubject(authority[group], false)).kind === "allowed";
}
