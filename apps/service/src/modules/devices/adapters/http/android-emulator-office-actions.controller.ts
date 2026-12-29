import { Controller, UseFilters } from "@nestjs/common";
import { ANDROID_EMULATOR_OFFICE_ACTIONS, type OfficeAction } from "@the-office/contracts";
import { officeActionRoutes } from "../../../../platform/http/office-action-routes.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { AndroidEmulatorOfficeActions } from "../office-actions/android-emulator-office-actions.js";
import { DeviceRefusalsFilter } from "./device-refusals.filter.js";

/**
 * The routes of Android emulators' Office actions, each derived from its declaration
 * (ANDROID_EMULATOR_OFFICE_ACTIONS): starting one for a Task and shutting it down, by any signed-in
 * user.
 */
@Controller()
@UseFilters(DeviceRefusalsFilter)
export class AndroidEmulatorOfficeActionsController extends officeActionRoutes(
  ANDROID_EMULATOR_OFFICE_ACTIONS,
) {
  constructor(private readonly actions: AndroidEmulatorOfficeActions) {
    super();
  }

  answer(action: OfficeAction, input: unknown, signedIn: SignedIn): Promise<unknown> {
    return this.actions.answer(action, input, userOf(signedIn));
  }
}
