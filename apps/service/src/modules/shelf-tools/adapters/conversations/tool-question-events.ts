import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import {
  ThreadDeleted,
  TokensCounted,
  ToolQuestionEnded,
  TurnEnded,
} from "../../../conversations/index.js";
import { ToolQuestions } from "../../application/tool-questions.js";
import { ToolTokens } from "../../application/tool-tokens.js";
import type { TokenSource } from "../../domain/tool-tokens.js";

type Thread = TurnEnded["thread"];

/** What happens in the Threads that are a tool's doing: how its questions end, and what they use. */
@Injectable()
export class ToolQuestionEvents implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly questions: ToolQuestions,
    private readonly tokens: ToolTokens,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(ToolQuestionEnded, ({ startedByTool, outcome, answer, occurredAt }) =>
      this.questions.ended(startedByTool.questionId, { outcome, answer }, occurredAt),
    );
    this.bus.subscribe(ThreadDeleted, ({ thread: { startedByTool, consultation } }) =>
      startedByTool && !consultation
        ? this.questions.threadDeleted(startedByTool.questionId)
        : undefined,
    );
    for (const eventClass of [TokensCounted, TurnEnded]) {
      this.bus.subscribe(eventClass, async (event) => {
        const { thread, occurredAt } = event;
        const source = sourceOf(thread);
        if (!source) return;
        const endedTurns = counted(thread.tokens);
        await this.tokens.count(
          {
            threadId: thread.id,
            startedAt: thread.startedAt,
            source,
            endedTurns,
            soFar: endedTurns + counted(thread.runningTurnTokens),
          },
          occurredAt,
          event instanceof TurnEnded,
        );
      });
    }
  }
}

/**
 * What the Thread's tokens may count toward: its question, until that ended and a user wrote there;
 * the Task whose Stage works in it; or what called it, for a Consultation on a Task. A Consultation
 * keeps whether a user had written as it was called.
 */
export function sourceOf({
  home,
  startedByTool,
  consultation,
  stageThread,
}: Thread): TokenSource | undefined {
  if (startedByTool) {
    const { toolId, questionId, ended, userWrote } = startedByTool;
    const isUsers = userWrote === true && (consultation !== undefined || ended !== undefined);
    return isUsers ? undefined : { kind: "question", toolId, id: questionId };
  }
  if (home.kind !== "task") return undefined;
  if (consultation) return { kind: "consultation", askerThreadId: consultation.askerThreadId };
  return stageThread ? { kind: "task", id: home.taskId } : undefined;
}

/** Input, output and cache writes; what is read from the cache never counts. */
function counted({ input, output, cacheCreation }: Thread["tokens"]): number {
  return input + output + cacheCreation;
}
