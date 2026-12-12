import type { EngineCaps } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { capFieldProblem, capNumberOf, capsTextOf, withCapText } from "./usage-settings-draft.ts";

const WITH_WINDOWS: EngineCaps = {
  engineId: "claude-code",
  windows: { fiveHour: 90, sevenDay: null },
  dailyTokens: null,
  dailyDollars: 12.5,
};

const WITHOUT_WINDOWS: EngineCaps = {
  engineId: "openai-compatible-api",
  dailyTokens: 2_000_000,
  dailyDollars: null,
};

describe("an engine card's fields", () => {
  it("read the saved caps back unchanged, an off cap empty", () => {
    expect(capsTextOf(WITH_WINDOWS)).toEqual({
      engineId: "claude-code",
      windows: { fiveHour: "90", sevenDay: "" },
      dailyTokens: "",
      dailyDollars: "12.5",
    });
    expect(capsTextOf(WITHOUT_WINDOWS)).toEqual({
      engineId: "openai-compatible-api",
      dailyTokens: "2000000",
      dailyDollars: "",
    });
  });

  it("take a Window cap only on an engine with windows", () => {
    expect(withCapText(capsTextOf(WITH_WINDOWS), "sevenDay", "60").windows).toEqual({
      fiveHour: "90",
      sevenDay: "60",
    });
    expect(withCapText(capsTextOf(WITHOUT_WINDOWS), "fiveHour", "60")).toEqual(
      capsTextOf(WITHOUT_WINDOWS),
    );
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
    expect(capNumberOf(kind, text)).toBeNull();
  });

  it("reads tokens typed with thousands separators", () => {
    expect(capNumberOf("dailyTokens", "200,000")).toBe(200_000);
    expect(capNumberOf("dailyTokens", "")).toBeNull();
  });
});
