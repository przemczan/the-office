import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { RoleCards } from "../../people/index.js";
import type { AutoModeRouting, Decision, Recommendation } from "../domain/decision.js";
import { stageAnswerOf, type StageAnswer } from "../domain/stage-answer.js";
import type { Thread } from "../domain/thread.js";
import { closeDecision, openDecision, startTaskThread } from "../domain/thread-changes.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { Consultations } from "./consultations.js";
import { TaskThreadSetups } from "./task-thread-setups.js";

/**
 * What a Task's Pipeline asks as The Office: one question, picked from its options, the
 * recommended one preselected.
 */
export interface StageQuestion {
  readonly question: string;
  /** What the user needs to know to decide. */
  readonly context: string;
  readonly options: readonly string[];
  readonly recommendation: Recommendation;
  /** The Task's Attachments it is about, by their ids; none when it names none. */
  readonly attachments?: readonly string[];
}

/** A Decision a Task's Pipeline puts to the user, or first to a Consultant, as The Office. */
export interface StageDecisionRequest {
  /**
   * The Decision's id, chosen by the Pipeline so that opening it again opens none twice; left out
   * for a new one.
   */
  readonly id?: string;
  readonly taskId: string;
  /**
   * The Stage Thread it is asked in; undefined puts it in the Task's newest Thread, or in a new one
   * for whoever holds Plans when the Task has none.
   */
  readonly threadId: string | undefined;
  /** Asked as a form of one choice (spec §2.3). */
  readonly draft: StageQuestion;
  /** The Consultant to put it to before the user, by the key of their Role. */
  readonly putTo?: string;
  /** How it was routed in Auto mode, kept with the card (spec §2.1.5); none for any other. */
  readonly autoMode?: AutoModeRouting;
}

/** The Decision opened, and the Consultant it waits on: undefined when it waits on the user. */
export interface OpenedStageDecision {
  readonly id: string;
  readonly putTo: string | undefined;
}

/**
 * The Decisions a Task's Pipeline opens (spec §2.3), The Office's own: about limits, the
 * Definition of Done and a restart. An Agent asks its own with an Office tool. Each is a card in a
 * Thread on the Task, as every Decision is (spec §9); its answer goes back to the Pipeline through
 * DecisionAnswered. One put to a Consultant first, as a failure is to whoever holds Asked first
 * when a Stage runs out of tries, opens their
 * Consultation at once: no Agent's turn is left to end before it.
 */
@Injectable()
export class StageDecisions {
  constructor(
    private readonly repository: ThreadRepository,
    private readonly roleCards: RoleCards,
    private readonly consultations: Consultations,
    private readonly taskThreads: TaskThreadSetups,
    private readonly events: EventBus,
  ) {}

  /**
   * Opens the Decision, put to the Consultant asked for when one who can be consulted fills that
   * Role, otherwise to the user (spec §2.2: a missing person falls back to the user). One with the
   * given id opened already, as the Pipeline asks again after The Office stopped before it kept the
   * Decision, stays as it is: its Consultation starts if it hadn't.
   */
  async open({
    id = randomUUID(),
    taskId,
    threadId,
    draft,
    putTo,
    autoMode,
  }: StageDecisionRequest): Promise<OpenedStageDecision> {
    const opened = await this.repository.decision(id);
    if (opened) return this.openedAlready(opened);
    const thread = await this.threadFor(taskId, threadId);
    const consultant = await this.consultantFor(putTo);
    const { question, context, options, recommendation, attachments } = draft;
    const { thread: asking, event } = await this.repository.update(thread, (latest) =>
      openDecision(latest, {
        kind: "form",
        context,
        questions: [{ kind: "choice", question, options, recommendation }],
        id,
        askedAt: new Date(),
        byTheOffice: true,
        ...(consultant !== undefined && { putTo: consultant }),
        ...(autoMode !== undefined && { autoMode }),
        ...(attachments !== undefined && {
          attachmentIds: attachments,
          attachmentsOfTheTask: attachments,
        }),
      }),
    );
    if (event) await this.events.publish(event);
    if (consultant !== undefined) await this.consultations.openFor(asking);
    return { id, putTo: consultant };
  }

  /**
   * The answer to the Decision, the user's or the Consultant's, undefined while it waits. The
   * Pipeline reads it as it would wait, for an answer given before its run kept the Decision. One a
   * person gave for the user at their request is the user's own to the Pipeline.
   */
  async answerOf(id: string): Promise<StageAnswer | undefined> {
    const decision = await this.repository.decision(id);
    return decision && stageAnswerOf(decision);
  }

  /** Closes the Decision unanswered, as the Task's Gate was acted on; nothing once it isn't open. */
  async close(id: string): Promise<void> {
    const decision = await this.repository.decision(id);
    if (!decision) return;
    const { event } = await this.repository.update(decision.threadId, (latest) =>
      closeDecision(latest, id, new Date()),
    );
    if (event) await this.events.publish(event);
  }

  private async openedAlready(decision: Decision): Promise<OpenedStageDecision> {
    const asker = await this.repository.find(decision.threadId);
    if (asker) await this.consultations.openFor(asker);
    return { id: decision.id, putTo: decision.putTo };
  }

  private async consultantFor(roleKey: string | undefined): Promise<string | undefined> {
    if (roleKey === undefined) return undefined;
    const consultants = await this.roleCards.consultants();
    return consultants.some((consultant) => consultant.roleKey === roleKey) ? roleKey : undefined;
  }

  private async threadFor(taskId: string, threadId: string | undefined): Promise<string> {
    if (threadId) return threadId;
    const [newest] = await this.repository.listIn({ kind: "task", taskId });
    return newest?.id ?? (await this.plannersThreadOn(taskId)).id;
  }

  /**
   * A Thread on a Task that has none, as one whose Stages before an Agent Stage ran no session, such
   * as a Publish a branch Task's: that of whoever holds Plans, whose tab the Task page always shows.
   * It waits for the user, as their Thread opened from the tab does.
   */
  private async plannersThreadOn(taskId: string): Promise<Thread> {
    const planner = await this.taskThreads.planner();
    const person = planner === undefined ? undefined : await this.roleCards.find(planner);
    if (!planner || !person) {
      throw new Error(`Task ${taskId} has no Thread to ask the user in, and nobody holds Plans.`);
    }
    const title = `Asking ${person.card.name}`;
    const { thread, event } = startTaskThread(
      randomUUID(),
      { taskId, roleKey: planner, title },
      new Date(),
    );
    await this.repository.add(thread);
    await this.events.publish(event);
    return thread;
  }
}
