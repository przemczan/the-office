import type { ClaudeCodeEngine, EngineSettings } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../../api/api-client.ts";
import { draftOf, newClaudeCodeEngine } from "./engine-settings-draft.ts";
import {
  rebasedDraft,
  savedSteps,
  saveStepsOf,
  standInStepsOf,
  withoutAdded,
  type EngineSettingsStep,
} from "./engine-settings-save.ts";

const CLAUDE_CODE: ClaudeCodeEngine = {
  id: "claude-code",
  name: "Claude Code",
  kind: "claude-code",
  defaultModel: "claude-sonnet-5-5",
  defaultEffort: null,
  claudeCodeP: false,
};

const WORK: ClaudeCodeEngine = { ...CLAUDE_CODE, id: "work", name: "Work" };

const SAVED: EngineSettings = {
  engines: [CLAUDE_CODE, WORK],
  officeDefault: { engineType: "claude-code", engineId: "claude-code" },
  searchEndpoint: null,
  modelPrices: [],
  standInEngines: ["work"],
  askBeforeSwitchAbove: 100_000,
  windowStarts: [],
  modelLists: [],
  timeZone: "UTC",
};

describe("a Save of Settings › Engines", () => {
  it("sends only the engine the user changed, never the others as they were read", () => {
    const draft = {
      ...draftOf(SAVED),
      claudeCodeEngines: [CLAUDE_CODE, { ...WORK, name: "Work 2" }],
    };

    expect(saveStepsOf(draft, SAVED)).toEqual([
      {
        kind: "change",
        engineId: "work",
        change: {
          engine: {
            name: "Work 2",
            kind: "claude-code",
            defaultModel: "claude-sonnet-5-5",
            defaultEffort: null,
            claudeCodeP: false,
          },
        },
      },
    ]);
  });

  it("keeps the user's changes and takes another person's save everywhere else when the settings are read again", () => {
    const mine = {
      ...draftOf(SAVED),
      claudeCodeEngines: [
        { ...CLAUDE_CODE, defaultEffort: "high" as const },
        WORK,
        { ...newClaudeCodeEngine(SAVED), name: "New" },
      ],
      askBeforeSwitchAbove: "5000",
    };
    const theirs: EngineSettings = {
      ...SAVED,
      engines: [CLAUDE_CODE, { ...WORK, name: "Theirs" }, { ...WORK, id: "added", name: "Added" }],
      standInEngines: ["added", "work"],
      searchEndpoint: { baseUrl: "http://searxng" },
    };

    const rebased = rebasedDraft(mine, SAVED, theirs);

    expect(
      rebased.claudeCodeEngines.map(({ name, defaultEffort }) => [name, defaultEffort]),
    ).toEqual([
      ["Claude Code", "high"],
      ["Theirs", null],
      ["Added", null],
      ["New", null],
    ]);
    expect(rebased).toMatchObject({
      standInEngines: ["added", "work"],
      searchEndpoint: { baseUrl: "http://searxng" },
      askBeforeSwitchAbove: "5000",
    });
    // Only what the user changed is sent on top of their save.
    expect(saveStepsOf(rebased, theirs)?.map(({ kind }) => kind)).toEqual([
      "change",
      "add",
      "settings",
    ]);
  });

  it("drops an engine another person removed meanwhile", () => {
    const left: EngineSettings = { ...SAVED, engines: [CLAUDE_CODE], standInEngines: [] };

    const rebased = rebasedDraft(draftOf(SAVED), SAVED, left);

    expect(rebased.claudeCodeEngines).toEqual([CLAUDE_CODE]);
    expect(rebased.standInEngines).toEqual([]);
  });
});

describe("the Stand-in Engines a Save sends", () => {
  it("places each engine after the one it follows, taking off those left out", () => {
    expect(standInStepsOf(["a", "b", "c"], ["c", "a"])).toEqual([
      { kind: "remove-stand-in", engineId: "b" },
      { kind: "place-stand-in", engineId: "c", after: null },
    ]);
    expect(standInStepsOf(["a", "b"], ["b", "a", "d"])).toEqual([
      { kind: "place-stand-in", engineId: "b", after: null },
      { kind: "place-stand-in", engineId: "d", after: "a" },
    ]);
    expect(standInStepsOf(["a", "b"], ["a", "b"])).toEqual([]);
  });
});

describe("sending a Save's steps", () => {
  const steps: readonly EngineSettingsStep[] = [
    { kind: "add", at: { kind: "claude-code", index: 2 }, addition: { engine: CLAUDE_CODE } },
    { kind: "settings", changes: { askBeforeSwitchAbove: 0 } },
    { kind: "remove-stand-in", engineId: "work" },
  ];

  it("stops at the first refused, telling the settings saved before it and the engines added", async () => {
    const refusal = new ApiError(422, "Refused", ["Give the context size."]);
    const sent: string[] = [];

    const outcome = await savedSteps(steps, async (step) => {
      sent.push(step.kind);
      if (step.kind === "settings") throw refusal;
      return SAVED;
    });

    expect(sent).toEqual(["add", "settings"]);
    expect(outcome).toEqual({
      saved: SAVED,
      added: [{ kind: "claude-code", index: 2 }],
      error: refusal,
    });
  });

  it("leaves out of the draft the new engines a Save added", () => {
    const draft = {
      ...draftOf(SAVED),
      claudeCodeEngines: [
        CLAUDE_CODE,
        WORK,
        { ...newClaudeCodeEngine(SAVED), name: "One" },
        { ...newClaudeCodeEngine(SAVED), name: "Two" },
      ],
    };

    const left = withoutAdded(draft, [
      { kind: "claude-code", index: 2 },
      { kind: "claude-code", index: 3 },
    ]);

    expect(left.claudeCodeEngines).toEqual([CLAUDE_CODE, WORK]);
  });
});
