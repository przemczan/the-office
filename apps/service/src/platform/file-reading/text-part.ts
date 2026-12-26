import type { Readable } from "node:stream";
import { wholeCharactersIn } from "./text-lines.js";

/** A part of a text, as it is. */
export interface TextPart {
  readonly text: string;
  /** Where the next part starts, in characters counted from 0; null at the text's end. */
  readonly next: number | null;
}

/** `count` characters of a UTF-8 text at most, from `from` on, reading no further than it needs. */
export async function textPartOf(
  content: Readable,
  from: number,
  count: number,
): Promise<TextPart> {
  const decoder = new TextDecoder();
  let passed = 0;
  let kept = "";
  const keep = (text: string) => {
    kept += text.slice(Math.max(from - passed, 0));
    passed += text.length;
  };
  try {
    for await (const chunk of content) {
      keep(
        decoder.decode(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Uint8Array), {
          stream: true,
        }),
      );
      if (kept.length > count) break;
    }
    keep(decoder.decode());
  } finally {
    content.destroy();
  }
  const text = kept.slice(0, wholeCharactersIn(kept, count));
  return { text, next: text.length < kept.length ? from + text.length : null };
}
