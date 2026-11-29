import {
  addedEngineSchema,
  engineSettingsRefusalSchema,
  engineSettingsSchema,
  type EngineFields,
  type EngineChange,
  type EngineSettingsChange,
} from "@the-office/contracts";
import { beforeEach, describe, expect, it, afterEach } from "vitest";
import { EventBus } from "../../../../platform/events/event-bus.js";
import {
  EngineReferenceMoves,
  type EngineReferences,
} from "../../application/engine-reference-moves.js";
import { EngineRemoved, WindowStartSettingsChanged } from "../../domain/engine-events.js";
import { CodexApiKey } from "../../domain/codex-api-key.js";
import type { EngineRemoval } from "../../domain/engine-removal.js";
import { DEFAULT_ENGINE_SETTINGS, FIRST_OFFICE_DEFAULT } from "../../domain/engine-settings.js";
import { ENGINES_CHANGED_MEANWHILE } from "../../domain/engine-settings-refused.js";
import { FIRST_CLAUDE_CODE_ENGINE } from "../../domain/engines.js";
import type { INestApplication } from "@nestjs/common";
import { startTestApplication } from "../../../../../test/test-application.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { EngineModelLists } from "../../application/engine-model-lists.js";
import { OfficeToolRegistry } from "../../application/office-tool-registry.js";
import { EngineOfficeActionsController } from "./engine-office-actions.controller.js";
import { EngineOfficeActions } from "../office-actions/engine-office-actions.js";
import { EngineSettingsModule } from "../../engine-settings.module.js";
import { EngineSettingsRepository } from "../../ports/engine-settings-repository.js";
import { EngineSettingsForTests } from "../../ports/engine-settings-repository.fixtures.js";
import { WindowStartRepository } from "../../ports/window-start-repository.js";
import { WindowStartsForTests } from "../../ports/window-start-repository.fixtures.js";

// What engine-settings.controller.test.ts and engine-settings.controller.full.test.ts share.

const KEY = "sk-never-sent-back";

/** The first Claude Code engine's models, on its type's fixed list as its account never listed any. */
const CLAUDE_CODE_MODEL_LIST = {
  engineId: "claude-code",
  models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  listsItsModels: true,
  listedAt: null,
};

/** The Claude models, unpriced, as the settings list them first. */
const UNPRICED_CLAUDE_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"].map(
  (model) => ({ engineId: null, model, price: null }),
);

const STRATA: EngineFields = {
  name: "Strata",
  kind: "openai-compatible-api",
  defaultModel: "qwen3.8-flash",
  baseUrl: "http://127.0.0.1:8080/v1",
  key: KEY,
  models: [{ id: "qwen3.8-flash", contextWindow: 100_000, seesImages: true }],
};

const PRICE = { input: 1, output: 2, cacheWrites: 1.25, cacheReads: 0.1 };

let app: INestApplication;

let url: string;

let repository: EngineSettingsForTests;

let windowStarts: WindowStartsForTests;

function send(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function addEngine(engine: unknown, modelPrices?: unknown): Promise<Response> {
  return send("POST", "/settings/engines", {
    engine,
    ...(modelPrices === undefined ? {} : { modelPrices }),
  });
}

function changeEngine(engineId: string, change: EngineChange | object): Promise<Response> {
  return send("PUT", `/settings/engines/${engineId}`, change);
}

function changeSettings(changes: EngineSettingsChange | object): Promise<Response> {
  return send("PUT", "/settings/engines", changes);
}

function placeStandIn(engineId: string, after: string | null): Promise<Response> {
  return send("PUT", `/settings/stand-in-engines/${engineId}`, { after });
}

/** The reasons a refused request answered with. */
async function reasonsOf(refused: Response): Promise<string[]> {
  expect(refused.status).toBe(422);
  return engineSettingsRefusalSchema.parse(await refused.json()).reasons;
}

/** Adds Strata, the API endpoint, failing the test when it isn't. */
async function addStrata(): Promise<void> {
  const added = await addEngine(STRATA);
  if (!added.ok) throw new Error(`Strata wasn't added: ${added.status}`);
}

/** References that move by `move` and tell of no move beforehand. */
function moving(move: EngineReferences["move"]): EngineReferences {
  return { movesOf: async () => [], move };
}

function remove(engineId: string, replacement?: string): Promise<Response> {
  return send(
    "POST",
    `/settings/engines/${engineId}/removal`,
    replacement === undefined ? {} : { replacement },
  );
}

async function read(): Promise<string> {
  return (await fetch(`${url}/api/settings/engines`)).text();
}

/** The hooks every test of both files runs. */
function setUpEachTest(): void {
  beforeEach(async () => {
    repository = new EngineSettingsForTests();
    windowStarts = new WindowStartsForTests();
    ({ app, url } = await startTestApplication({
      imports: [EventsModule, EngineSettingsModule],
      controllers: [EngineOfficeActionsController],
      providers: [
        OfficeToolRegistry,
        EngineOfficeActions,
        // Refresh models isn't asked of these tests.
        { provide: EngineModelLists, useValue: {} },
      ],
      overrides: [
        { provide: EngineSettingsRepository, useValue: repository },
        { provide: WindowStartRepository, useValue: windowStarts },
      ],
    }));
  });

  afterEach(async () => {
    await app.close();
  });
}

setUpEachTest();

describe("/api/settings/engines", () => {
  it("adds an engine and changes another, keeps the default efforts, the Office default and the search endpoint, and never sends a key back", async () => {
    const added = await addEngine(STRATA);
    const changed = await changeEngine("claude-code", {
      engine: {
        ...FIRST_CLAUDE_CODE_ENGINE,
        defaultModel: "claude-haiku-5-5",
        defaultEffort: "high",
      },
    });
    const searchSet = await changeSettings({
      searchEndpoint: { baseUrl: "http://127.0.0.1:8888" },
    });
    const addedText = await added.text();
    const readText = await read();

    expect([added.status, changed.status, searchSet.status]).toEqual([201, 200, 200]);
    expect(addedText).not.toContain(KEY);
    expect(addedEngineSchema.parse(JSON.parse(addedText)).engineId).toBe("strata");
    expect(readText).not.toContain(KEY);
    expect(engineSettingsSchema.parse(JSON.parse(readText))).toEqual({
      engines: [
        { ...FIRST_CLAUDE_CODE_ENGINE, defaultModel: "claude-haiku-5-5", defaultEffort: "high" },
        {
          id: "strata",
          name: "Strata",
          kind: "openai-compatible-api",
          defaultModel: "qwen3.8-flash",
          defaultEffort: null,
          baseUrl: "http://127.0.0.1:8080/v1",
          keySet: true,
          models: [{ id: "qwen3.8-flash", contextWindow: 100_000, seesImages: true }],
        },
      ],
      officeDefault: FIRST_OFFICE_DEFAULT,
      searchEndpoint: { baseUrl: "http://127.0.0.1:8888" },
      modelPrices: [
        ...UNPRICED_CLAUDE_MODELS,
        { engineId: "strata", model: "qwen3.8-flash", price: null },
      ],
      standInEngines: [],
      askBeforeSwitchAbove: 100_000,
      windowStarts: [
        {
          engineId: "claude-code",
          startAtTimes: [],
          startAfterReset: false,
          nextStartAt: null,
          last: null,
        },
      ],
      modelLists: [CLAUDE_CODE_MODEL_LIST],
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    expect((await repository.read()).engines[1]).toMatchObject({ id: "strata", key: KEY });
  });

  it("keeps what several people save at once, each saving another engine or setting", async () => {
    await addStrata();

    const saved = await Promise.all([
      addEngine({ name: "Racing", kind: "codex", defaultModel: "gpt-5.6-terra" }),
      addEngine({ name: "Copilot", kind: "copilot-cli", defaultModel: "auto" }),
      changeEngine("strata", { engine: { ...STRATA, key: undefined, name: "Strata 2" } }),
      changeEngine("claude-code", {
        engine: { ...FIRST_CLAUDE_CODE_ENGINE, defaultEffort: "low" },
      }),
      changeSettings({ askBeforeSwitchAbove: 40_000 }),
      placeStandIn("claude-code", null),
    ]);

    expect(saved.map(({ status }) => status)).toEqual([201, 201, 200, 200, 200, 200]);
    const kept = engineSettingsSchema.parse(JSON.parse(await read()));
    expect(kept.engines.map(({ id, name }) => [id, name]).toSorted()).toEqual([
      ["claude-code", "Claude Code"],
      ["copilot", "Copilot"],
      ["racing", "Racing"],
      ["strata", "Strata 2"],
    ]);
    expect(kept.engines[0]).toMatchObject({ id: "claude-code", defaultEffort: "low" });
    expect(kept).toMatchObject({ askBeforeSwitchAbove: 40_000, standInEngines: ["claude-code"] });
    expect((await repository.read()).engines[1]).toMatchObject({ id: "strata", key: KEY });
  });

  it("keeps a Codex engine, never sends its API key back, and keeps the key on a change", async () => {
    const codexKey = "sk-codex-never-sent-back";
    const codex = { name: "OpenAI account", kind: "codex", defaultModel: "gpt-5.6-terra" };

    const added = await addEngine(codex);
    await repository.setCodexApiKey("openai-account", CodexApiKey.of(codexKey));
    const readText = await read();
    const renamed = await changeEngine("openai-account", {
      engine: { ...codex, name: "Work OpenAI", apiKey: "sk-from-the-body" },
    });
    const renamedText = await renamed.text();

    expect(added.status).toBe(201);
    expect(renamed.status).toBe(200);
    expect(readText).not.toContain(codexKey);
    expect(renamedText).not.toContain(codexKey);
    expect(readText).not.toContain("apiKey");
    const sent = engineSettingsSchema.parse(JSON.parse(renamedText));
    expect(sent.engines[1]).toEqual({
      id: "openai-account",
      name: "Work OpenAI",
      kind: "codex",
      defaultModel: "gpt-5.6-terra",
      defaultEffort: null,
    });
    expect(sent.modelPrices.map(({ engineId, model }) => [engineId, model])).toEqual([
      ...UNPRICED_CLAUDE_MODELS.map(({ model }) => [null, model]),
      [null, "gpt-6-luna"],
      [null, "gpt-5.6-terra"],
      [null, "gpt-5.6-luna"],
    ]);
    const kept = (await repository.read()).engines[1];
    expect(kept?.kind === "codex" && kept.apiKey?.reveal()).toBe(codexKey);
  });

  it("prices an engine's own models with it, and changes a shared price alone, keeping the others", async () => {
    const added = await addEngine(STRATA, [{ model: "qwen3.8-flash", price: PRICE }]);
    const shared = await changeSettings({
      modelPrices: [{ engineId: null, model: "claude-opus-5-5", price: PRICE }],
    });
    const strataPrice = engineSettingsSchema
      .parse(await shared.json())
      .modelPrices.find(({ engineId }) => engineId === "strata");
    const cleared = await changeEngine("strata", {
      engine: { ...STRATA, key: undefined },
      modelPrices: [{ model: "qwen3.8-flash", price: null }],
    });
    const workClaude = {
      name: "Work Claude",
      kind: "claude-code",
      defaultModel: "claude-sonnet-5-5",
      claudeCodeP: false,
    };

    expect([added.status, shared.status, cleared.status]).toEqual([201, 200, 200]);
    expect(strataPrice?.price).toEqual(PRICE);
    const { modelPrices } = engineSettingsSchema.parse(await cleared.json());
    expect(modelPrices.filter(({ price }) => price !== null)).toEqual([
      { engineId: null, model: "claude-opus-5-5", price: PRICE },
    ]);
    expect(
      await reasonsOf(await addEngine(workClaude, [{ model: "claude-sonnet-5-5", price: PRICE }])),
    ).toEqual([
      "The Claude Code models' prices are shared by every Claude Code engine: change them with the engines' settings.",
    ]);
  });

  it("sends Sees images off for a model kept before it was asked", async () => {
    await addStrata();
    const kept = await repository.read();
    await repository.replace({
      ...kept,
      engines: kept.engines.map((engine) =>
        engine.kind === "openai-compatible-api"
          ? { ...engine, models: [{ id: "qwen3.8-flash", contextWindow: 100_000 }] }
          : engine,
      ),
    });

    const sent = JSON.parse(await read()) as { engines: unknown[] };

    expect(sent.engines[1]).toMatchObject({
      models: [{ id: "qwen3.8-flash", contextWindow: 100_000, seesImages: false }],
    });
  });

  it("sends no Stand-in Engine and asks above 100,000 tokens until the user sets them", async () => {
    const sent = engineSettingsSchema.parse(JSON.parse(await read()));

    expect(sent).toMatchObject({ standInEngines: [], askBeforeSwitchAbove: 100_000 });
  });

  it("places each Stand-in Engine after another or first, moves and removes one, and keeps them on a change of an engine", async () => {
    await addStrata();

    const placed = [
      await placeStandIn("strata", null),
      await placeStandIn("claude-code", "strata"),
      await changeSettings({ askBeforeSwitchAbove: 40_000 }),
      await changeEngine("strata", { engine: { ...STRATA, key: undefined } }),
    ];
    const listed = engineSettingsSchema.parse(JSON.parse(await read()));
    const moved = await placeStandIn("claude-code", null);
    const movedList = engineSettingsSchema.parse(await moved.json()).standInEngines;
    const removed = await send("DELETE", "/settings/stand-in-engines/strata");

    expect(placed.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(listed).toMatchObject({
      standInEngines: ["strata", "claude-code"],
      askBeforeSwitchAbove: 40_000,
    });
    expect(movedList).toEqual(["claude-code", "strata"]);
    expect(removed.status).toBe(200);
    expect(engineSettingsSchema.parse(await removed.json()).standInEngines).toEqual([
      "claude-code",
    ]);
  });

  it("refuses a Stand-in Engine not listed or placed after one that isn't a Stand-in Engine, and a size that isn't a whole number of 0 or more, in words", async () => {
    expect(await reasonsOf(await placeStandIn("gone", null))).toEqual([
      "Pick each Stand-in Engine among the engines listed.",
    ]);
    expect(await reasonsOf(await placeStandIn("claude-code", "gone"))).toEqual([
      "Place the Stand-in Engine after another Stand-in Engine, or first.",
    ]);
    for (const askBeforeSwitchAbove of [-1, 2.5, 3_000_000_000]) {
      expect(await reasonsOf(await changeSettings({ askBeforeSwitchAbove }))).toEqual([
        "Give the context size to ask above as a whole number of tokens from 0 to 10,000,000 (0 always asks).",
      ]);
    }
    expect(await repository.read()).toEqual(DEFAULT_ENGINE_SETTINGS);
  });

  it("refuses an engine or a setting that breaks a rule with every reason, keeping none", async () => {
    const refused = await addEngine({
      name: "",
      kind: "openai-compatible-api",
      defaultModel: "",
      baseUrl: "http://strata",
      models: [],
    });

    expect(await reasonsOf(refused)).toEqual([
      "Give each engine a name.",
      "Give the engine at least one model.",
      "Pick the default model of the engine among its models.",
    ]);
    expect(
      await reasonsOf(
        await changeSettings({ officeDefault: { engineType: "claude-code", engineId: "gone" } }),
      ),
    ).toEqual(["Pick the Office default among the engines listed."]);
    expect(await repository.read()).toEqual(DEFAULT_ENGINE_SETTINGS);
  });

  it("refuses a change of an engine not listed or to another kind, and a request naming every engine", async () => {
    const codex = { name: "Claude Code", kind: "codex", defaultModel: "gpt-5.6-terra" };

    expect(await reasonsOf(await changeEngine("gone", { engine: codex }))).toEqual([
      ENGINES_CHANGED_MEANWHILE,
    ]);
    expect(await reasonsOf(await changeEngine("claude-code", { engine: codex }))).toEqual([
      ENGINES_CHANGED_MEANWHILE,
    ]);
    expect((await changeSettings({ engines: [FIRST_CLAUDE_CODE_ENGINE] })).status).toBe(400);
    expect(await repository.read()).toEqual(DEFAULT_ENGINE_SETTINGS);
  });
});

describe("/api/settings/engines Window starts", () => {
  const racing = {
    name: "Racing",
    kind: "codex",
    defaultModel: "gpt-5.6-terra",
  } as const;

  /** Adds Strata and Racing, a Codex engine with usage windows. */
  async function addRacing(): Promise<void> {
    await addStrata();
    const added = await addEngine(racing);
    if (!added.ok) throw new Error(`Racing wasn't added: ${added.status}`);
  }

  it("keeps an engine's Window start with its change, its times sorted, announces the change, and keeps it on a change without it", async () => {
    await addRacing();
    const changed: string[] = [];
    app
      .get(EventBus)
      .subscribe(WindowStartSettingsChanged, ({ engineId }) => void changed.push(engineId));

    const saved = await changeEngine("racing", {
      engine: racing,
      windowStart: { startAtTimes: ["12:30", "06:00"], startAfterReset: true },
    });
    const unchanged = await changeEngine("claude-code", {
      engine: FIRST_CLAUDE_CODE_ENGINE,
      windowStart: { startAtTimes: [], startAfterReset: false },
    });
    const kept = await changeEngine("racing", { engine: { ...racing, name: "Racing 2" } });

    expect([saved.status, unchanged.status, kept.status]).toEqual([200, 200, 200]);
    expect(engineSettingsSchema.parse(await saved.json()).windowStarts).toEqual([
      {
        engineId: "claude-code",
        startAtTimes: [],
        startAfterReset: false,
        nextStartAt: null,
        last: null,
      },
      {
        engineId: "racing",
        startAtTimes: ["06:00", "12:30"],
        startAfterReset: true,
        nextStartAt: null,
        last: null,
      },
    ]);
    // Claude Code's was the defaults already, so only Racing's changed.
    expect(changed).toEqual(["racing"]);
    const listed = engineSettingsSchema.parse(JSON.parse(await read()));
    expect(listed.windowStarts[1]).toMatchObject({
      engineId: "racing",
      startAtTimes: ["06:00", "12:30"],
    });
  });

  it("sends the last start, skip or failure", async () => {
    const at = new Date("2026-11-23T07:00:00.000Z");
    await windowStarts.record("claude-code", {
      at,
      outcome: "skipped",
      trigger: "set-time",
      reason: "window-running",
    });

    const { windowStarts: sent } = engineSettingsSchema.parse(JSON.parse(await read()));

    expect(sent[0]?.last).toEqual({
      at: at.toISOString(),
      outcome: "skipped",
      trigger: "set-time",
      reason: "window-running",
      error: null,
      fiveHourResetsAt: null,
    });
  });

  it("refuses a malformed or twice-set time, and a Window start on an engine without usage windows or not saved, in words, keeping none", async () => {
    await addRacing();

    const refused = await changeEngine("racing", {
      engine: { ...racing, name: "" },
      windowStart: { startAtTimes: ["25:00", "7:00", "06:00", "06:00"], startAfterReset: false },
    });
    const onStrata = await changeEngine("strata", {
      engine: { ...STRATA, key: undefined },
      windowStart: { startAtTimes: [], startAfterReset: true },
    });
    const onGone = await changeEngine("gone", {
      engine: racing,
      windowStart: { startAtTimes: [], startAfterReset: true },
    });

    expect(await reasonsOf(refused)).toEqual([
      "Give each engine a name.",
      'Racing: "25:00" isn\'t a time of day as HH:MM, 00:00 to 23:59.',
      'Racing: "7:00" isn\'t a time of day as HH:MM, 00:00 to 23:59.',
      "Racing: 06:00 is set twice.",
    ]);
    expect(await reasonsOf(onStrata)).toEqual([
      "Strata has no usage windows, so it can't start its 5-hour window.",
    ]);
    expect(await reasonsOf(onGone)).toEqual([
      ENGINES_CHANGED_MEANWHILE,
      'There is no saved engine "gone" to start a 5-hour window on.',
    ]);
    expect(await windowStarts.all()).toEqual([]);
  });
});

describe("POST /api/settings/engines/:engineId/removal", () => {
  const strataDefault = { engineType: "openai-compatible-api", engineId: "strata" } as const;

  beforeEach(async () => {
    await addStrata();
    const saved = await changeSettings({ officeDefault: strataDefault });
    if (!saved.ok) throw new Error(`Strata wasn't made the Office default: ${saved.status}`);
  });

  it("moves what names the engine to the replacement while it is still listed, then removes it", async () => {
    const moves: { removal: EngineRemoval; listed: string[] }[] = [];
    app.get(EngineReferenceMoves).register(
      moving(async (removal) => {
        moves.push({ removal, listed: (await repository.read()).engines.map(({ id }) => id) });
      }),
    );
    const announced: EngineRemoved[] = [];
    app.get(EventBus).subscribe(EngineRemoved, (event) => void announced.push(event));

    const removed = await remove("strata", "claude-code");

    expect(removed.status).toBe(200);
    const settings = engineSettingsSchema.parse(await removed.json());
    expect(settings.engines.map(({ id }) => id)).toEqual(["claude-code"]);
    // The Office default moves to the replacement, with its engine type.
    expect(settings.officeDefault).toEqual(FIRST_OFFICE_DEFAULT);
    const removal = { engineId: "strata", replacement: FIRST_CLAUDE_CODE_ENGINE };
    expect(moves).toEqual([{ removal, listed: ["claude-code", "strata"] }]);
    expect((await repository.read()).engines).toEqual([FIRST_CLAUDE_CODE_ENGINE]);
    expect(announced.map(({ engineId, kind }) => [engineId, kind])).toEqual([
      ["strata", "openai-compatible-api"],
    ]);
  });

  it("refuses a replacement not listed, or none while another engine is, in words", async () => {
    const pickAnother = 'Pick the engine that takes over from "Strata" among the other engines.';
    for (const refused of [await remove("strata", "gone"), await remove("strata")]) {
      expect(refused.status).toBe(422);
      expect(engineSettingsRefusalSchema.parse(await refused.json()).reasons).toEqual([
        pickAnother,
      ]);
    }
  });
});
