import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  ANDROID_EMULATOR_SETTINGS_OFFICE_ACTIONS,
  SET_ANDROID_EMULATOR_SETTINGS_ACTION,
  type AndroidEmulatorSettings,
  type OfficeAction,
} from "@the-office/contracts";
import type { z } from "zod";
import {
  officeActionDraft,
  officeActionTool,
  OfficeToolRegistry,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { AndroidEmulatorLimits } from "../../application/android-emulator-limits.js";
import { AndroidEmulatorSettingsRefused } from "../../domain/android-emulator-settings.js";

/**
 * One of Devices' settings Office actions as Devices carries it out: `handle` for the user's
 * request, an Agent's call and a Proposal applied alike, its result answered to the web by
 * `response` and worded to the Agent by `words`.
 */
interface AndroidEmulatorSettingsHandler<Action extends OfficeAction, Result> {
  readonly action: Action;
  handle(input: z.output<Action["input"]>): Promise<Result>;
  response(result: Result): z.input<Action["answer"]>;
  words(result: Result): string;
}

type AnyAndroidEmulatorSettingsHandler = AndroidEmulatorSettingsHandler<OfficeAction, unknown>;

function handler<Action extends OfficeAction, Result>(
  each: AndroidEmulatorSettingsHandler<Action, Result>,
): AnyAndroidEmulatorSettingsHandler {
  return each as unknown as AnyAndroidEmulatorSettingsHandler;
}

/**
 * Devices' Office actions on Office settings (the Office action convention): the one handler of
 * each action declared in ANDROID_EMULATOR_SETTINGS_OFFICE_ACTIONS, which its route
 * (`AndroidEmulatorSettingsOfficeActionsController`) and its Office tool, registered here, both call. Throws
 * at start for a declared action with no handler. The draft shows both limits beside those in
 * force, which also fingerprint the change.
 */
@Injectable()
export class AndroidEmulatorSettingsOfficeActions implements OnModuleInit {
  private readonly handlers: ReadonlyMap<string, AnyAndroidEmulatorSettingsHandler>;

  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly limits: AndroidEmulatorLimits,
  ) {
    this.handlers = new Map([this.setSettings()].map((each) => [each.action.name, each]));
    const unhandled = ANDROID_EMULATOR_SETTINGS_OFFICE_ACTIONS.filter(
      ({ name }) => !this.handlers.has(name),
    );
    if (unhandled.length > 0) {
      throw new Error(`No handler carries out ${unhandled.map(({ name }) => name).join(", ")}.`);
    }
  }

  onModuleInit(): void {
    for (const each of this.handlers.values()) {
      const run = (input: never): Promise<OfficeToolResult> =>
        answered(async () => each.words(await each.handle(input)));
      this.registry.register(
        officeActionTool(each.action, run, {
          draft: async (input) => {
            const now = await this.limits.read();
            return officeActionDraft(each.action, input, {
              title: "Android emulators",
              decidedBy: { ...now },
              values: { ...now },
            });
          },
          applyFor: run,
        }),
      );
    }
  }

  /** The route's answer to the action, carried out for the signed-in user. */
  async answer(action: OfficeAction, input: unknown): Promise<unknown> {
    const each = this.handlers.get(action.name);
    if (!each) throw new Error(`Devices carries out no Office action ${action.name}.`);
    return each.response(await each.handle(input as never));
  }

  private setSettings(): AnyAndroidEmulatorSettingsHandler {
    return handler({
      action: SET_ANDROID_EMULATOR_SETTINGS_ACTION,
      handle: (settings: AndroidEmulatorSettings) => this.limits.change(settings),
      response: (settings: AndroidEmulatorSettings) => settings,
      words: ({ emulatorsAtOnce, idleMinutes }: AndroidEmulatorSettings) =>
        `Android emulators run ${emulatorsAtOnce} at once from now on, and one unused for ${idleMinutes} minutes is shut down.`,
    });
  }
}

/** A refusal answers the Agent in words it can act on; anything else fails the call. */
async function answered(read: () => Promise<string>): Promise<OfficeToolResult> {
  try {
    return { text: await read(), isError: false };
  } catch (error) {
    if (error instanceof AndroidEmulatorSettingsRefused)
      return { text: error.message, isError: true };
    throw error;
  }
}
