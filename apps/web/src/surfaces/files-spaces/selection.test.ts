import { describe, expect, it } from "vitest";
import {
  allToggled,
  keptListed,
  NO_SELECTION,
  pickedInOrder,
  rangeToggled,
  selectionState,
  toggled,
} from "./selection.ts";

const ORDER = ["a", "b", "c", "d", "e"];

function picked(selection: { readonly picked: ReadonlySet<string> }): string[] {
  return ORDER.filter((id) => selection.picked.has(id));
}

describe("the listing's selection", () => {
  it("picks a row with a press on its box, and clears it with another", () => {
    const once = toggled(NO_SELECTION, "b");
    expect(picked(once)).toEqual(["b"]);
    expect(once.anchor).toBe("b");
    expect(picked(toggled(once, "b"))).toEqual([]);
  });

  it("picks the run from the row pressed last with a Shift-press, either way up", () => {
    const fromB = toggled(NO_SELECTION, "b");
    expect(picked(rangeToggled(fromB, ORDER, "d"))).toEqual(["b", "c", "d"]);
    const fromD = toggled(NO_SELECTION, "d");
    expect(picked(rangeToggled(fromD, ORDER, "a"))).toEqual(["a", "b", "c", "d"]);
  });

  it("clears the run when the Shift-pressed row was picked", () => {
    const all = allToggled(toggled(NO_SELECTION, "a"), ORDER);
    expect(picked(rangeToggled(all, ORDER, "c"))).toEqual(["d", "e"]);
  });

  it("takes a Shift-press with no row pressed before as a plain press", () => {
    expect(picked(rangeToggled(NO_SELECTION, ORDER, "c"))).toEqual(["c"]);
  });

  it("says whether none, some or every row is picked, for the head's box", () => {
    expect(selectionState(NO_SELECTION, ORDER)).toBe("none");
    expect(selectionState(toggled(NO_SELECTION, "a"), ORDER)).toBe("some");
    expect(selectionState(allToggled(NO_SELECTION, ORDER), ORDER)).toBe("all");
  });

  it("picks every row with the head's box, and clears them once all are", () => {
    const some = toggled(NO_SELECTION, "a");
    const all = allToggled(some, ORDER);
    expect(picked(all)).toEqual(ORDER);
    expect(picked(allToggled(all, ORDER))).toEqual([]);
  });

  it("drops rows no longer listed, and the anchor with them", () => {
    const selection = rangeToggled(toggled(NO_SELECTION, "a"), ORDER, "c");
    const kept = keptListed(selection, ["a", "b", "d", "e"]);
    expect(picked(kept)).toEqual(["a", "b"]);
    expect(kept.anchor).toBeNull();
    expect(keptListed(kept, ORDER)).toBe(kept);
  });

  it("gives the picked rows in the listing's order", () => {
    const selection = toggled(toggled(NO_SELECTION, "d"), "b");
    const rows = ORDER.map((id) => ({ id }));
    expect(pickedInOrder(selection, rows).map(({ id }) => id)).toEqual(["b", "d"]);
  });
});
