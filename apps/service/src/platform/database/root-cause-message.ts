import { DrizzleQueryError } from "drizzle-orm/errors";

/**
 * The message of the error at the end of `error`'s causes. Drizzle wraps the driver's error in
 * "Failed query: <sql>"; the driver's own message says what went wrong.
 */
export function rootCauseMessage(error: unknown): string {
  let cause = error;
  while (cause instanceof Error && cause.cause !== undefined) cause = cause.cause;
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * The words to tell a failure by: the driver's own message for a query Drizzle wrapped, whose
 * "Failed query: <sql>" says nothing of why, else the error's own message, which a wrapper of ours
 * writes with its cause already.
 */
export function failureMessage(error: unknown): string {
  if (error instanceof DrizzleQueryError) return rootCauseMessage(error);
  return error instanceof Error ? error.message : String(error);
}

/**
 * The failure as the service log keeps it: its stack, which leaves out its causes, followed by the
 * root cause's message when it differs from the error's own.
 */
export function stackWithRootCause(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const stack = error.stack ?? error.message;
  const rootCause = rootCauseMessage(error);
  return rootCause === error.message ? stack : `${stack}\nRoot cause: ${rootCause}`;
}
