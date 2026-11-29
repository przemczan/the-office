import {
  BadGatewayException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  type OnModuleInit,
} from "@nestjs/common";
import {
  ENGINES_OFFICE_ACTIONS,
  REFRESH_ENGINE_MODELS_ACTION,
  REMOVE_ENGINE_ACTION,
  type OfficeAction,
} from "@the-office/contracts";
import { EngineModelLists } from "../../application/engine-model-lists.js";
import { EngineSettingsService } from "../../application/engine-settings-service.js";
import { OfficeToolRegistry } from "../../application/office-tool-registry.js";
import { EngineRefused } from "../../domain/engine-refused.js";
import type { EngineSettings } from "../../domain/engine-settings.js";
import { ENGINE_TYPE_NAMES, type Engine } from "../../domain/engines.js";
import type { OfficeToolResult } from "../../ports/office-tool.js";
import { officeActionDraft } from "../office-tools/office-action-draft.js";
import { officeActionTool } from "../office-tools/office-action-tool.js";
import { engineSettingsResponseOf } from "../http/engine-settings-responses.js";
import { answered, handler, type AnyEngineActionHandler } from "./engine-action-handler.js";
import { engineSettingsHandlers } from "./engine-settings-handlers.js";

/**
 * Engine's Office actions (the Office action convention): the one handler of each action Engine
 * declares, which its route (`EngineOfficeActionsController`) and its Office tool, registered here,
 * both call. Throws at start for a declared action with no handler.
 *
 * Each save names one engine or one setting and lands on the settings as stored, so the user's
 * request and a person's call alike leave every other engine as it is (`engineSettingsHandlers`).
 */
@Injectable()
export class EngineOfficeActions implements OnModuleInit {
  private readonly handlers: ReadonlyMap<string, AnyEngineActionHandler>;

  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly settings: EngineSettingsService,
    private readonly modelLists: EngineModelLists,
  ) {
    this.handlers = new Map(
      [...engineSettingsHandlers(settings), this.removeEngine(), this.refreshEngineModels()].map(
        (each) => [each.action.name, each],
      ),
    );
    const unhandled = ENGINES_OFFICE_ACTIONS.filter(({ name }) => !this.handlers.has(name));
    if (unhandled.length > 0) {
      throw new Error(`No handler carries out ${unhandled.map(({ name }) => name).join(", ")}.`);
    }
  }

  onModuleInit(): void {
    for (const each of this.handlers.values()) {
      const run = (input: Record<string, unknown>): Promise<OfficeToolResult> =>
        answered(async () => each.words(await each.handle(input, "person"), input));
      const tool = officeActionTool(each.action, (input) => run(input), {
        draft: (input) => each.draft(input),
        applyFor: (input) => run(input),
      });
      this.registry.register(
        tool.authority && each.check
          ? {
              ...tool,
              authority: {
                ...tool.authority,
                check: (input) => Promise.resolve(each.check?.(each.action.input.parse(input))),
              },
            }
          : tool,
      );
    }
  }

  /** The route's answer to the action, carried out for the signed-in user. */
  async answer(action: OfficeAction, input: unknown): Promise<unknown> {
    const each = this.handlers.get(action.name);
    if (!each) throw new Error(`Engine carries out no Office action ${action.name}.`);
    return each.response(await each.handle(input as never, "user"));
  }

  private removeEngine(): AnyEngineActionHandler {
    return handler({
      action: REMOVE_ENGINE_ACTION,
      handle: ({ engineId, replacement }): Promise<EngineSettings> =>
        this.settings.remove(engineId, replacement ?? null),
      response: (left: EngineSettings) => engineSettingsResponseOf(this.settings, left),
      words: (left: EngineSettings, { engineId, replacement }) =>
        `Removed the engine ${engineId}${replacement ? `, its references moved to ${replacement}` : ""}. Engines left: ${left.engines.map(({ name }) => name).join(", ") || "none"}.`,
      draft: async (input) => {
        const stored = await this.settings.current();
        const engine = stored.engines.find(({ id }) => id === input.engineId);
        return officeActionDraft(REMOVE_ENGINE_ACTION, input, {
          title: engine?.name ?? input.engineId,
          decidedBy: { engines: stored.engines.map(({ id }) => id) },
          values: {},
        });
      },
    });
  }

  private refreshEngineModels(): AnyEngineActionHandler {
    return handler({
      action: REFRESH_ENGINE_MODELS_ACTION,
      handle: async ({ engineId }): Promise<Engine | undefined> => {
        const refreshed = await this.modelLists.refresh(engineId).catch((error: unknown) => {
          if (error instanceof EngineRefused) throw new UnprocessableEntityException(error.message);
          throw error;
        });
        switch (refreshed.outcome) {
          case "listed":
          case "none-listed":
            return (await this.settings.current()).engines.find(({ id }) => id === engineId);
          case "not-listed":
            throw new NotFoundException("Settings › Engines lists no engine by that id.");
          case "lists-none":
            throw new UnprocessableEntityException(
              `The models of ${refreshed.engine.name} (${ENGINE_TYPE_NAMES[refreshed.engine.kind]}) aren't asked of its account.`,
            );
          case "failed":
            throw new BadGatewayException(
              `${refreshed.engine.name} didn't list its models: ${refreshed.error}`,
            );
        }
      },
      response: () => Promise.resolve(undefined),
      words: (engine: Engine | undefined) =>
        `${engine?.name ?? "The engine"} listed its models; they are refreshed.`,
      draft: async (input) => {
        const stored = await this.settings.current();
        const engine = stored.engines.find(({ id }) => id === input.engineId);
        return officeActionDraft(REFRESH_ENGINE_MODELS_ACTION, input, {
          title: engine?.name ?? input.engineId,
          decidedBy: { listed: engine !== undefined },
          values: {},
        });
      },
    });
  }
}
