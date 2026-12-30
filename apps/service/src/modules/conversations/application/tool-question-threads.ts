import { randomBytes, randomUUID } from "node:crypto";
import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { CARETAKER, RoleCards } from "../../people/index.js";
import { MessagesLogged, TurnEnded } from "../domain/conversation-events.js";
import type { Message } from "../domain/message.js";
import { logMessages, type ChatPerson } from "../domain/thread-changes.js";
import { ThreadRefused } from "../domain/thread-refused.js";
import type { Thread } from "../domain/thread.js";
import {
  endToolQuestion,
  hasOpenToolQuestion,
  QUESTION_STOPPED_BY_THE_FIRE_ALARM,
  questionEnding,
  startToolQuestionThread,
  toolQuestionOpening,
  type QuestionEnding,
  type ToolQuestion,
} from "../domain/tool-question.js";
import { DrawnPartsText } from "../ports/drawn-parts-text.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { FireAlarmInThreads } from "./fire-alarm-in-threads.js";
import { ThreadRunner } from "./thread-runner.js";

/**
 * The Threads Shelf tools start with their questions (spec §2.19.1, "Asking a person"): each opens
 * in the person's chat with The Office's own first message, and the question ends with the turn it
 * started, told once with `ToolQuestionEnded`. What is written later never ends it again.
 */
@Injectable()
export class ToolQuestionThreads implements OnModuleInit {
  private readonly logger = new Logger(ToolQuestionThreads.name);

  constructor(
    private readonly repository: ThreadRepository,
    private readonly roleCards: RoleCards,
    private readonly runner: ThreadRunner,
    private readonly fireAlarm: FireAlarmInThreads,
    private readonly events: EventBus,
    private readonly drawnParts: DrawnPartsText,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(TurnEnded, ({ thread, occurredAt }) => this.ended(thread, occurredAt));
    // A turn cut short by a failure, a Stop or a restart ends with a line alone.
    this.events.subscribe(MessagesLogged, async ({ thread, threadChanged, occurredAt }) => {
      if (threadChanged && thread.state === "waiting") await this.ended(thread, occurredAt);
    });
    this.fireAlarm.whenSounded(() => this.stopAnswers());
  }

  /** Who a tool may put a question to: those hired who have a chat, but the Caretaker. */
  async people(): Promise<readonly ChatPerson[]> {
    const keys = [...(await this.roleCards.hiredKeys())];
    const people = await Promise.all(keys.map((roleKey) => this.personToAsk(roleKey)));
    return people.filter((person) => person !== undefined);
  }

  /**
   * Opens the question's Thread, where the person starts to answer at once. One that couldn't start
   * ends as failed, with why in its log. The caller may choose the Thread's id, to know it before.
   */
  async ask(asked: ToolQuestion, threadId: string = randomUUID()): Promise<Thread> {
    const person = await this.personToAsk(asked.roleKey);
    if (!person) throw new ThreadRefused(["A tool can't ask this person."]);
    const { id: _questionId, roleKey: _roleKey, ...words } = asked;
    const at = new Date();
    const { thread, event } = startToolQuestionThread(threadId, person, asked, at);
    await this.repository.add(thread);
    await this.events.publish(event);
    await this.log(thread.id, { ...words, kind: "tool-question", ...lineOf(thread.id, at) });
    try {
      return await this.runner.open(
        thread.id,
        toolQuestionOpening(asked, randomBytes(16).toString("hex")),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`The question of the tool ${asked.toolId} didn't start: ${reason}`);
      await this.log(thread.id, { kind: "failure", reason, ...lineOf(thread.id, new Date()) });
      await this.ended(thread, new Date());
      return (await this.repository.find(thread.id)) ?? thread;
    }
  }

  /**
   * How the question of this Thread ended, for a caller a stop of The Office kept from being told;
   * "answering" while it runs, undefined when there is no such Thread.
   */
  async endingOf(threadId: string): Promise<QuestionEnding | "answering" | undefined> {
    const thread = await this.repository.find(threadId);
    const { startedByTool } = thread ?? {};
    if (!thread || !startedByTool) return undefined;
    if (thread.state === "answering" && startedByTool.ended === undefined) return "answering";
    const messages = await this.messagesOf(threadId);
    // Its turn ended, and The Office stopped before the question did.
    if (startedByTool.ended === undefined) {
      const ending = questionEnding(messages);
      await this.ended(thread, new Date());
      return ending;
    }
    const answer = messages.find(({ id }) => id === startedByTool.answerMessageId);
    return {
      outcome: startedByTool.ended,
      ...(answer?.kind === "person" && { answer: { id: answer.id, text: answer.text } }),
    };
  }

  private async personToAsk(roleKey: string): Promise<ChatPerson | undefined> {
    if (roleKey === CARETAKER) return undefined;
    const role = await this.roleCards.find(roleKey);
    if (!role?.card.capabilities.chat) return undefined;
    return { roleKey, name: role.card.name, chat: true };
  }

  /** The Thread's log as the tool is answered from it: a tool reads text, it draws nothing. */
  private async messagesOf(threadId: string): Promise<readonly Message[]> {
    return this.drawnParts.inMessages(await this.repository.messages(threadId));
  }

  private async log(threadId: string, message: Message): Promise<void> {
    const { event } = await this.repository.update(threadId, (thread) =>
      logMessages(thread, [message], message.at),
    );
    if (event) await this.events.publish(event);
  }

  private async ended(thread: Thread, at: Date): Promise<void> {
    if (!hasOpenToolQuestion(thread)) return;
    const ending = questionEnding(await this.messagesOf(thread.id));
    const { event } = await this.repository.update(thread.id, (latest) =>
      endToolQuestion(latest, ending, at),
    );
    if (event) await this.events.publish(event);
  }

  /** Under Safe pause ASAP a question's answer is stopped, and a user may go on with its Thread. */
  private async stopAnswers(): Promise<void> {
    const answering = (await this.repository.answering()).filter(hasOpenToolQuestion);
    await Promise.all(
      answering.map(({ id }) => this.runner.stopAnswering(id, QUESTION_STOPPED_BY_THE_FIRE_ALARM)),
    );
  }
}

function lineOf(threadId: string, at: Date): Pick<Message, "id" | "threadId" | "at"> {
  return { id: randomUUID(), threadId, at };
}
