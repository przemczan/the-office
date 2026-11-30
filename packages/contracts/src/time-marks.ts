/**
 * A time mark: an instant written into a plain text, which the reader words in their own time
 * zone (spec §2.1, "A queue for Start"). The service never words a time a user sees; it writes
 * the mark and the browser words it ("14:30" on the reader's day, "Thu 5 Nov 14:30" on another).
 * The service's domain layers can't import the contracts, so the engine module's
 * `domain/time-marks.ts` writes the same marks; a test there holds the two together.
 */

/** `short` reads "14:30"; `sentence` reads "at 14:30" and "on Thu 5 Nov at 14:30". */
export type TimeMarkForm = "short" | "sentence";

const MARK_NAMES: Readonly<Record<TimeMarkForm, string>> = { short: "time", sentence: "at" };

/**
 * Each mark of a text: `{time:<instant>}` or `{at:<instant>}`, the instant in UTC as `toISOString`
 * writes it, so other braces in a text (a Task's title, say) stay as they are.
 */
export const TIME_MARK_PATTERN = /\{(time|at):(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\}/g;

/** The mark for an instant, as `form` is to be worded. */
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
