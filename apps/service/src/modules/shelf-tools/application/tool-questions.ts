import { randomUUID } from "node:crypto";
import { Injectable, Optional, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { officeDayOf } from "../../../platform/office-day.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { ShelfToolQuestionAnswered, ShelfToolRecordChanged } from "../domain/shelf-tool-events.js";
import type { ShelfTool, UserMention } from "../domain/shelf-tool.js";
import { accessOfCall } from "../domain/tool-access.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import {
  anHourBefore,
  answerableUntil,
  oldestAnswerable,
  oldestRefusalKept,
} from "../domain/tool-create.js";
import {
  QuestionAskedFirst,
  QUESTIONS_AN_HOUR,
  refuseBadLength,
  refusedQuestion,
  storableQuestion,
  type AskablePerson,
  type NewToolQuestion,
  type QuestionContent,
  type QuestionEnding,
  type QuestionSource,
  type QuestionText,
  type ToolPeopleCall,
  type WaitingQuestion,
} from "../domain/tool-question.js";
import { tokenLimitWords } from "../domain/tool-tokens.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { OfficePeople } from "../ports/office-people.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolQuestionsRepository } from "../ports/tool-questions-repository.js";
import { runningTool } from "./running-tool.js";
import { ToolTokens } from "./tool-tokens.js";

export const OLD_QUESTIONS_SWEEP = "delete old questions from the tools' records";

/** The access both calls about people need. */
const ASKING = accessOfCall("ask");
const TELLING = "tell the tools";

/** What a tool asks: the person by the key it gave, whoever that is. */
export type AskedQuestion = Omit<Extract<ToolPeopleCall, { readonly call: "ask" }>, "call">;

export interface PutQuestion {
  readonly id: string;
}

export interface WaitingToolQuestion extends WaitingQuestion {
  readonly toolName: string;
  readonly toolIcon: string;
  readonly toolColour: string;
  /** Past it, it can't be answered any more. */
  readonly answerableUntil: Date;
}

/**
 * The questions tools put to people (spec §2.19.1, "Asking a person"): checked, asked of the user
 * first where they set that, put in a Thread of their own by Conversations, and written in the tool's
 * record whichever way each ends. How it ended is kept until the tool is told.
 */
@Injectable()
export class ToolQuestions implements OnModuleInit {
  private readonly locks = new KeyedLocks();

  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly questions: ToolQuestionsRepository,
    private readonly people: OfficePeople,
    private readonly alarm: OfficeAlarm,
    private readonly tokens: ToolTokens,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(OLD_QUESTIONS_SWEEP, () =>
      this.questions.deleteBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  /** Those picked for the tool who can still be asked, at Asked first too. */
  async peopleOf(toolId: string): Promise<readonly AskablePerson[]> {
    return this.pickedNow(runningTool(await this.tools.find(toolId)));
  }

  /** Puts it, or answers that the user is asked first. */
  async ask(
    source: QuestionSource,
    asked: AskedQuestion,
  ): Promise<PutQuestion | QuestionAskedFirst> {
    const text = storableQuestion(asked);
    const tool = runningTool(await this.tools.find(source.toolId));
    const id = randomUUID();
    const threadId = tool.access[ASKING.key] === "asked" ? null : randomUUID();
    let content: QuestionContent;
    try {
      content = { person: await this.personFor(tool, asked.person, text), ...text };
      await this.addWithinLimits(tool, {
        ...source,
        id,
        content,
        state: threadId === null ? "asked" : "answering",
        threadId,
        at: this.schedule.now(),
      });
    } catch (error) {
      if (error instanceof ToolCallRefused) {
        await this.recordRefusal(source, asked.person, text.question, error);
      }
      throw error;
    }
    if (threadId !== null) return this.putRecorded(id, source, content, threadId);
    await this.events.publish(new ShelfToolRecordChanged(tool.id));
    return new QuestionAskedFirst(id, content);
  }

  /** The user's answer to a question asked first, which is checked again, as things may have changed since. */
  async answer(
    toolId: string,
    questionId: string,
    ask: boolean,
    by: UserMention,
  ): Promise<PutQuestion> {
    const at = this.schedule.now();
    const threadId = ask ? randomUUID() : null;
    const oldest = oldestAnswerable(at);
    const asked = await this.questions.answer(toolId, questionId, oldest, { threadId, by, at });
    if (!asked) {
      throw new ToolCallRefused("asked-and-declined", "This can't be answered any more.");
    }
    try {
      if (threadId !== null) {
        return await this.putRecorded(questionId, asked, asked.content, threadId);
      }
      await this.events.publish(new ShelfToolRecordChanged(toolId));
      throw new ToolCallRefused("asked-and-declined", "The user chose not to ask.");
    } finally {
      // A page's call is answered itself; what a background run asked is told by the event.
      await this.tellEnded();
    }
  }

  /** The turn the question started ended. */
  async ended(questionId: string, { outcome, answer }: QuestionEnding, at: Date): Promise<void> {
    const ending = { outcome, ...(answer !== undefined && { answer }) };
    const toolId = await this.questions.end(questionId, ending, at);
    if (toolId === undefined) return;
    await this.events.publish(new ShelfToolRecordChanged(toolId));
    await this.tellEnded();
  }

  async threadDeleted(questionId: string): Promise<void> {
    await this.ended(questionId, { outcome: "failed" }, this.schedule.now());
    const toolId = await this.questions.forgetThread(questionId);
    if (toolId !== undefined) await this.events.publish(new ShelfToolRecordChanged(toolId));
  }

  /**
   * Tells the tools how their questions ended; under the fire alarm not before the all clear. One
   * at a time, so none is told twice while The Office runs. What couldn't be told is told again the
   * next time.
   */
  async tellEnded(): Promise<void> {
    await this.locks.run(TELLING, async () => {
      if (await this.alarm.isOn()) return;
      for (const {
        id,
        toolId,
        openedBy,
        causes,
        ending,
        endedAt,
      } of await this.questions.untold()) {
        const isTold = await this.events.publishAndCheck(
          new ShelfToolQuestionAnswered(toolId, id, openedBy !== null, ending, causes, endedAt),
        );
        if (isTold) await this.questions.markTold(id);
      }
    });
  }

  /**
   * As The Office starts, once the answers its stop cut short are ended: ends each question whose
   * Thread ended without this module being told, and tells what was still to be told.
   */
  async settle(): Promise<void> {
    for (const { id, threadId } of await this.questions.answering()) {
      const ending = await this.people.endingOf(threadId);
      if (ending === "answering") continue;
      await this.ended(id, ending ?? { outcome: "failed" }, this.schedule.now());
      if (!ending) await this.questions.forgetThread(id);
    }
    await this.tellEnded();
  }

  /**
   * The questions one tool, or any, asked first in the background, which wait for a user while the
   * tool is on and may still ask.
   */
  async waitingRequests(toolId?: string): Promise<readonly WaitingToolQuestion[]> {
    const { inBackground } = oldestAnswerable(this.schedule.now());
    const [waiting, onShelf] = await Promise.all([
      this.questions.waitingInBackground(inBackground, toolId),
      this.tools.onShelf(),
    ]);
    const tools = new Map(onShelf.map((tool) => [tool.id, tool]));
    return waiting.flatMap((question) => {
      const tool = tools.get(question.toolId);
      if (!tool || tool.switchedOff || tool.access[ASKING.key] === undefined) return [];
      return [
        {
          ...question,
          toolName: tool.name,
          toolIcon: tool.icon,
          toolColour: tool.colour,
          answerableUntil: answerableUntil(question.askedAt),
        },
      ];
    });
  }

  /** The person, once everything but the limits lets the tool ask them. */
  private async personFor(
    tool: ShelfTool,
    roleKey: string,
    text: QuestionText,
  ): Promise<AskablePerson> {
    const person = (await this.pickedNow(tool)).find((each) => each.roleKey === roleKey);
    // One not picked answers as one who isn't there.
    if (!person) {
      throw new ToolCallRefused("not-available", "This tool can't ask that person.");
    }
    if (await this.alarm.isOn()) throw new ToolCallRefused("alarm", "The fire alarm is on.");
    if (this.testInstance.on) {
      throw new ToolCallRefused("test-instance", "A test instance of The Office asks nobody.");
    }
    refuseBadLength(text);
    return person;
  }

  private async pickedNow(tool: ShelfTool): Promise<readonly AskablePerson[]> {
    if (tool.access[ASKING.key] === undefined) {
      throw new ToolCallRefused("not-allowed", `This tool may not ${ASKING.mayNot}.`);
    }
    const picked = tool.people[ASKING.key] ?? [];
    if (picked.length === 0) {
      throw new ToolCallRefused("no-people", "No person is picked for this yet.");
    }
    return (await this.people.askable()).filter(({ roleKey }) => picked.includes(roleKey));
  }

  private async addWithinLimits(tool: ShelfTool, question: NewToolQuestion): Promise<void> {
    const { at } = question;
    const added = await this.questions.addWithin(
      { questions: QUESTIONS_AN_HOUR, since: anHourBefore(at), day: officeDayOf(at) },
      question,
    );
    if (added === "too-many") {
      throw new ToolCallRefused(
        "limit",
        `A tool asks at most ${QUESTIONS_AN_HOUR} questions an hour, and this one reached that.`,
      );
    }
    if (added === "no-tokens") return this.refuseUsedUp(tool);
  }

  private async refuseUsedUp(tool: ShelfTool): Promise<never> {
    await this.tokens.tellUsedUp(tool);
    throw new ToolCallRefused("limit", tokenLimitWords(tool.tokenLimit ?? 0, "asks"));
  }

  /** Puts what the tool's record already has as put, and takes that back when it isn't. */
  private async putRecorded(
    id: string,
    { toolId, version, openedBy }: QuestionSource,
    { person, ...text }: QuestionContent,
    threadId: string,
  ): Promise<PutQuestion> {
    try {
      const tool = runningTool(await this.tools.find(toolId));
      const { roleKey } = await this.personFor(tool, person.roleKey, text);
      if (await this.tokens.isUsedUp(tool)) await this.refuseUsedUp(tool);
      const put = { ...text, id, toolId, toolName: tool.name, version, roleKey };
      await this.people.ask({ ...put, inBackground: openedBy === null }, threadId);
      return { id };
    } catch (error) {
      const { code, message } =
        error instanceof ToolCallRefused
          ? error
          : new ToolCallRefused("no-answer", "The Office couldn't put the question.");
      const at = this.schedule.now();
      await this.questions.turnToRefused(id, { code, refusal: message, at });
      throw error;
    } finally {
      await this.events.publish(new ShelfToolRecordChanged(toolId));
    }
  }

  private async recordRefusal(
    source: QuestionSource,
    asked: string,
    question: string,
    { code, message }: ToolCallRefused,
  ): Promise<void> {
    const at = this.schedule.now();
    const known = (await this.people.askable()).find(({ roleKey }) => roleKey === asked);
    const { question: key } = storableQuestion({ question: refusedQuestion(asked), material: "" });
    await this.questions.refuse(
      {
        ...source,
        person: known ?? { roleKey: key, name: key },
        question: refusedQuestion(question),
        code,
        refusal: message,
        at,
      },
      anHourBefore(at),
    );
    await this.events.publish(new ShelfToolRecordChanged(source.toolId));
  }
}
