import { describe, expect, it } from "vitest";
import { childKeys } from "./index-keys.js";
import { nameSearchWords } from "./name-search-words.js";

describe("childKeys", () => {
  it("gives a name alone its plain key, under its folder's key", () => {
    expect(childKeys("docs", [{ name: "Ünïcode.MD", heldKey: undefined }])).toEqual([
      { key: "docs/ünïcode.md", clash: false },
    ]);
    expect(childKeys("", [{ name: "A", heldKey: "a\u0001A" }])).toEqual([
      { key: "a", clash: false },
    ]);
  });

  it("keeps the plain key with its holder among three names clashing by case", () => {
    const keys = childKeys("", [
      { name: "NOTES", heldKey: undefined },
      { name: "notes", heldKey: "notes" },
      { name: "Notes", heldKey: undefined },
    ]);

    expect(keys).toEqual([
      { key: "notes\u0001NOTES", clash: true },
      { key: "notes", clash: true },
      { key: "notes\u0001Notes", clash: true },
    ]);
  });

  it("compares names after NFC, so composed and decomposed forms clash", () => {
    const keys = childKeys("", [
      { name: "éte.txt", heldKey: undefined },
      { name: "éte.txt", heldKey: undefined },
    ]);

    expect(keys.map(({ clash }) => clash)).toEqual([true, true]);
  });
});

describe("nameSearchWords", () => {
  it("splits on punctuation, lower-cases and keeps each word once", () => {
    expect(nameSearchWords("Spec.MD spec_v2 (draft)")).toEqual(["spec", "md", "v2", "draft"]);
    expect(nameSearchWords("…")).toEqual([]);
  });
});
