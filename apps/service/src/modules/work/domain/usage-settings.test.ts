import { describe, expect, it } from "vitest";
import { engineCapsWithChanges, measuresWith, type EngineCaps } from "./usage-settings.js";

const CAPS: EngineCaps = {
  engineId: "claude-code",
  windows: { fiveHour: 90, sevenDay: undefined },
  dailyTokens: 1000,
  dailyDollars: undefined,
};

describe("measuresWith", () => {
  it("ticks a measure in the measures' order and keeps the others", () => {
    expect(measuresWith(["cost", "tokens"], "sevenDayWindow", true)).toEqual([
      "tokens",
      "sevenDayWindow",
      "cost",
    ]);
  });

  it("unticks one measure, and a measure already as asked stays so", () => {
    expect(measuresWith(["tokens", "cost"], "tokens", false)).toEqual(["cost"]);
    expect(measuresWith(["tokens"], "tokens", true)).toEqual(["tokens"]);
    expect(measuresWith([], "cost", false)).toEqual([]);
  });
});

describe("engineCapsWithChanges", () => {
  it("changes only the caps named, and leaves out stays as stored", () => {
    expect(engineCapsWithChanges(CAPS, { dailyDollars: 2.5 })).toEqual({
      ...CAPS,
      dailyDollars: 2.5,
    });
    expect(engineCapsWithChanges(CAPS, { windows: { sevenDay: 60 } }).windows).toEqual({
      fiveHour: 90,
      sevenDay: 60,
    });
  });

  it("turns a cap off with null", () => {
    expect(engineCapsWithChanges(CAPS, { windows: { fiveHour: null }, dailyTokens: null })).toEqual(
      {
        ...CAPS,
        windows: { fiveHour: undefined, sevenDay: undefined },
        dailyTokens: undefined,
      },
    );
  });

  it("changes nothing for no changes", () => {
    expect(engineCapsWithChanges(CAPS, {})).toEqual(CAPS);
  });
});
