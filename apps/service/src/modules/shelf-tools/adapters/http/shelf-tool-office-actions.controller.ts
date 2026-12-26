import { Controller, UseFilters } from "@nestjs/common";
import { SHELF_TOOL_OFFICE_ACTIONS, type OfficeAction } from "@the-office/contracts";
import { officeActionRoutes } from "../../../../platform/http/office-action-routes.js";
import type { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { ShelfToolOfficeActions } from "../office-actions/shelf-tool-office-actions.js";
import { ShelfToolRefusalsFilter } from "./shelf-tool-refusals.filter.js";

/** The routes of the Tool shelf's Office actions, each derived from its declaration. */
@Controller()
@UseFilters(ShelfToolRefusalsFilter)
export class ShelfToolOfficeActionsController extends officeActionRoutes(
  SHELF_TOOL_OFFICE_ACTIONS,
) {
  constructor(private readonly actions: ShelfToolOfficeActions) {
    super();
  }

  answer(action: OfficeAction, input: unknown, signedIn: SignedIn): Promise<unknown> {
    return this.actions.answer(action, input, signedIn);
  }
}
