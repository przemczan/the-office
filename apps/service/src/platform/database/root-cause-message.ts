/**
 * The message of the error at the end of `error`'s causes. Drizzle wraps the driver's error in
 * "Failed query: <sql>"; the driver's own message says what went wrong.
 */
export function rootCauseMessage(error: unknown): string {
  let cause = error;
  while (cause instanceof Error && cause.cause !== undefined) cause = cause.cause;
  return cause instanceof Error ? cause.message : String(cause);
}
