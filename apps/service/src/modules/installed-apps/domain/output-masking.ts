/** A named value the user adds because The Office can't know it (spec §2.18, "Masking"). */
export interface TextToHide {
  readonly id: string;
  readonly name: string;
  readonly value: string;
}

const HIDDEN = "[hidden]";

/** How much of a run's output is kept, its newest part. */
export const OUTPUT_KEPT_BYTES = 1024 * 1024;

/** The escape sequences a program colours its output with; they could cut a secret in two. */
const TERMINAL_SEQUENCES =
  // oxlint-disable-next-line no-control-regex
  /\u001B(?:\[[0-?]{0,64}[ -/]{0,16}[@-~]|\][^\u0007\u001B]{0,2048}(?:\u0007|\u001B\\)|[@-Z\\-_])/g;
// Postgres keeps no NUL in a text, and the others would show as nothing.
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B-\u001F\u007F]/g;

/** What isn't yet hidden by a mask before: "[hidden]" and "[secret NAME]" keep their words. */
const NOT_HIDDEN = String.raw`(?!(?:\\?["'])?\[(?:hidden|secret )[^\]\n]*\])`;

/** The quote that ends a key, escaped where a log holds JSON as a text. */
const KEY_QUOTE = String.raw`(?:\\?["'])?`;

/** A value: quoted, up to its quote or the line's end; quoted in JSON held as a text; or bare. */
const SECRET_VALUE = String.raw`(?:"(?:[^"\\\n]|\\.)*"?|\\"(?:[^"\\\n]|\\\\\\"|\\(?!"))*(?:\\")?|'[^'\n]*'?|[^\s,;&"'}]+)`;

/** What looks like a secret, each with what is left of it. */
const SECRET_LOOKALIKES: readonly (readonly [RegExp, string])[] = [
  [
    /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]{0,40}PRIVATE KEY-----|$)/g,
    HIDDEN,
  ],
  [
    new RegExp(
      String.raw`(\b(?:proxy-)?(?:authorization|(?:set-)?cookie)${KEY_QUOTE}[ \t]*[=:][ \t]*)${NOT_HIDDEN}[^\n]+`,
      "gi",
    ),
    `$1${HIDDEN}`,
  ],
  [
    new RegExp(
      String.raw`(\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@]{0,200}:)${NOT_HIDDEN}[^\s/]{1,500}@`,
      "gi",
    ),
    `$1${HIDDEN}@`,
  ],
  [
    new RegExp(
      String.raw`((?:password|secret|token|api[_-]?key)${KEY_QUOTE}[ \t]*[=:][ \t]*)${NOT_HIDDEN}${SECRET_VALUE}`,
      "gi",
    ),
    `$1${HIDDEN}`,
  ],
];

/** Output as text a page and the database can hold: no colours, no control characters. */
export function printable(output: string): string {
  return output
    .replaceAll("\r\n", "\n")
    .replaceAll(TERMINAL_SEQUENCES, "")
    .replaceAll(CONTROL_CHARACTERS, "");
}

/** Hides the app's Texts to hide, the longest first, so one inside another hides the whole. */
export function hideTexts(output: string, texts: readonly TextToHide[]): string {
  return texts
    .toSorted((one, other) => other.value.length - one.value.length)
    .reduce((masked, { value }) => masked.replaceAll(asPrinted(value), HIDDEN), output);
}

/** Leaves out an end that may be the start of a Text to hide whose other lines are still to come. */
export function withoutStartOfText(output: string, texts: readonly TextToHide[]): string {
  const started = texts
    .map(({ value }) => asPrinted(value))
    .filter((value) => value.includes("\n"))
    .map((value) => {
      let length = Math.min(value.length - 1, output.length);
      while (!output.endsWith(value.slice(0, length))) length -= 1;
      return length;
    });
  return output.slice(0, output.length - Math.max(0, ...started));
}

/** A user pastes line breaks as their browser has them; the output has the Server's. */
function asPrinted(value: string): string {
  return value.replaceAll("\r\n", "\n");
}

export function hideSecretLookalikes(output: string): string {
  return SECRET_LOOKALIKES.reduce(
    (masked, [pattern, replacement]) => masked.replaceAll(pattern, replacement),
    output,
  );
}

/** The first line, counted from 1, that holds what looks like a secret; undefined for none. */
export function lineWithSecret(text: string): number | undefined {
  const masked = hideSecretLookalikes(text);
  if (masked === text) return undefined;
  const maskedLines = masked.split("\n");
  const index = text.split("\n").findIndex((line, at) => line !== maskedLines[at]);
  return index === -1 ? 1 : index + 1;
}

/** The newest part of an output that fits, from the start of a line, and how much was left out. */
export function newestPart(
  output: string,
  limitBytes: number = OUTPUT_KEPT_BYTES,
): { readonly output: string; readonly cutBytes: number } {
  const bytes = Buffer.from(output);
  if (bytes.length <= limitBytes) return { output, cutBytes: 0 };
  const start = bytes.length - limitBytes;
  const lineBreak = bytes.indexOf(0x0a, start);
  // A single line longer than the limit is cut where the limit falls, past a character cut in two.
  let from = lineBreak === -1 || lineBreak === bytes.length - 1 ? start : lineBreak + 1;
  while (((bytes[from] ?? 0) & 0xc0) === 0x80) from += 1;
  return { output: bytes.subarray(from).toString(), cutBytes: from };
}
