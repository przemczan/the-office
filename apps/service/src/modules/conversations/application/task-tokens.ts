import { Injectable } from "@nestjs/common";
import type { EngineId } from "../../engine/index.js";
import type { Consultation, Thread, TokenTotals } from "../domain/thread.js";
import { ThreadRepository } from "../ports/thread-repository.js";

/** What a Task's Stage Threads have used on one engine id: input, output and cache writes. */
export interface EngineIdTokens {
  readonly engineId: EngineId;
  readonly tokens: number;
}

/** What a Consultation on a Task has used, input, output and cache writes, and who asked for it. */
export interface ConsultationTokens {
  readonly tokens: number;
  readonly decisionId: string;
  readonly startedAt: Date;
  readonly askingThreadId: string;
}

type ConsultationThread = Thread & { readonly consultation: Consultation };

/** What a Task's sessions have used so far, by what each count is for. */
@Injectable()
export class TaskTokens {
  constructor(private readonly repository: ThreadRepository) {}

  /**
   * The Task's Consultations, each with its tokens and with what tells who asked for it: for one
   * called from inside another, the outermost one's Decision, start and asking Thread. Pipelines
   * gives each to the Stage that asked for it, whose budget it counts to.
   */
  async consultationsOn(taskId: string): Promise<readonly ConsultationTokens[]> {
    const threads = await this.repository.listIn({ kind: "task", taskId });
    const consultations = new Map(
      threads.filter(isConsultation).map((thread) => [thread.id, thread] as const),
    );
    return [...consultations.values()].map((thread) => {
      const { consultation, startedAt } = outermost(thread, consultations);
      return {
        tokens: countedTokens(thread.tokens),
        decisionId: consultation.decisionId,
        startedAt,
        askingThreadId: consultation.askerThreadId,
      };
    });
  }

  /**
   * The tokens of the Task's Stage Threads so far, by the engine id each Thread's session spends
   * on, input, output and cache writes: what its Pipeline has used of its Usage estimate, which
   * leaves Planning out as the estimate does. An engine id with no Stage Thread is left out.
   */
  async stageTokensSoFar(taskId: string): Promise<readonly EngineIdTokens[]> {
    const threads = await this.repository.listIn({ kind: "task", taskId });
    const byEngineId = new Map<EngineId, number>();
    for (const { stageThread, session, tokens } of threads) {
      if (!stageThread || !session) continue;
      const { engineId } = session;
      byEngineId.set(engineId, (byEngineId.get(engineId) ?? 0) + countedTokens(tokens));
    }
    return [...byEngineId].map(([engineId, tokens]) => ({ engineId, tokens }));
  }
}

function isConsultation(thread: Thread): thread is ConsultationThread {
  return thread.consultation !== undefined;
}

/** The Consultation the chain of calls `thread` is in began with: itself when no other called it. */
function outermost(
  thread: ConsultationThread,
  consultations: ReadonlyMap<string, ConsultationThread>,
): ConsultationThread {
  const caller = consultations.get(thread.consultation.askerThreadId);
  return caller ? outermost(caller, consultations) : thread;
}

function countedTokens({ input, output, cacheCreation }: TokenTotals): number {
  return input + output + cacheCreation;
}
