import { Controller } from "@nestjs/common";
import { ANDROID_EMULATOR_SETTINGS_OFFICE_ACTIONS, type OfficeAction } from "@the-office/contracts";
import { officeActionRoutes } from "../../../../platform/http/office-action-routes.js";
import { AndroidEmulatorSettingsOfficeActions } from "../office-actions/android-emulator-settings-office-actions.js";

/**
 * The routes of Devices' Office actions on Office settings, each derived from its declaration
 * (ANDROID_EMULATOR_SETTINGS_OFFICE_ACTIONS), whose input refuses a value out of its bounds: the
 * signed-in user's request goes to the one handler the action's Office tool calls too.
 */
@Controller()
export class AndroidEmulatorSettingsOfficeActionsController extends officeActionRoutes(
  ANDROID_EMULATOR_SETTINGS_OFFICE_ACTIONS,
) {
  constructor(private readonly actions: AndroidEmulatorSettingsOfficeActions) {
    super();
  }

  answer(action: OfficeAction, input: unknown): Promise<unknown> {
    return this.actions.answer(action, input);
  }
}
