import type { EngineCaps, UsageMeasure } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  capReadingOf,
  engineStandingOf,
  measuresSavedWords,
  offNoteOf,
  waitingForCapWords,
  type EngineUse,
} from "./usage-caps-words.ts";
import { capsTextOf, withCapText } from "./usage-settings-draft.ts";

const CLAUDE: EngineCaps = {
  engineId: "claude-code",
  windows: { fiveHour: 90, sevenDay: 90 },
  dailyTokens: null,
  dailyDollars: null,
};
const API: EngineCaps = { engineId: "api", dailyTokens: 2_000_000, dailyDollars: 50 };

const ALL: readonly UsageMeasure[] = ["tokens", "fiveHourWindow", "sevenDayWindow", "cost"];

function useOf(fiveHour: number | null, today = { tokens: 0, dollars: 0 }): EngineUse {
  return {
    windows:
      fiveHour === null
        ? null
        : {
            fiveHour: { percentUsed: fiveHour, resetsAt: null },
            sevenDay: { percentUsed: 10, resetsAt: null },
          },
    today,
    todayResetsAt: undefined,
  };
}

describe("a cap's reading", () => {
  it("reads a window against its cap, its mark at the cap", () => {
    expect(capReadingOf("fiveHour", capsTextOf(CLAUDE), useOf(42))).toEqual({
      kind: "read",
      share: 42,
      mark: 90,
      level: "calm",
      used: "42%",
      rest: " used",
    });
    expect(capReadingOf("fiveHour", capsTextOf(CLAUDE), useOf(75))).toMatchObject({
      level: "near",
    });
    expect(capReadingOf("fiveHour", capsTextOf(CLAUDE), useOf(90))).toMatchObject({
      level: "over",
    });
  });

  it("reads a window with no cap near from 80% of the window, with no mark", () => {
    const caps = withCapText(capsTextOf(CLAUDE), "fiveHour", "");

    expect(capReadingOf("fiveHour", caps, useOf(85))).toMatchObject({ level: "near", mark: null });
  });

  it("says when the windows aren't read yet, and when the engine has none", () => {
    expect(capReadingOf("fiveHour", capsTextOf(CLAUDE), useOf(null))).toEqual({ kind: "unread" });
    expect(capReadingOf("fiveHour", capsTextOf(API), useOf(null))).toEqual({ kind: "none" });
  });

  it("reads the office day's use against a Daily cap, or with no bar when it is off", () => {
    const use = useOf(null, { tokens: 1_700_000, dollars: 18.4 });

    expect(capReadingOf("dailyTokens", capsTextOf(API), use)).toMatchObject({
      level: "near",
      share: 85,
      used: "1.7M",
      rest: " of 2M today",
    });
    expect(capReadingOf("dailyDollars", capsTextOf(CLAUDE), use)).toEqual({
      kind: "read",
      share: null,
      mark: null,
      level: "calm",
      used: "$18.40",
      rest: " today · no cap",
    });
  });
});

describe("an engine card's badge", () => {
  it("is past a cap before near one, by the caps as typed", () => {
    const use = useOf(87, { tokens: 2_100_000, dollars: 0 });

    expect(engineStandingOf(capsTextOf(API), use, ALL)).toEqual({
      tone: "danger",
      words: "Past a cap",
    });
    expect(engineStandingOf(capsTextOf(CLAUDE), use, ALL)).toEqual({
      tone: "warning",
      words: "Near a cap",
    });
    expect(
      engineStandingOf(withCapText(capsTextOf(CLAUDE), "fiveHour", "100"), useOf(50), ALL).words,
    ).toBe("Within its caps");
  });

  it("weighs only the caps whose measure is ticked in the saved measures", () => {
    const use = useOf(87);

    expect(engineStandingOf(capsTextOf(CLAUDE), use, ["tokens"]).words).toBe("No caps on");
    expect(engineStandingOf(capsTextOf(CLAUDE), use, ["sevenDayWindow"]).words).toBe(
      "Within its caps",
    );
  });

  it("says the windows aren't read yet while a Window cap is on", () => {
    expect(engineStandingOf(capsTextOf(CLAUDE), useOf(null), ALL)).toEqual({
      tone: "neutral",
      words: "Windows not read yet",
    });
  });

  it("has no caps on when every field is empty", () => {
    const empty = { engineId: "api", dailyTokens: "", dailyDollars: "" };

    expect(engineStandingOf(empty, useOf(null), ALL).words).toBe("No caps on");
  });
});

describe("the Usage tab's words", () => {
  it("names the measure a cap that holds nothing waits for", () => {
    expect(offNoteOf("sevenDay")).toBe(
      "Holds no Start: Usage estimates aren't made in the 7-day window.",
    );
    expect(offNoteOf("dailyDollars")).toBe("Holds no Start: Usage estimates aren't made in cost.");
  });

  it("says what a measure's change did", () => {
    expect(measuresSavedWords(["Tokens", "Cost"])).toBe("Usage estimates now in Tokens, Cost.");
    expect(measuresSavedWords([])).toBe("Usage estimates are off.");
  });

  it("counts the Tasks waiting for a cap", () => {
    expect(waitingForCapWords(1)).toBe("1 Task waits in the queue for a cap");
    expect(waitingForCapWords(3)).toBe("3 Tasks wait in the queue for a cap");
  });
});
