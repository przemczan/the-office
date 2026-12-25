import type { ExecFileException } from "node:child_process";

/** Why a call failed: fixed words, never the error's, which may quote an address or a token. */
export type CallFailureReason =
  | `exit code ${number}`
  | `HTTP ${number}`
  | "timed out"
  | "unreachable"
  | "couldn't start"
  | "refused sign-in"
  | "server error"
  | "other failure";

/** How a call counts: a "not found" is an answer, and a call its own caller aborted isn't failed. */
export type CallOutcome =
  | { readonly kind: "answered" }
  | { readonly kind: "aborted" }
  | { readonly kind: "failed"; readonly reason: CallFailureReason };

export const ANSWERED: CallOutcome = { kind: "answered" };
export const ABORTED: CallOutcome = { kind: "aborted" };

export function failedCall(reason: CallFailureReason): CallOutcome {
  return { kind: "failed", reason };
}

/** An error's causes are followed this far, so a circle of them ends. */
const CAUSES_FOLLOWED = 5;

const TIMED_OUT_CODES = new Set([
  "ETIMEDOUT",
  "ESOCKETTIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

const UNREACHABLE_CODES = new Set([
  "EAI_AGAIN",
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTDOWN",
  "EHOSTUNREACH",
  "ENETDOWN",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "UND_ERR_SOCKET",
]);

/** How a call that threw counts, by its error's and its causes' names and codes alone. */
export function outcomeOfError(error: unknown): CallOutcome {
  let cause = error;
  for (let depth = 0; depth < CAUSES_FOLLOWED && cause instanceof Error; depth += 1) {
    const code = codeOf(cause);
    if (cause.name === "TimeoutError" || TIMED_OUT_CODES.has(String(code))) {
      return failedCall("timed out");
    }
    if (cause.name === "AbortError") return ABORTED;
    if (UNREACHABLE_CODES.has(String(code))) return failedCall("unreachable");
    cause = cause.cause;
  }
  // What `fetch` throws when no answer came, whatever the cause, such as a refused certificate.
  if (error instanceof TypeError && error.message === "fetch failed") {
    return failedCall("unreachable");
  }
  return failedCall("other failure");
}

/**
 * How an HTTP answer counts: a refused sign-in, a rate limit and the service's own failure are
 * failed; any other status, such as 304, 404 or 422, is an answer.
 */
export function outcomeOfHttp({
  status,
  headers,
}: {
  readonly status: number;
  readonly headers: Headers;
}): CallOutcome {
  const isRateLimited =
    status === 429 ||
    (status === 403 &&
      (headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after")));
  return status === 401 || isRateLimited || status >= 500 ? failedCall(`HTTP ${status}`) : ANSWERED;
}

/** How a program run by `execFile` counts, by the error its callback got. */
export function outcomeOfProgram(
  error: ExecFileException | null,
  signal?: AbortSignal,
): CallOutcome {
  if (error === null) return ANSWERED;
  if (error.name === "AbortError") {
    const isTimeout = signal?.reason instanceof Error && signal.reason.name === "TimeoutError";
    return isTimeout ? failedCall("timed out") : ABORTED;
  }
  if (typeof error.code === "number") return failedCall(`exit code ${error.code}`);
  // Output past `maxBuffer` kills the program too, with a code of its own.
  if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return failedCall("other failure");
  if (typeof error.code === "string") return failedCall("couldn't start");
  return failedCall(error.killed ? "timed out" : "other failure");
}

function codeOf(error: Error): unknown {
  return "code" in error ? error.code : undefined;
}
