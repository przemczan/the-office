import type { UsageSettings } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { capFieldProblem, draftOf, withMeasure } from "./usage-settings-draft.ts";

const SAVED: UsageSettings = {
  measures: ["fiveHourWindow", "tokens"],
  caps: [
    {
      engineId: "claude-code",
      windows: { fiveHour: 90, sevenDay: null },
      dailyTokens: null,
      dailyDollars: 12.5,
    },
    { engineId: "openai-compatible-api", dailyTokens: 2_000_000, dailyDollars: null },
  ],
};

describe("the Usage card's draft", () => {
  it("reads the saved settings back unchanged, the measures in the checkboxes' order", () => {
    const draft = draftOf(SAVED);

    expect(draft.measures).toEqual(["tokens", "fiveHourWindow"]);
    expect(draft.caps[0]).toEqual({
      engineId: "claude-code",
      windows: { fiveHour: "90", sevenDay: "" },
      dailyTokens: "",
      dailyDollars: "12.5",
    });
  });

  it("ticks and unticks measures in the checkboxes' order", () => {
    const ticked = withMeasure(draftOf(SAVED), "cost", true);
    expect(ticked.measures).toEqual(["tokens", "fiveHourWindow", "cost"]);

    const none = (["tokens", "fiveHourWindow", "cost"] as const).reduce(
      (draft, measure) => withMeasure(draft, measure, false),
      ticked,
    );
    expect(none.measures).toEqual([]);
  });

  it.each([
    ["fiveHour", "0"],
    ["sevenDay", "101"],
    ["fiveHour", "50.5"],
    ["dailyTokens", "0"],
    ["dailyTokens", "1.5"],
    ["dailyDollars", "-3"],
    ["dailyDollars", "ten"],
  ] as const)("holds Save on a %s cap of %s", (kind, text) => {
    expect(capFieldProblem(kind, text)).toBeDefined();
  });
});
