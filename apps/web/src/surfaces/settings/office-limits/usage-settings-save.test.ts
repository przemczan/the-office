import type { EngineCaps, UsageSettings } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { capsTextOf, withCapText, type CapsText } from "./usage-settings-draft.ts";
import { draftsAfterSave, engineCapsSaveOf, rebasedDrafts } from "./usage-settings-save.ts";

const CLAUDE: EngineCaps = {
  engineId: "claude-code",
  windows: { fiveHour: 90, sevenDay: null },
  dailyTokens: 200_000,
  dailyDollars: null,
};
const LAB: EngineCaps = { engineId: "lab", dailyTokens: null, dailyDollars: 12.5 };

const SAVED: UsageSettings = { measures: ["tokens", "fiveHourWindow"], caps: [CLAUDE, LAB] };

const draftsOf = (settings: UsageSettings): readonly CapsText[] => settings.caps.map(capsTextOf);

describe("an engine card's Save", () => {
  it("has nothing to send while nothing changed, 200,000 against a saved 200000 included", () => {
    const drafted = withCapText(capsTextOf(CLAUDE), "dailyTokens", "200,000");

    expect(engineCapsSaveOf(drafted, CLAUDE)).toEqual({ changed: false, change: undefined });
  });

  it("sends only the cap kinds the user changed, null for a cap turned off", () => {
    let drafted = withCapText(capsTextOf(CLAUDE), "sevenDay", "60");
    drafted = withCapText(drafted, "dailyTokens", "");

    expect(engineCapsSaveOf(drafted, CLAUDE)).toEqual({
      changed: true,
      change: { windows: { sevenDay: 60 }, dailyTokens: null },
    });
    expect(engineCapsSaveOf(withCapText(capsTextOf(LAB), "dailyDollars", "20"), LAB)).toEqual({
      changed: true,
      change: { dailyDollars: 20 },
    });
  });

  it("is held while a field has a problem, the card still changed", () => {
    const drafted = withCapText(capsTextOf(LAB), "dailyDollars", "ten");

    expect(engineCapsSaveOf(drafted, LAB)).toEqual({ changed: true, change: undefined });
  });
});

describe("the drafts once the settings are read again", () => {
  it("take another person's changes and keep the user's own", () => {
    const mine = draftsOf(SAVED).map((caps) =>
      caps.engineId === "lab" ? withCapText(caps, "dailyDollars", "20") : caps,
    );
    const saved: UsageSettings = {
      measures: ["fiveHourWindow"],
      caps: [
        { ...CLAUDE, dailyTokens: 300_000 },
        { engineId: "lab", dailyTokens: 5, dailyDollars: 99 },
      ],
    };

    const rebased = rebasedDrafts(mine, SAVED, saved);

    expect(rebased[0]?.dailyTokens).toBe("300000");
    expect(rebased[1]).toEqual({ engineId: "lab", dailyTokens: "5", dailyDollars: "20" });
  });

  it("let an engine added meanwhile join and one removed leave", () => {
    const saved: UsageSettings = {
      measures: SAVED.measures,
      caps: [CLAUDE, { engineId: "strata", dailyTokens: null, dailyDollars: null }],
    };

    expect(rebasedDrafts(draftsOf(SAVED), SAVED, saved).map(({ engineId }) => engineId)).toEqual([
      "claude-code",
      "strata",
    ]);
  });

  it("give Window caps to an account that gained them, and take them from one that lost them", () => {
    const saved: UsageSettings = {
      measures: SAVED.measures,
      caps: [
        { engineId: "claude-code", dailyTokens: 200_000, dailyDollars: null },
        { ...LAB, windows: { fiveHour: 90, sevenDay: 90 } },
      ],
    };

    const rebased = rebasedDrafts(draftsOf(SAVED), SAVED, saved);

    expect(rebased[0]?.windows).toBeUndefined();
    expect(rebased[1]?.windows).toEqual({ fiveHour: "90", sevenDay: "90" });
  });
});

describe("the drafts once an engine's Save is answered", () => {
  it("show that engine as saved and keep every other engine's unsaved changes", () => {
    const mine = [
      withCapText(capsTextOf(CLAUDE), "dailyTokens", "250,000"),
      withCapText(capsTextOf(LAB), "dailyDollars", "20"),
    ];
    const saved: UsageSettings = {
      measures: SAVED.measures,
      caps: [{ ...CLAUDE, dailyTokens: 250_000 }, LAB],
    };

    const after = draftsAfterSave(mine, SAVED, saved, "claude-code");

    expect(after[0]).toEqual(capsTextOf({ ...CLAUDE, dailyTokens: 250_000 }));
    expect(after[1]?.dailyDollars).toBe("20");
    expect(engineCapsSaveOf(after[1]!, LAB).changed).toBe(true);
  });
});
