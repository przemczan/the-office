import { ConflictException } from "@nestjs/common";
import {
  ADD_ENGINE_ACTION,
  CHANGE_ENGINE_ACTION,
  CHANGE_ENGINE_SETTINGS_ACTION,
  PLACE_STAND_IN_ENGINE_ACTION,
  REMOVE_STAND_IN_ENGINE_ACTION,
  type EngineFields,
} from "@the-office/contracts";
import type { EngineSettingsService } from "../../application/engine-settings-service.js";
import { offeredModelPrices, type EngineSettings } from "../../domain/engine-settings.js";
import { ENGINE_TYPE_NAMES, type Engine, type EngineId } from "../../domain/engines.js";
import { engineResponse, engineSettingsResponseOf } from "../http/engine-settings-responses.js";
import { officeActionDraft } from "../office-tools/office-action-draft.js";
import { handler, type AnyEngineActionHandler } from "./engine-action-handler.js";

const KEYS_ARE_THE_USERS =
  "API keys are the user's alone: leave `key` out and the key saved stays as it is. A sign-in, a code or a token is the user's too, given in Settings › Engines.";
const KEYS_STAY_AT_THEIR_ADDRESS =
  "A saved API key goes only to the base URL it was saved with: changing an API engine's base URL is the user's, while its key is saved.";

/**
 * The handlers of the actions that save Settings › Engines, each one engine or one setting, so two
 * people saving different ones keep both. A person never reads or changes a key: a call that gives
 * an API key is refused, the saved key stays (left out, it is kept) and is never moved to another
 * base URL.
 */
export function engineSettingsHandlers(
  settings: EngineSettingsService,
): readonly AnyEngineActionHandler[] {
  const response = (saved: EngineSettings) => engineSettingsResponseOf(settings, saved);
  return [
    handler({
      action: ADD_ENGINE_ACTION,
      check: ({ engine }) => (givesKey(engine) ? KEYS_ARE_THE_USERS : undefined),
      handle: (input, by) => {
        if (by === "person" && givesKey(input.engine)) {
          throw new ConflictException(KEYS_ARE_THE_USERS);
        }
        return settings.add(input.engine, input.modelPrices ?? []);
      },
      response: async ({ engineId, settings: saved }) => ({
        engineId,
        settings: await response(saved),
      }),
      words: ({ engineId, settings: saved }) =>
        `Added the engine ${engineCalled(saved, engineId)}, its id ${engineId}.`,
      draft: async (input) => {
        const stored = await settings.current();
        return officeActionDraft(
          ADD_ENGINE_ACTION,
          { ...input, engine: withoutKey(input.engine) },
          {
            title: input.engine.name,
            decidedBy: { engines: stored.engines.map(({ id }) => id) },
            values: {},
          },
        );
      },
    }),
    handler({
      action: CHANGE_ENGINE_ACTION,
      check: ({ engine }) => (givesKey(engine) ? KEYS_ARE_THE_USERS : undefined),
      handle: async ({ engineId, engine, modelPrices, windowStart }, by) => {
        if (by === "person") {
          if (givesKey(engine)) throw new ConflictException(KEYS_ARE_THE_USERS);
          const stored = await settings.current();
          if (
            redirectsKey(
              engine,
              stored.engines.find(({ id }) => id === engineId),
            )
          ) {
            throw new ConflictException(KEYS_STAY_AT_THEIR_ADDRESS);
          }
        }
        return settings.changeEngine(engineId, engine, modelPrices ?? [], windowStart);
      },
      response,
      words: (saved, { engineId }) => `Saved the engine ${engineCalled(saved, engineId)}.`,
      draft: async (input) => {
        const stored = await settings.current();
        const engine = stored.engines.find(({ id }) => id === input.engineId);
        const { windowStarts } = await settings.windowStartsOf(stored);
        const windowStart = windowStarts.find(({ engineId }) => engineId === input.engineId);
        return officeActionDraft(
          CHANGE_ENGINE_ACTION,
          { ...input, engine: withoutKey(input.engine) },
          {
            title: engine?.name ?? input.engineId,
            decidedBy: { listed: engine !== undefined },
            values: {
              engine: engine && engineResponse(engine),
              modelPrices: offeredModelPrices(stored)
                .filter(({ engineId }) => engineId === input.engineId)
                .map(({ model, price }) => ({ model, price })),
              windowStart: windowStart && {
                startAtTimes: windowStart.startAtTimes,
                startAfterReset: windowStart.startAfterReset,
              },
            },
          },
        );
      },
    }),
    handler({
      action: CHANGE_ENGINE_SETTINGS_ACTION,
      handle: (input) => settings.changeSettings(input),
      response,
      words: () => "The engines' settings are saved.",
      draft: async (input) => {
        const stored = await settings.current();
        return officeActionDraft(CHANGE_ENGINE_SETTINGS_ACTION, input, {
          title: "Engines",
          decidedBy: {},
          values: {
            officeDefault: stored.officeDefault,
            searchEndpoint: stored.searchEndpoint,
            modelPrices: offeredModelPrices(stored),
            askBeforeSwitchAbove: stored.askBeforeSwitchAbove,
          },
        });
      },
    }),
    handler({
      action: PLACE_STAND_IN_ENGINE_ACTION,
      handle: ({ engineId, after }) => settings.placeStandIn(engineId, after),
      response,
      words: (saved) => `The Stand-in Engines are now: ${standInsCalled(saved)}.`,
      draft: async (input) => {
        const stored = await settings.current();
        const at = stored.standInEngines.indexOf(input.engineId);
        return officeActionDraft(PLACE_STAND_IN_ENGINE_ACTION, input, {
          title: engineCalled(stored, input.engineId),
          decidedBy: { standInEngines: stored.standInEngines },
          values: { after: at < 0 ? undefined : (stored.standInEngines[at - 1] ?? null) },
        });
      },
    }),
    handler({
      action: REMOVE_STAND_IN_ENGINE_ACTION,
      handle: ({ engineId }) => settings.removeStandIn(engineId),
      response,
      words: (saved) => `The Stand-in Engines are now: ${standInsCalled(saved)}.`,
      draft: async (input) => {
        const stored = await settings.current();
        return officeActionDraft(REMOVE_STAND_IN_ENGINE_ACTION, input, {
          title: engineCalled(stored, input.engineId),
          decidedBy: { standInEngines: stored.standInEngines },
          values: {},
        });
      },
    }),
  ];
}

function engineCalled({ engines }: EngineSettings, engineId: EngineId): string {
  const engine = engines.find(({ id }) => id === engineId);
  return engine ? `${engine.name} (${ENGINE_TYPE_NAMES[engine.kind]})` : engineId;
}

function standInsCalled(saved: EngineSettings): string {
  return saved.standInEngines.map((engineId) => engineCalled(saved, engineId)).join(", ") || "none";
}

function givesKey(engine: EngineFields): boolean {
  return "key" in engine && engine.key !== undefined;
}

function withoutKey(engine: EngineFields): EngineFields {
  if (!("key" in engine)) return engine;
  const { key: _key, ...rest } = engine;
  return rest;
}

const withoutTrailingSlashes = (address: string): string => address.trim().replace(/\/+$/, "");

/**
 * Whether an edit keeps an API engine's saved key but points it at another base URL, which would
 * let a person read the key by having it sent to an address they control.
 */
function redirectsKey(edit: EngineFields, kept: Engine | undefined): boolean {
  if (edit.kind !== "openai-compatible-api") return false;
  if (kept?.kind !== "openai-compatible-api" || kept.key === "") return false;
  return withoutTrailingSlashes(edit.baseUrl) !== withoutTrailingSlashes(kept.baseUrl);
}
