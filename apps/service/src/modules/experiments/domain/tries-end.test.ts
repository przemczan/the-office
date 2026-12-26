import { NEW_EXPERIMENT_SETUP } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  bestIsToBeProvenAgain,
  needsAFreshLook,
  nothingBetterInARow,
  resultOf,
  whyNoMoreTries,
  type TryResult,
} from "./tries-end.js";

const SETUP = { ...NEW_EXPERIMENT_SETUP, title: "Faster unit tests", roleKey: "developer" };

function undone(count: number): TryResult[] {
  return Array.from({ length: count }, () => "undone");
}

describe("What ends an Experiment (spec 2.21)", () => {
  it("is its budget in tries or in tokens, whichever is spent first", () => {
    const setup = { ...SETUP, tries: 3, tokens: 50_000 };
    expect(whyNoMoreTries(setup, undone(2), 49_999)).toBeUndefined();
    expect(whyNoMoreTries(setup, undone(3), 0)).toBe("its budget in tries is spent");
    expect(whyNoMoreTries(setup, [], 50_000)).toBe("its budget in tokens is spent");
  });

  it("is nothing better in as many tries in a row as set, a kept try counting anew", () => {
    const setup = { ...SETUP, tries: null, tokens: 50_000, endAfterNothingBetter: 2 };
    expect(whyNoMoreTries(setup, ["undone", "kept", "no-score"], 0)).toBeUndefined();
    expect(whyNoMoreTries(setup, ["kept", "no-score", "undone"], 0)).toBe(
      "nothing better in 2 tries in a row",
    );
    const never = { ...setup, endAfterNothingBetter: null };
    expect(whyNoMoreTries(never, undone(40), 0)).toBeUndefined();
  });

  it("counts the tries since the last kept one", () => {
    expect(nothingBetterInARow([])).toBe(0);
    expect(nothingBetterInARow(undone(2))).toBe(2);
    expect(nothingBetterInARow(["undone", "kept"])).toBe(0);
  });

  it("asks for the best again after every third try in a row with no score", () => {
    const none: TryResult[] = ["no-score", "no-score", "no-score"];
    expect(bestIsToBeProvenAgain([])).toBe(false);
    expect(bestIsToBeProvenAgain(none)).toBe(true);
    expect(bestIsToBeProvenAgain(["kept", ...none])).toBe(true);
    expect(bestIsToBeProvenAgain([...none, "no-score"])).toBe(false);
    expect(bestIsToBeProvenAgain([...none, "undone"])).toBe(false);
  });

  it("asks for a fresh look after every fifth try in a row with nothing better", () => {
    expect(needsAFreshLook([])).toBe(false);
    expect(needsAFreshLook(undone(5))).toBe(true);
    expect(needsAFreshLook(undone(6))).toBe(false);
  });

  it("found something better when any try was kept", () => {
    expect(resultOf(["kept", "undone"])).toBe("better-found");
    expect(resultOf(undone(2))).toBe("nothing-better");
  });
});
