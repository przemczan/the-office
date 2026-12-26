import { Controller, UseFilters } from "@nestjs/common";
import { EXPERIMENTS_OFFICE_ACTIONS, type OfficeAction } from "@the-office/contracts";
import { officeActionRoutes } from "../../../../platform/http/office-action-routes.js";
import { userOf, type SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { ExperimentOfficeActions } from "../office-actions/experiment-office-actions.js";
import { ExperimentRefusalsFilter } from "./experiment-refusals.filter.js";

/** The routes of Experiments' Office actions, each derived from its declaration. */
@Controller()
@UseFilters(ExperimentRefusalsFilter)
export class ExperimentOfficeActionsController extends officeActionRoutes(
  EXPERIMENTS_OFFICE_ACTIONS,
) {
  constructor(private readonly actions: ExperimentOfficeActions) {
    super();
  }

  answer(action: OfficeAction, input: unknown, signedIn: SignedIn): Promise<unknown> {
    return this.actions.answer(action, input, userOf(signedIn));
  }
}
