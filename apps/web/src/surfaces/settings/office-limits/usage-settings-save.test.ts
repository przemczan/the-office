import type { UsageSettings } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../../api/api-client.ts";
import { draftOf, withCapText, withMeasure } from "./usage-settings-draft.ts";
import {
  rebasedDraft,
  savedSteps,
  saveStepsOf,
  type UsageSettingsStep,
} from "./usage-settings-save.ts";

const SAVED: UsageSettings = {
  measures: ["tokens", "fiveHourWindow"],
  caps: [
    {
      engineId: "claude-code",
      windows: { fiveHour: 90, sevenDay: null },
      dailyTokens: 200_000,
      dailyDollars: null,
    },
    { engineId: "lab", dailyTokens: null, dailyDollars: 12.5 },
  ],
};

describe("a Save of Settings › Office limits' Usage", () => {
  it("sends nothing while nothing changed, 200,000 against a saved 200000 included", () => {
    const draft = withCapText(draftOf(SAVED), "claude-code", "dailyTokens", "200,000");

    expect(saveStepsOf(draft, SAVED)).toEqual([]);
  });

  it("sends each measure ticked or unticked on its own, in the checkboxes' order", () => {
    const draft = withMeasure(withMeasure(draftOf(SAVED), "cost", true), "tokens", false);

    expect(saveStepsOf(draft, SAVED)).toEqual([
      { kind: "measure", measure: "tokens", ticked: false },
      { kind: "measure", measure: "cost", ticked: true },
    ]);
  });

  it("sends an engine with only the cap kinds the user changed, null for a cap turned off", () => {
    let draft = withCapText(draftOf(SAVED), "claude-code", "sevenDay", "60");
    draft = withCapText(draft, "claude-code", "dailyTokens", "");
    draft = withCapText(draft, "lab", "dailyDollars", "20");

    expect(saveStepsOf(draft, SAVED)).toEqual([
      {
        kind: "caps",
        engineId: "claude-code",
        change: { windows: { sevenDay: 60 }, dailyTokens: null },
      },
      { kind: "caps", engineId: "lab", change: { dailyDollars: 20 } },
    ]);
  });

  it("sends nothing while a field has a problem", () => {
    const draft = withCapText(draftOf(SAVED), "lab", "dailyDollars", "ten");

    expect(saveStepsOf(draft, SAVED)).toBeUndefined();
  });
});

describe("the draft once the settings are read again", () => {
  it("takes another person's changes and keeps the user's own", () => {
    const mine = withCapText(
      withMeasure(draftOf(SAVED), "cost", true),
      "lab",
      "dailyDollars",
      "20",
    );
    const saved: UsageSettings = {
      measures: ["fiveHourWindow"],
      caps: [
        { ...SAVED.caps[0]!, dailyTokens: 300_000 },
        { engineId: "lab", dailyTokens: 5, dailyDollars: 99 },
      ],
    };

    const rebased = rebasedDraft(mine, SAVED, saved);

    expect(rebased.measures).toEqual(["fiveHourWindow", "cost"]);
    expect(rebased.caps[0]?.dailyTokens).toBe("300000");
    expect(rebased.caps[1]).toEqual({ engineId: "lab", dailyTokens: "5", dailyDollars: "20" });
  });

  it("lets an engine added meanwhile join and one removed leave", () => {
    const mine = withCapText(draftOf(SAVED), "lab", "dailyDollars", "20");
    const saved: UsageSettings = {
      measures: SAVED.measures,
      caps: [SAVED.caps[0]!, { engineId: "strata", dailyTokens: null, dailyDollars: null }],
    };

    expect(rebasedDraft(mine, SAVED, saved).caps.map(({ engineId }) => engineId)).toEqual([
      "claude-code",
      "strata",
    ]);
  });

  it("gives Window caps an account gained, and takes them from one that lost them", () => {
    const saved: UsageSettings = {
      measures: SAVED.measures,
      caps: [
        { engineId: "claude-code", dailyTokens: 200_000, dailyDollars: null },
        { ...SAVED.caps[1]!, windows: { fiveHour: 90, sevenDay: 90 } },
      ],
    };

    const rebased = rebasedDraft(draftOf(SAVED), SAVED, saved);

    expect(rebased.caps[0]?.windows).toBeUndefined();
    expect(rebased.caps[1]?.windows).toEqual({ fiveHour: "90", sevenDay: "90" });
  });
});

describe("sending the steps", () => {
  const STEPS: readonly UsageSettingsStep[] = [
    { kind: "measure", measure: "cost", ticked: true },
    { kind: "caps", engineId: "lab", change: { dailyDollars: 20 } },
    { kind: "caps", engineId: "claude-code", change: { dailyTokens: null } },
  ];

  it("answers the settings as the last request saved them", async () => {
    const outcome = await savedSteps(STEPS, async (step) => ({
      ...SAVED,
      measures: step.kind === "measure" ? ["cost"] : ["tokens"],
    }));

    expect(outcome.error).toBeUndefined();
    expect(outcome.saved?.measures).toEqual(["tokens"]);
  });

  it("stops at the first refusal, what was sent before it staying saved", async () => {
    const sent: UsageSettingsStep[] = [];
    const refusal = new ApiError(400, "The engines changed meanwhile.");

    const outcome = await savedSteps(STEPS, async (step) => {
      sent.push(step);
      if (step.kind === "caps") throw refusal;
      return { ...SAVED, measures: ["cost"] };
    });

    expect(sent).toEqual(STEPS.slice(0, 2));
    expect(outcome.saved?.measures).toEqual(["cost"]);
    expect(outcome.error).toBe(refusal);
  });
});
