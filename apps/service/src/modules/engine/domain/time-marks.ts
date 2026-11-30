/*
 * Time marks (packages/contracts/src/time-marks.ts) as the service writes and words them: its
 * domain layers can't import the contracts, so this mirrors the mark's form, which a test holds to
 * the contracts'.
 */

/** `short` reads "14:30"; `sentence` reads "at 14:30" and "on Thu 5 Nov at 14:30". */
export type TimeMarkForm = "short" | "sentence";

const MARK_NAMES: Readonly<Record<TimeMarkForm, string>> = { short: "time", sentence: "at" };

/** Each mark of a text, its instant in UTC as `toISOString` writes it, so other braces stay text. */
const TIME_MARK_PATTERN = /\{(time|at):(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\}/g;

/** The mark for an instant, which the browser words in the reader's time zone. */
export function timeMark(at: Date | string, form: TimeMarkForm): string {
  return `{${MARK_NAMES[form]}:${new Date(at).toISOString()}}`;
}

/** The text with each time mark replaced by what `word` makes of its instant and form. */
export function withTimeMarksWorded(
  text: string,
  word: (isoInstant: string, form: TimeMarkForm) => string,
): string {
  return text.replaceAll(TIME_MARK_PATTERN, (_mark, name: string, instant: string) =>
    word(instant, name === "time" ? "short" : "sentence"),
  );
}

/**
 * The text with each mark as "2026-11-13 14:00 UTC" ("at 2026-11-13 14:00 UTC" in a sentence): for
 * what no browser words, as the answers of Office tools to Agents, whose readers have no time zone
 * to word it in.
 */
export function withTimeMarksWordedInUtc(text: string): string {
  return withTimeMarksWorded(text, (instant, form) =>
    form === "short" ? utcWords(instant) : `at ${utcWords(instant)}`,
  );
}

/** "2026-11-13 14:00 UTC". */
export function utcWords(isoInstant: string): string {
  return `${isoInstant.slice(0, 10)} ${isoInstant.slice(11, 16)} UTC`;
}
