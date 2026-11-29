import { describe, expect, it } from "vitest";
import {
  NOTHING_PICKED,
  pickedAmong,
  pickedMark,
  pressAll,
  pressAttachment,
} from "./attachment-selection.ts";

const YOURS = ["a", "b", "c", "d"];

describe("an Attachment selection", () => {
  it("picks and clears one by a press", () => {
    const picked = pressAttachment(NOTHING_PICKED, YOURS, "b", false);
    expect([...picked.picked]).toEqual(["b"]);
    expect(picked.anchor).toBe("b");
    expect(pressAttachment(picked, YOURS, "b", false).picked.size).toBe(0);
  });

  it("picks the run from the one pressed last with Shift, and clears it the same way", () => {
    const first = pressAttachment(NOTHING_PICKED, YOURS, "a", false);
    const run = pressAttachment(first, YOURS, "c", true);
    expect(pickedAmong(run, YOURS)).toEqual(["a", "b", "c"]);
    // "a" is pressed again, so it is cleared with the run between it and the anchor "c".
    expect(pickedAmong(pressAttachment(run, YOURS, "a", true), YOURS)).toEqual([]);
  });

  it("never picks one that isn't yours", () => {
    expect(pressAttachment(NOTHING_PICKED, YOURS, "x", false)).toBe(NOTHING_PICKED);
  });

  it("counts only what is still yours and shown", () => {
    const picked = pressAll(NOTHING_PICKED, YOURS);
    expect(pickedAmong(picked, ["a", "b"])).toEqual(["a", "b"]);
  });

  it("marks the bar's box as none, some or all, and a press picks all or none", () => {
    expect(pickedMark(NOTHING_PICKED, YOURS)).toBe(false);
    const some = pressAttachment(NOTHING_PICKED, YOURS, "a", false);
    expect(pickedMark(some, YOURS)).toBe("mixed");
    const all = pressAll(some, YOURS);
    expect(pickedMark(all, YOURS)).toBe(true);
    expect(pressAll(all, YOURS)).toBe(NOTHING_PICKED);
  });
});
