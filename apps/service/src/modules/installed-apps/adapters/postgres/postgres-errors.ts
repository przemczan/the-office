const UNIQUE_VIOLATION = "23505";

export function isUniqueViolation(error: unknown): boolean {
  return postgresCodeOf(error) === UNIQUE_VIOLATION;
}

/** Drizzle wraps the driver's error, which holds the code, as its cause. */
function postgresCodeOf(error: unknown): unknown {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && "code" in cause ? cause.code : undefined;
}
