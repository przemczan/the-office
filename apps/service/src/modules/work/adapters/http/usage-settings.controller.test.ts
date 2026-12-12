import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { usageSettingsSchema, usageTodaySchema, type UsageSettings } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  EngineModelLists,
  EngineModels,
  FIRST_CLAUDE_CODE_ENGINE,
  type Engine,
} from "../../../engine/index.js";
import { EngineSettingsForTests } from "../../../engine/index.fixtures.js";
import { Schedule } from "../../../../platform/schedule/schedule.js";
import { ManualSchedule } from "../../../../platform/schedule/schedule.fixtures.js";
import { UsageSettingsChanged } from "../../domain/office-limit-events.js";
import {
  DayUsageForTests,
  ModelPricesForTests,
  WorkSettingsForTests,
} from "../../ports/work-ports.fixtures.js";
import { WorkSettings } from "../../ports/work-settings.js";
import {
  sendJson,
  startWorkApplication,
  webEventsOf,
  type WorkApplication,
} from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "usage-settings-http-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

/** A second Claude Code account, which has windows of its own. */
const WORK_ACCOUNT: Engine = {
  ...FIRST_CLAUDE_CODE_ENGINE,
  id: "work-account",
  name: "Work account",
};

/** An API engine beside the Claude Code engines. */
const LAB: Engine = {
  id: "lab",
  name: "Lab",
  kind: "openai-compatible-api",
  defaultModel: "coder",
  defaultEffort: null,
  baseUrl: "http://lab",
  key: "",
  models: [{ id: "coder", contextWindow: 32_000 }],
};

/** The office's clock, at 15:00 local time on 12 December 2026. */
let schedule: ManualSchedule;

beforeEach(async () => {
  // The settings of the test's own: every test file's Starts and estimates read the stored ones.
  const engines = new EngineSettingsForTests({
    engines: [FIRST_CLAUDE_CODE_ENGINE, WORK_ACCOUNT, LAB],
    searchEndpoint: null,
    modelPrices: [],
  });
  schedule = new ManualSchedule();
  schedule.setTime(new Date(2026, 11, 12, 15, 0));
  work = await startWorkApplication(officeData, [
    { provide: WorkSettings, useValue: new WorkSettingsForTests() },
    { provide: EngineModels, useValue: new EngineModels(engines) },
    { provide: Schedule, useValue: schedule },
  ]);
  // The models listed as the application starts aren't this file's: only the settings' events count.
  await work.app.get(EngineModelLists).settled();
  work.published.length = 0;
});

afterEach(async () => {
  await work.app.close();
});

async function readUsageSettings(): Promise<UsageSettings> {
  const response = await sendJson(work, "GET", "/settings/usage");
  return usageSettingsSchema.parse(await response.json());
}

const capsOf = (settings: UsageSettings, engineId: string) =>
  settings.caps.find((caps) => caps.engineId === engineId);

describe("PUT /api/settings/usage/measures/:measure", () => {
  it("ticks and unticks one measure, keeps the others, and announces the settings", async () => {
    const ticked = await sendJson(work, "PUT", "/settings/usage/measures/cost", { ticked: true });

    expect(ticked.status).toBe(200);
    expect(usageSettingsSchema.parse(await ticked.json()).measures).toEqual([
      "tokens",
      "fiveHourWindow",
      "cost",
    ]);

    await sendJson(work, "PUT", "/settings/usage/measures/tokens", { ticked: false });

    expect((await readUsageSettings()).measures).toEqual(["fiveHourWindow", "cost"]);
    expect(work.published).toEqual([
      expect.any(UsageSettingsChanged),
      expect.any(UsageSettingsChanged),
    ]);
    expect(webEventsOf(work)).toEqual([
      { type: "usage-settings.changed" },
      { type: "usage-settings.changed" },
    ]);
  });

  it("keeps both of two changes made at once", async () => {
    await Promise.all([
      sendJson(work, "PUT", "/settings/usage/measures/cost", { ticked: true }),
      sendJson(work, "PUT", "/settings/usage/measures/sevenDayWindow", { ticked: true }),
      sendJson(work, "PUT", "/settings/usage/measures/tokens", { ticked: false }),
    ]);

    expect((await readUsageSettings()).measures).toEqual([
      "fiveHourWindow",
      "sevenDayWindow",
      "cost",
    ]);
  });

  it.each([
    ["a measure it doesn't know", "/settings/usage/measures/money", { ticked: true }],
    ["a body without ticked", "/settings/usage/measures/cost", {}],
    ["an extra field", "/settings/usage/measures/cost", { ticked: true, caps: [] }],
  ])("refuses %s", async (_case, path, body) => {
    const refused = await sendJson(work, "PUT", path, body);

    expect(refused.status).toBe(400);
    expect(work.published).toEqual([]);
  });
});

describe("PUT /api/settings/usage/caps/:engineId", () => {
  it("changes only the caps named, keeps the rest, and announces the settings", async () => {
    const changed = await sendJson(work, "PUT", "/settings/usage/caps/claude-code", {
      windows: { sevenDay: 60 },
      dailyDollars: 12.5,
    });

    expect(changed.status).toBe(200);
    expect(capsOf(usageSettingsSchema.parse(await changed.json()), "claude-code")).toEqual({
      engineId: "claude-code",
      windows: { fiveHour: 90, sevenDay: 60 },
      dailyTokens: null,
      dailyDollars: 12.5,
    });

    await sendJson(work, "PUT", "/settings/usage/caps/claude-code", {
      windows: { fiveHour: null },
      dailyDollars: null,
      dailyTokens: 5_000_000,
    });

    expect(capsOf(await readUsageSettings(), "claude-code")).toEqual({
      engineId: "claude-code",
      windows: { fiveHour: null, sevenDay: 60 },
      dailyTokens: 5_000_000,
      dailyDollars: null,
    });
    expect(work.published).toEqual([
      expect.any(UsageSettingsChanged),
      expect.any(UsageSettingsChanged),
    ]);
    expect(webEventsOf(work)).toEqual([
      { type: "usage-settings.changed" },
      { type: "usage-settings.changed" },
    ]);
  });

  it("keeps both of two changes to different engines made at once", async () => {
    await Promise.all([
      sendJson(work, "PUT", "/settings/usage/caps/lab", { dailyTokens: 2_000_000 }),
      sendJson(work, "PUT", "/settings/usage/caps/work-account", { windows: { fiveHour: 75 } }),
      sendJson(work, "PUT", "/settings/usage/caps/claude-code", { dailyDollars: 3 }),
    ]);

    const settings = await readUsageSettings();
    expect(capsOf(settings, "lab")?.dailyTokens).toBe(2_000_000);
    expect(capsOf(settings, "work-account")?.windows).toEqual({ fiveHour: 75, sevenDay: 90 });
    expect(capsOf(settings, "claude-code")?.dailyDollars).toBe(3);
  });

  it("refuses an engine it doesn't list, saying the engines changed", async () => {
    const refused = await sendJson(work, "PUT", "/settings/usage/caps/strata", { dailyTokens: 1 });

    expect(refused.status).toBe(400);
    expect(JSON.stringify(await refused.json())).toContain("the engines changed meanwhile");
    expect(work.published).toEqual([]);
  });

  it("refuses Window caps on an engine without usage windows", async () => {
    const refused = await sendJson(work, "PUT", "/settings/usage/caps/lab", {
      windows: { fiveHour: 50 },
    });

    expect(refused.status).toBe(400);
    expect(await readUsageSettings()).toEqual(
      expect.objectContaining({ measures: ["tokens", "fiveHourWindow"] }),
    );
    expect(capsOf(await readUsageSettings(), "lab")?.windows).toBeUndefined();
    expect(work.published).toEqual([]);
  });

  it.each([
    ["a Window cap over 100%", { windows: { fiveHour: 101 } }],
    ["a Daily cap of 0 tokens", { dailyTokens: 0 }],
    ["a field it doesn't know", { dailyEuros: 3 }],
    ["a window it doesn't know", { windows: { oneHour: 3 } }],
  ])("refuses %s", async (_case, body) => {
    const refused = await sendJson(work, "PUT", "/settings/usage/caps/claude-code", body);

    expect(refused.status).toBe(400);
    expect(work.published).toEqual([]);
  });
});

describe("GET /api/settings/usage/today", () => {
  it("answers each engine of the caps, in their order, with its use today as the Daily caps weigh it", async () => {
    const dayUsage = work.app.get(DayUsageForTests);
    dayUsage.usage.set(FIRST_CLAUDE_CODE_ENGINE.id, [
      {
        model: "claude-haiku-5-5",
        tokens: { input: 1000, output: 500, cacheRead: 9000, cacheCreation: 500 },
      },
      { model: "unpriced", tokens: { input: 100, output: 0, cacheRead: 0, cacheCreation: 0 } },
    ]);
    dayUsage.usage.set(LAB.id, [
      { model: "coder", tokens: { input: 40, output: 10, cacheRead: 0, cacheCreation: 0 } },
    ]);
    work.app.get(ModelPricesForTests).dollarsPerToken.set("claude-haiku-5-5", 0.00001);

    const response = await sendJson(work, "GET", "/settings/usage/today");

    expect(response.status).toBe(200);
    const today = usageTodaySchema.parse(await response.json());
    // Cache reads aren't counted, and a model with no price adds no dollars.
    expect(today.engines.map(({ engineId }) => engineId)).toEqual(
      (await readUsageSettings()).caps.map(({ engineId }) => engineId),
    );
    expect(today.engines).toEqual(
      expect.arrayContaining([
        { engineId: FIRST_CLAUDE_CODE_ENGINE.id, tokens: 2100, dollars: expect.closeTo(0.02) },
        { engineId: WORK_ACCOUNT.id, tokens: 0, dollars: 0 },
        { engineId: LAB.id, tokens: 50, dollars: 0 },
      ]),
    );
    // The Daily caps reset at the next midnight of the office's clock.
    expect(new Date(today.resetsAt)).toEqual(new Date(2026, 11, 13));
  });
});
