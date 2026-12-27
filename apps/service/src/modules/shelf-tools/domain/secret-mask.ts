import type { RequestSecret } from "./tool-secret.js";

/** A shorter run of Base64 letters could be anything. */
const SHORTEST_BASE64 = 8;

/** Hides secrets in what a tool is answered (spec §2.19.1, "Secrets"). */
export interface SecretMask {
  text(text: string): string;
  /** A header's value, which holds its bytes as Latin-1, a character each. */
  header(value: string): string;
  bytes(bytes: Uint8Array): Uint8Array;
}

/**
 * The mask of each value as it is, and in its URL, JSON and Base64 forms, in Base64 also with other
 * text before it, as in `user:value`. The case is ignored, as a host name loses it.
 */
export function secretMask(secrets: readonly Pick<RequestSecret, "name" | "value">[]): SecretMask {
  // The longest first, so one that holds another is hidden whole.
  const hidden = secrets
    .toSorted((one, other) => other.value.length - one.value.length)
    .map(({ name, value }) => ({ shown: `[secret ${name}]`, pattern: patternOf(value) }));
  const text = (from: string): string =>
    hidden.reduce((masked, { shown, pattern }) => masked.replace(pattern, () => shown), from);
  const header = (from: string): string =>
    hidden.reduce(
      (masked, { shown, pattern }) => masked.replace(pattern, () => asBytes(shown)),
      from,
    );
  return {
    text,
    header,
    bytes: (bytes) => {
      if (hidden.length === 0) return bytes;
      // Looked through as Latin-1 too, so none of the other bytes is changed.
      const before = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(
        "latin1",
      );
      const after = header(before);
      return after === before ? bytes : Buffer.from(after, "latin1");
    },
  };
}

/** The text's UTF-8 bytes, a character each. */
function asBytes(text: string): string {
  return Buffer.from(text).toString("latin1");
}

function patternOf(value: string): RegExp {
  // A header is sent as Latin-1, so a site may repeat those bytes in place of UTF-8's.
  const base64 = [Buffer.from(value), Buffer.from(value, "latin1")].flatMap(base64FormsOf);
  // An escaped form before the plain one it may start with, so nothing of it is left beside the mask.
  const forms = [
    writtenWith(value, inUrl),
    writtenWith(value, inJson),
    writtenWith(value, asItIs),
    ...base64.map((form) => writtenWith(form, inBase64)),
  ];
  return new RegExp([...new Set(forms)].join("|"), "gi");
}

function base64FormsOf(value: Buffer): string[] {
  const whole = value.toString("base64");
  // The letters that hold bits of the value alone, wherever in a group of three bytes it starts.
  const within = [0, 1, 2]
    .map((shift) =>
      Buffer.concat([Buffer.alloc(shift), value])
        .toString("base64")
        .slice(Math.ceil((shift * 8) / 6), Math.floor(((shift + value.length) * 8) / 6)),
    )
    .filter((form) => form.length >= SHORTEST_BASE64);
  return [whole, ...within];
}

/** A pattern of the text with each character but a letter or digit in any of the ways it is written. */
function writtenWith(text: string, waysOf: (character: string) => readonly string[]): string {
  return text.replaceAll(
    /[^a-z0-9]/gi,
    (character) => `(?:${[...new Set(waysOf(character))].join("|")})`,
  );
}

/**
 * Each site escapes characters of its own choice, so any may be escaped or not. The escaping one
 * itself always is, or a pattern could match one text in many ways and take forever to give up.
 */
function inUrl(character: string): readonly string[] {
  return [
    percentEncoded(asBytes(character)),
    percentEncoded(character),
    ...(character === " " ? ["\\+"] : []),
    ...("%\\".includes(character) ? [] : asItIs(character)),
  ];
}

function inJson(character: string): readonly string[] {
  return [
    `\\\\u00${hexOf(character)}`,
    ...(character === "\t" ? ["\\\\t"] : []),
    ...('"\\/'.includes(character) ? [`\\\\${literally(character)}`] : []),
    ...(character === "\\" ? [] : asItIs(character)),
  ];
}

function inBase64(character: string): readonly string[] {
  const forUrls = { "+": ["-"], "/": ["_"] }[character] ?? [];
  return [percentEncoded(character), ...inJson(character), ...forUrls];
}

/** The character as UTF-8 and as Latin-1 give it. */
function asItIs(character: string): readonly string[] {
  return [...new Set([asBytes(character), character])].map(literally);
}

function percentEncoded(bytes: string): string {
  return [...bytes].map((byte) => `%${hexOf(byte)}`).join("");
}

function hexOf(character: string): string {
  return character.charCodeAt(0).toString(16).padStart(2, "0");
}

function literally(text: string): string {
  return text.replaceAll(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
}
