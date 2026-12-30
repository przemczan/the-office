import type { Answer } from "./samples.ts";

/** One question asked in a fresh session with no tools. */
export interface Asked {
  readonly message: string;
  /** Appended to the engine's own system prompt, as The Office gives a Thread's brief. */
  readonly instructions: string;
}

export type SessionAnswer = Omit<Answer, "question">;

/** Variables that would change the account, the folder or the nesting of a session started here. */
const DROPPED_PREFIXES = [
  "CLAUDE",
  "ANTHROPIC",
  "OPENAI",
  "MCP_",
  "OTEL_",
  "COPILOT",
  "GH_",
  "GITHUB_",
  "ENGINE_CHECK",
];

export function sessionEnvironment(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !DROPPED_PREFIXES.some((prefix) => entry[0].startsWith(prefix)),
    ),
  );
}

export function tokenFrom(variable: string): string {
  const token = process.env[variable]?.trim();
  if (!token) throw new Error(`${variable} isn't set, so this engine can't be reached here`);
  return token;
}

/** Gathers an answer as it streams, with when each piece came; pieces of one millisecond are joined. */
export class Streamed {
  private readonly started = performance.now();
  private readonly lengths = new Map<number, number>();
  text = "";

  add(piece: string): void {
    const ms = Math.round(performance.now() - this.started);
    this.lengths.set(ms, (this.lengths.get(ms) ?? 0) + piece.length);
    this.text += piece;
  }

  get pieces(): string {
    return [...this.lengths].map(([ms, length]) => `${ms}:${length}`).join(" ");
  }
}
