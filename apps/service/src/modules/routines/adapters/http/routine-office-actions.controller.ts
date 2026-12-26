import { Controller, UseFilters } from "@nestjs/common";
import { ROUTINES_OFFICE_ACTIONS, type OfficeAction } from "@the-office/contracts";
import { officeActionRoutes } from "../../../../platform/http/office-action-routes.js";
import { userOf, type SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { RoutineOfficeActions } from "../office-actions/routine-office-actions.js";
import { RoutineRefusalsFilter } from "./routine-refusals.filter.js";

/**
 * The routes of Routines' Office actions, each derived from its declaration
 * (ROUTINES_OFFICE_ACTIONS): the signed-in user's request goes to the one handler the action's
 * Office tool calls too.
 */
@Controller()
@UseFilters(RoutineRefusalsFilter)
export class RoutineOfficeActionsController extends officeActionRoutes(ROUTINES_OFFICE_ACTIONS) {
  constructor(private readonly actions: RoutineOfficeActions) {
    super();
  }

  answer(action: OfficeAction, input: unknown, signedIn: SignedIn): Promise<unknown> {
    return this.actions.answer(action, input, userOf(signedIn));
  }
}
