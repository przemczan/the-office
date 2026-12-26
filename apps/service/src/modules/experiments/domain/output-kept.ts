/** How long a run's output is kept after the Experiment ended (spec 2.21, "Output kept"). */
const OUTPUT_KEPT_MS = 30 * 24 * 60 * 60 * 1000;

/** An output whose time began before this is removed. */
export function outputsKeptSince(now: Date): Date {
  return new Date(now.getTime() - OUTPUT_KEPT_MS);
}

/**
 * Whether a run's output is gone: 30 days after its Experiment ended, or after the run itself when a
 * user ran the final check later. `experimentEndedAt` is null while the Experiment hasn't ended.
 */
export function isOutputRemoved(
  experimentEndedAt: Date | null,
  runEndedAt: Date | null,
  now: Date,
): boolean {
  if (experimentEndedAt === null || runEndedAt === null) return false;
  const since = outputsKeptSince(now);
  return experimentEndedAt < since && runEndedAt < since;
}
