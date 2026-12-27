/** What uses a tool's tokens: a question it put, or a Task it started, or a person in a Thread it started. */
export type TokenSource =
  | { readonly kind: "question"; readonly toolId: string; readonly id: string }
  | { readonly kind: "task"; readonly id: string }
  /** A Consultation on a Task, which counts as the Thread it was called from does. */
  | { readonly kind: "consultation"; readonly askerThreadId: string };

/**
 * A Thread's tokens as they stand: input, output and cache writes together, cache reads never
 * (spec §2.19.1, "The daily token limit").
 */
export interface ThreadCount {
  readonly threadId: string;
  readonly startedAt: Date;
  readonly source: TokenSource;
  /** Those of its ended turns. */
  readonly endedTurns: number;
  /** With the running turn's. */
  readonly soFar: number;
}

/** What used tokens of the tool's day, the most first. */
export type UsedByEntry =
  | {
      readonly kind: "question";
      readonly questionId: string;
      readonly question: string;
      readonly roleKey: string;
      readonly threadId: string | null;
      readonly tokens: number;
      readonly startedAt: Date;
    }
  | {
      readonly kind: "task";
      readonly taskId: string;
      readonly tokens: number;
      readonly startedAt: Date;
    };

/** Why the Tasks a tool queued wait, whole and in a few words. */
export function heldAtTokenLimitWords(name: string): {
  readonly reason: string;
  readonly short: string;
} {
  const reason = `The tool ${name} has used its tokens for today · resets 00:00`;
  return { reason, short: "Tool's tokens used" };
}

export function startAtTokenLimitWords(name: string, tokenLimit: number): string {
  return `The tool ${name} used its ${tokenLimit.toLocaleString("en-US")} tokens for today, so nothing new starts in a Thread it started until 00:00, when the day turns. The user can start it themselves, or raise the tool's limit.`;
}

export function tokenLimitWords(tokenLimit: number, doing: "asks" | "starts"): string {
  return `This tool used its ${tokenLimit.toLocaleString("en-US")} tokens for today. It ${doing} nothing more until 00:00, when the day turns.`;
}
