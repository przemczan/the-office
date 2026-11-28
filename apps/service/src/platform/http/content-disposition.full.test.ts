import { describe, expect, it } from "vitest";
import { dispositionOf } from "./content-disposition.js";

describe("dispositionOf", () => {
  it("gives any name whole in filename*, and in filename with what can't stand in quotes replaced", () => {
    expect(dispositionOf("attachment", 'Zażółć "notes"\\draft.txt')).toBe(
      `attachment; filename="Za____ _notes__draft.txt"; filename*=UTF-8''${encodeURIComponent('Zażółć "notes"\\draft.txt')}`,
    );
  });

  it("escapes in filename* the characters encodeURIComponent leaves", () => {
    expect(dispositionOf("inline", "Ann's (draft)*.txt")).toBe(
      `inline; filename="Ann's (draft)*.txt"; filename*=UTF-8''Ann%27s%20%28draft%29%2A.txt`,
    );
  });
});
