import { OPERATIONS, type Operation } from "./operations.js";

/**
 * What an exchange with a Server's guard came to. The first line is the guard's own, so a refusal
 * is told from a command that failed; its last line says how the command ended.
 */
export type GuardExchange =
  | { readonly kind: "unreachable"; readonly reason: string }
  | { readonly kind: "host-key-changed" }
  /** The account isn't there, or doesn't take the key. */
  | { readonly kind: "not-let-in" }
  | {
      readonly kind: "answered";
      readonly firstLine: string;
      /** What followed, its newest part when it was long. */
      readonly rest: string;
      /** How much of what followed was left out, in bytes. */
      readonly cutBytes: number;
      readonly timedOut: boolean;
    };

export type Answered = Extract<GuardExchange, { kind: "answered" }>;

/** The word each line of the guard's own starts with. */
export const GUARD_WORD = "the-office-guard";

const FIRST_LINE = new RegExp(`^${GUARD_WORD} (\\d+) (check|started|refused)(?: ([a-z-]+))?$`);
const LAST_LINE = new RegExp(`(?:^|\\n)${GUARD_WORD} (?:ended (\\d+)|gone)\\n?$`);

export type SetupAnswer =
  | {
      readonly kind: "checked";
      readonly version: number;
      readonly fingerprints: Readonly<Partial<Record<Operation, string>>>;
    }
  | { readonly kind: "no-setup" };

/** What `check` answered; "no-setup" when it wasn't The Office's guard that did. */
export function setupAnswerIn({ firstLine, rest }: Answered): SetupAnswer {
  const [, version, word] = FIRST_LINE.exec(firstLine) ?? [];
  if (version === undefined || word !== "check") return { kind: "no-setup" };
  const fingerprints: Partial<Record<Operation, string>> = {};
  for (const line of rest.split("\n")) {
    const [name, fingerprint] = line.split(" ");
    const operation = OPERATIONS.find((each) => each === name);
    if (operation !== undefined && fingerprint !== undefined) fingerprints[operation] = fingerprint;
  }
  return { kind: "checked", version: Number(version), fingerprints };
}

export type RunAnswer =
  | { readonly kind: "ended"; readonly output: string; readonly exitCode: number }
  /** Why is the guard's own word for it, such as "busy". */
  | { readonly kind: "refused"; readonly why: string }
  /** Nothing runs it any more on the Server, and it left no ending. */
  | { readonly kind: "gone"; readonly output: string }
  | { readonly kind: "timed-out"; readonly output: string }
  | { readonly kind: "lost"; readonly output: string };

/** What a run came to, its output without the guard's own lines. */
export function runAnswerIn({ firstLine, rest, timedOut }: Answered): RunAnswer {
  const [, , word, why = ""] = FIRST_LINE.exec(firstLine) ?? [];
  if (word === "refused") return { kind: "refused", why };
  if (word !== "started") return { kind: "lost", output: "" };
  const end = LAST_LINE.exec(rest);
  if (end !== null) {
    const output = rest.slice(0, end.index);
    return end[1] === undefined
      ? { kind: "gone", output }
      : { kind: "ended", output, exitCode: Number(end[1]) };
  }
  return { kind: timedOut ? "timed-out" : "lost", output: rest };
}

/** Whether the guard said that the command runs: what follows is the command's own output. */
export function hasStarted({ firstLine }: Answered): boolean {
  return FIRST_LINE.exec(firstLine)?.[2] === "started";
}
