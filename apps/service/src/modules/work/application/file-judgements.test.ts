import { describe, expect, it } from "vitest";
import { FileJudgements } from "./file-judgements.js";

const judgements = new FileJudgements();
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("FileJudgements", () => {
  it("judges a file as an Attachment is: its media type by name, text by its bytes", () => {
    expect(judgements.judge("notes.txt", bytes("hello"), true)).toEqual({
      mediaType: "text/plain",
      text: true,
    });
    expect(judgements.judge("blob.bin", new Uint8Array([1, 0, 2]), true)).toEqual({
      mediaType: "application/octet-stream",
      text: false,
    });
    expect(judgements.judge("photo.png", bytes("not really a png"), true).text).toBe(false);
  });

  it("keeps a first part text when a multi-byte character is cut at its end, but not a whole file", () => {
    const cut = bytes("zażółć").subarray(0, -1);

    expect(judgements.judge("notes.txt", cut, false).text).toBe(true);
    expect(judgements.judge("notes.txt", cut, true).text).toBe(false);
  });
});
