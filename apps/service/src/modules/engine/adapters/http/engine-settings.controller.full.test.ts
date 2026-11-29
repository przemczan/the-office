import {
  addedEngineSchema,
  engineRemovalPreviewSchema,
  engineSettingsRefusalSchema,
  engineSettingsSchema,
  type EngineFields,
} from "@the-office/contracts";
import { beforeEach, describe, expect, it, afterEach } from "vitest";
import { EventBus } from "../../../../platform/events/event-bus.js";
import {
  EngineReferenceMoves,
  type EngineReferences,
} from "../../application/engine-reference-moves.js";
import { EngineSettingsService } from "../../application/engine-settings-service.js";
import {
  EngineSettingsChecks,
  type EngineSettingsSave,
} from "../../application/engine-settings-checks.js";
import { EngineSettingsRefused } from "../../domain/engine-settings-refused.js";
import { EngineAdded, EngineRemoved } from "../../domain/engine-events.js";
import type { EngineRemoval } from "../../domain/engine-removal.js";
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
  models: [{ id: "qwen3.8-flash", contextWindow: 100_000, seesImages: false }],
};

/** The Office default on Strata, as Settings › Engines sets it. */
const STRATA_DEFAULT = { engineType: "openai-compatible-api", engineId: "strata" } as const;

/** The engine and model each Office default gives, as the checks and the moves read it. */
const STRATA_ON_ITS_MODEL = { engineId: "strata", model: "qwen3.8-flash" };
const CLAUDE_CODE_ON_ITS_MODEL = { engineId: "claude-code", model: "claude-sonnet-5-5" };

let app: INestApplication;

let url: string;

let repository: EngineSettingsForTests;

function send(method: string, path: string, body: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function addEngine(engine: unknown, modelPrices?: unknown): Promise<Response> {
  return send("POST", "/settings/engines", {
    engine,
    ...(modelPrices === undefined ? {} : { modelPrices }),
  });
}

function changeEngine(engineId: string, engine: unknown): Promise<Response> {
  return send("PUT", `/settings/engines/${engineId}`, { engine });
}

function changeSettings(changes: unknown): Promise<Response> {
  return send("PUT", "/settings/engines", changes);
}

/** Adds Strata and makes it the Office default, failing the test when either is refused. */
async function addStrataAsTheOfficeDefault(): Promise<void> {
  for (const saved of [
    await addEngine(STRATA),
    await changeSettings({ officeDefault: STRATA_DEFAULT }),
  ]) {
    if (!saved.ok) throw new Error(`Strata wasn't saved: ${saved.status}`);
  }
}

/** References that move by `move` and tell of no move beforehand. */
function moving(move: EngineReferences["move"]): EngineReferences {
  return { movesOf: async () => [], move };
}

function remove(engineId: string, replacement?: string): Promise<Response> {
  return fetch(`${url}/api/settings/engines/${engineId}/removal`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(replacement === undefined ? {} : { replacement }),
  });
}

async function read(): Promise<string> {
  return (await fetch(`${url}/api/settings/engines`)).text();
}

/** The hooks every test of both files runs. */
function setUpEachTest(): void {
  beforeEach(async () => {
    repository = new EngineSettingsForTests();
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
        { provide: WindowStartRepository, useValue: new WindowStartsForTests() },
      ],
    }));
  });

  afterEach(async () => {
    await app.close();
  });
}

setUpEachTest();

const SONNET_PRICE = { input: 3, output: 15, cacheWrites: 3.75, cacheReads: 0.3 };

function previewOf(engineId: string, replacement?: string): Promise<Response> {
  const query = replacement === undefined ? "" : `?replacement=${replacement}`;
  return fetch(`${url}/api/settings/engines/${engineId}/removal${query}`);
}

async function reasonsOf(refused: Response): Promise<string[]> {
  return engineSettingsRefusalSchema.parse(await refused.json()).reasons;
}

describe("/api/settings/engines", () => {
  it("lists the first Claude Code engine as the Office default, with no search endpoint and no Model price until the user sets them", async () => {
    expect(engineSettingsSchema.parse(JSON.parse(await read()))).toEqual({
      engines: [FIRST_CLAUDE_CODE_ENGINE],
      officeDefault: { engineType: "claude-code", engineId: "claude-code" },
      searchEndpoint: null,
      modelPrices: UNPRICED_CLAUDE_MODELS,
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
  });

  it("keeps each offered model's Model price, a Claude model's for every Claude Code engine", async () => {
    await addEngine(STRATA);
    const saved = await changeSettings({
      modelPrices: [
        { engineId: null, model: "claude-sonnet-5-5", price: SONNET_PRICE },
        { engineId: null, model: "claude-gone-1", price: SONNET_PRICE },
        { engineId: "strata", model: "qwen3.8-flash", price: SONNET_PRICE },
      ],
    });

    expect(saved.status).toBe(200);
    expect(engineSettingsSchema.parse(JSON.parse(await read())).modelPrices).toEqual([
      { engineId: null, model: "claude-opus-5-5", price: null },
      { engineId: null, model: "claude-sonnet-5-5", price: SONNET_PRICE },
      { engineId: null, model: "claude-haiku-5-5", price: null },
      { engineId: "strata", model: "qwen3.8-flash", price: SONNET_PRICE },
    ]);
    expect((await repository.read()).modelPrices).toEqual([
      { engineId: null, model: "claude-sonnet-5-5", price: SONNET_PRICE },
      { engineId: "strata", model: "qwen3.8-flash", price: SONNET_PRICE },
    ]);
  });

  it("keeps the key of an engine changed without one, and its id on a rename", async () => {
    await addEngine(STRATA);

    await changeEngine("claude-code", { ...FIRST_CLAUDE_CODE_ENGINE, name: "Work account" });
    await changeEngine("strata", { ...STRATA, key: undefined, name: "Strata box" });

    expect((await repository.read()).engines).toEqual([
      expect.objectContaining({ id: "claude-code", name: "Work account" }),
      expect.objectContaining({ id: "strata", name: "Strata box", key: KEY }),
    ]);
  });

  it("announces each engine added and removed, by its id and kind alone", async () => {
    const announced: (EngineAdded | EngineRemoved)[] = [];
    const events = app.get(EventBus);
    events.subscribe(EngineAdded, (event) => void announced.push(event));
    events.subscribe(EngineRemoved, (event) => void announced.push(event));
    const secondAccount = { name: "Second account", kind: "claude-code", claudeCodeP: false };

    await addEngine(STRATA);
    await addEngine({ ...secondAccount, defaultModel: "claude-haiku-5-5" });
    await remove("strata", "claude-code");
    await remove("second-account", "claude-code");

    expect(announced.map((event) => [event.constructor.name, event.engineId, event.kind])).toEqual([
      ["EngineAdded", "strata", "openai-compatible-api"],
      ["EngineAdded", "second-account", "claude-code"],
      ["EngineRemoved", "strata", "openai-compatible-api"],
      ["EngineRemoved", "second-account", "claude-code"],
    ]);
  });

  it("refuses settings a registered check refuses, keeping and announcing none", async () => {
    const refusal =
      "Strata can't use Office tools, which the Agent Stages of the Developer need outside any Project.";
    const saves: EngineSettingsSave[] = [];
    app.get(EngineSettingsChecks).register(async (save) => {
      saves.push(save);
      return save.after.officeDefault?.engineId === "strata" ? [refusal] : [];
    });
    const announced: EngineAdded[] = [];
    app.get(EventBus).subscribe(EngineAdded, (event) => void announced.push(event));

    app
      .get(EngineSettingsChecks)
      .register(async ({ after }) =>
        after.engines.some(({ id }) => id === "refused") ? [refusal] : [],
      );
    await addEngine(STRATA);
    const kept = await repository.read();
    saves.length = 0;
    announced.length = 0;

    const refused = await changeSettings({ officeDefault: STRATA_DEFAULT });
    const refusedEngine = await addEngine({ ...STRATA, name: "Refused" });

    expect(refused.status).toBe(422);
    expect(engineSettingsRefusalSchema.parse(await refused.json()).reasons).toEqual([refusal]);
    expect(refusedEngine.status).toBe(422);
    expect(saves[0]?.before).toEqual({
      engines: kept.engines,
      officeDefault: CLAUDE_CODE_ON_ITS_MODEL,
      standInEngines: [],
    });
    expect(saves[0]?.after).toMatchObject({
      engines: [FIRST_CLAUDE_CODE_ENGINE, { id: "strata", name: "Strata" }],
      officeDefault: STRATA_ON_ITS_MODEL,
    });
    expect(await repository.read()).toEqual(kept);
    expect(announced).toEqual([]);
  });

  it("keeps the stored default effort on a change that leaves it out", async () => {
    await changeEngine("claude-code", { ...FIRST_CLAUDE_CODE_ENGINE, defaultEffort: "max" });
    const { defaultEffort: _leftOut, ...withoutEffort } = { ...FIRST_CLAUDE_CODE_ENGINE };

    const saved = await changeEngine("claude-code", { ...withoutEffort, name: "Work account" });

    expect(saved.status).toBe(200);
    expect(engineSettingsSchema.parse(await saved.json()).engines[0]).toMatchObject({
      name: "Work account",
      defaultEffort: "max",
    });
  });

  it("refuses an Office default whose type isn't its account's, and an effort its type doesn't take, in words", async () => {
    const refusedEngine = await addEngine({ ...STRATA, defaultEffort: "low" });
    const refusedDefault = await changeSettings({
      officeDefault: { engineType: "codex", engineId: "claude-code" },
    });

    expect([refusedEngine.status, refusedDefault.status]).toEqual([422, 422]);
    expect(await reasonsOf(refusedEngine)).toEqual([
      'Pick the default effort of "Strata" among the efforts API endpoint takes.',
    ]);
    expect(await reasonsOf(refusedDefault)).toEqual([
      "Pick the Office default's account among the Codex engines.",
    ]);
  });

  it("refuses a model without its context window in words, as Settings › Engines shows them", async () => {
    const refused = await addEngine({
      name: "Strata",
      kind: "openai-compatible-api",
      defaultModel: "qwen3",
      baseUrl: "http://strata",
      models: [{ id: "qwen3", contextWindow: 0 }],
    });

    expect(refused.status).toBe(422);
    expect(engineSettingsRefusalSchema.parse(await refused.json()).reasons).toEqual([
      'Give each model of "Strata" its context window, in tokens.',
    ]);
  });

  it("refuses a body outside the contract", async () => {
    const refused = await addEngine({ name: "Strata" });

    expect(refused.status).toBe(400);
  });
});

describe("POST /api/settings/engines/:engineId/removal", () => {
  const strataDefault = STRATA_DEFAULT;

  beforeEach(async () => {
    await addStrataAsTheOfficeDefault();
  });

  it("removes the first Claude Code engine too", async () => {
    const removed = await remove("claude-code", "strata");

    expect(removed.status).toBe(200);
    expect((await repository.read()).engines.map(({ id }) => id)).toEqual(["strata"]);
  });

  it("weighs the removal in the registered checks, moving and removing nothing when one refuses", async () => {
    const refusal =
      "Claude Code can't use Office tools, which the Agent Stages of the Developer need outside any Project.";
    const saves: EngineSettingsSave[] = [];
    app.get(EngineSettingsChecks).register(async (save) => {
      saves.push(save);
      return save.removal ? [refusal] : [];
    });
    const moves: EngineRemoval[] = [];
    app.get(EngineReferenceMoves).register(moving(async (removal) => void moves.push(removal)));

    const refused = await remove("strata", "claude-code");

    expect(refused.status).toBe(422);
    expect(engineSettingsRefusalSchema.parse(await refused.json()).reasons).toEqual([refusal]);
    expect(saves).toEqual([
      {
        before: expect.objectContaining({ officeDefault: STRATA_ON_ITS_MODEL }),
        after: expect.objectContaining({ officeDefault: CLAUDE_CODE_ON_ITS_MODEL }),
        removal: { engineId: "strata", replacement: FIRST_CLAUDE_CODE_ENGINE },
      },
    ]);
    expect(moves).toEqual([]);
    expect((await repository.read()).engines.map(({ id }) => id)).toEqual([
      "claude-code",
      "strata",
    ]);
  });

  it("keeps the engine listed when a move fails, so removing it again moves the rest", async () => {
    let failing = true;
    app.get(EngineReferenceMoves).register(
      moving(async () => {
        if (failing) throw new Error("The database went away.");
      }),
    );

    expect((await remove("strata", "claude-code")).status).toBe(500);
    expect((await repository.read()).engines.map(({ id }) => id)).toEqual([
      "claude-code",
      "strata",
    ]);

    failing = false;
    expect((await remove("strata", "claude-code")).status).toBe(200);
  });

  it("keeps a save of the engines waiting until the removal is done, so it can't list the engine again", async () => {
    let moveStartedNow!: () => void;
    const moveStarted = new Promise<void>((resolve) => (moveStartedNow = resolve));
    let releaseMove!: () => void;
    const moveHeld = new Promise<void>((resolve) => (releaseMove = resolve));
    app.get(EngineReferenceMoves).register(
      moving(async () => {
        moveStartedNow();
        await moveHeld;
      }),
    );
    const settings = app.get(EngineSettingsService);

    const removing = settings.remove("strata", "claude-code");
    await moveStarted;
    // A change of the engine as Settings › Engines read it before the removal.
    const saving = settings.changeEngine("strata", { ...STRATA, key: undefined }, [], undefined);
    releaseMove();

    await removing;
    await expect(saving).rejects.toThrow(EngineSettingsRefused);
    expect((await repository.read()).engines.map(({ id }) => id)).toEqual(["claude-code"]);
  });

  it("removes the only engine with no replacement, moving every reference to none", async () => {
    const moves: EngineRemoval[] = [];
    app.get(EngineReferenceMoves).register(moving(async (removal) => void moves.push(removal)));
    expect((await remove("strata", "claude-code")).status).toBe(200);
    moves.length = 0;

    const removed = await remove("claude-code");

    expect(removed.status).toBe(200);
    expect(engineSettingsSchema.parse(await removed.json())).toEqual(
      expect.objectContaining({ engines: [], officeDefault: null }),
    );
    const removal = { engineId: "claude-code", replacement: null };
    expect(moves).toEqual([removal]);
  });

  it("gives the first engine added after none the Office default", async () => {
    await remove("strata", "claude-code");
    await remove("claude-code");

    const added = await addEngine(STRATA);

    expect(added.status).toBe(201);
    expect(addedEngineSchema.parse(await added.json()).settings.officeDefault).toEqual(
      strataDefault,
    );
  });
});

describe("GET /api/settings/engines/:engineId/removal", () => {
  const strataDefault = STRATA_DEFAULT;
  const shopDefaultOnStrata = {
    project: { id: "shop", name: "Shop" },
    work: null,
    from: "strata",
    to: "claude-code",
  };

  beforeEach(async () => {
    await addStrataAsTheOfficeDefault();
  });

  it("lists the Office default and every registered move, the check's refusals too, moving nothing", async () => {
    const removals: EngineRemoval[] = [];
    app.get(EngineReferenceMoves).register({
      movesOf: async (removal) => (removals.push(removal), [shopDefaultOnStrata]),
      move: async () => {
        throw new Error("A preview moves nothing.");
      },
    });
    const refusal =
      "Claude Code can't use Office tools, which the Agent Stages of the Developer need outside any Project.";
    app.get(EngineSettingsChecks).register(async ({ removal }) => (removal ? [refusal] : []));

    const preview = await previewOf("strata", "claude-code");

    expect(preview.status).toBe(200);
    expect(engineRemovalPreviewSchema.parse(await preview.json())).toEqual({
      moves: [
        {
          project: null,
          work: null,
          from: "strata",
          to: "claude-code",
        },
        shopDefaultOnStrata,
      ],
      problems: [refusal],
    });
    expect(removals).toEqual([{ engineId: "strata", replacement: FIRST_CLAUDE_CODE_ENGINE }]);
    expect((await repository.read()).officeDefault).toEqual(strataDefault);
  });

  it("lists the Office's Stand-in Engine list's move, which the removal makes", async () => {
    const saved = await send("PUT", "/settings/stand-in-engines/strata", { after: null });
    expect(saved.status).toBe(200);

    const preview = await previewOf("strata", "claude-code");

    expect(engineRemovalPreviewSchema.parse(await preview.json()).moves).toEqual([
      {
        project: null,
        work: null,
        from: "strata",
        to: "claude-code",
      },
      {
        project: null,
        work: null,
        standInList: true,
        from: "strata",
        to: "claude-code",
      },
    ]);
    expect((await remove("strata", "claude-code")).status).toBe(200);
    expect((await repository.read()).standInEngines).toEqual(["claude-code"]);
  });

  it("lists no move of the Office default when it names another engine", async () => {
    expect((await remove("strata", "claude-code")).status).toBe(200);
    expect((await addEngine(STRATA)).status).toBe(201);

    const preview = await previewOf("strata", "claude-code");

    expect(engineRemovalPreviewSchema.parse(await preview.json())).toEqual({
      moves: [],
      problems: [],
    });
  });

  it("moves everything to none for the only engine", async () => {
    expect((await remove("claude-code", "strata")).status).toBe(200);

    const preview = await previewOf("strata");

    expect(engineRemovalPreviewSchema.parse(await preview.json()).moves).toEqual([
      { project: null, work: null, from: "strata", to: null },
    ]);
  });

  it("refuses as the removal does an engine not listed, a replacement not listed, or none", async () => {
    const pickAnother = 'Pick the engine that takes over from "Strata" among the other engines.';

    expect(await reasonsOf(await previewOf("gone", "claude-code"))).toEqual([
      "The engines changed meanwhile; reload the page.",
    ]);
    expect(await reasonsOf(await previewOf("strata", "gone"))).toEqual([pickAnother]);
    expect(await reasonsOf(await previewOf("strata"))).toEqual([pickAnother]);
  });
});
