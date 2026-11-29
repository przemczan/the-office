import { describe, expect, it } from "vitest";
import {
  addSavedDropReason,
  DROP_REASON_WORDS_MAX,
  inOfferedOrder,
  renameSavedDropReason,
  SAVED_DROP_REASONS_MAX,
  type SavedDropReason,
} from "./saved-drop-reason.js";
import { SavedDropReasonRefused } from "./saved-drop-reason-refused.js";

const at = (day: number) => new Date(Date.UTC(2026, 0, day));
const reason = (id: string, words: string, added: number, used?: number): SavedDropReason => ({
  id,
  words,
  addedAt: at(added),
  lastUsedAt: used === undefined ? null : at(used),
});

function reasonsOf(attempt: () => unknown): readonly string[] {
  try {
    attempt();
  } catch (error) {
    if (error instanceof SavedDropReasonRefused) return error.reasons;
    throw error;
  }
  throw new Error("It was not refused.");
}

describe("addSavedDropReason", () => {
  it("trims the words and starts unused", () => {
    const { savedDropReason, event } = addSavedDropReason("a", "  Out of scope ", [], at(1));
    expect(savedDropReason).toEqual(reason("a", "Out of scope", 1));
    expect(event.savedDropReason).toBe(savedDropReason);
  });

  it("refuses empty words, too long words and words another reason has, ignoring case", () => {
    const existing = [reason("a", "Out of scope", 1)];
    expect(reasonsOf(() => addSavedDropReason("b", "  ", existing, at(2)))).toHaveLength(1);
    expect(
      reasonsOf(() => addSavedDropReason("b", "x".repeat(DROP_REASON_WORDS_MAX + 1), [], at(2))),
    ).toHaveLength(1);
    expect(reasonsOf(() => addSavedDropReason("b", "OUT OF SCOPE", existing, at(2)))).toEqual([
      'Another saved reason already has those words: "OUT OF SCOPE".',
    ]);
  });

  it("refuses a reason past the list's size", () => {
    const full = Array.from({ length: SAVED_DROP_REASONS_MAX }, (_, i) =>
      reason(`${i}`, `r${i}`, 1),
    );
    expect(reasonsOf(() => addSavedDropReason("n", "New", full, at(2)))[0]).toContain("100");
  });
});

describe("renameSavedDropReason", () => {
  const first = reason("a", "Out of scope", 1);
  const second = reason("b", "Too risky", 2);

  it("keeps the reason's own words allowed, changing only the case", () => {
    const { savedDropReason } = renameSavedDropReason(first, " OUT of scope ", [first, second]);
    expect(savedDropReason).toEqual({ ...first, words: "OUT of scope" });
  });

  it("refuses the words of another reason, ignoring case", () => {
    expect(
      reasonsOf(() => renameSavedDropReason(first, "too RISKY", [first, second])),
    ).toHaveLength(1);
  });
});

describe("inOfferedOrder", () => {
  it("puts the last used first, then the unused by when added, newest first", () => {
    const list = [
      reason("old", "Old", 1),
      reason("used-early", "Early", 2, 5),
      reason("new", "New", 4),
      reason("used-late", "Late", 3, 9),
    ];
    expect(inOfferedOrder(list).map(({ id }) => id)).toEqual([
      "used-late",
      "used-early",
      "new",
      "old",
    ]);
  });
});
