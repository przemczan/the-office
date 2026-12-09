import { Controller, UseFilters } from "@nestjs/common";
import { FILES_SPACE_OFFICE_ACTIONS, type OfficeAction } from "@the-office/contracts";
import { officeActionRoutes } from "../../../../platform/http/office-action-routes.js";
import type { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { FilesSpaceOfficeActions } from "../office-actions/files-space-office-actions.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";

/**
 * The routes of the Files space's Office actions, each derived from its declaration
 * (FILES_SPACE_OFFICE_ACTIONS): the signed-in user's request goes to the one handler the action's
 * Office tool calls too.
 */
@Controller()
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpaceOfficeActionsController extends officeActionRoutes(
  FILES_SPACE_OFFICE_ACTIONS,
) {
  constructor(private readonly actions: FilesSpaceOfficeActions) {
    super();
  }

  answer(action: OfficeAction, input: unknown, signedIn: SignedIn): Promise<unknown> {
    return this.actions.answer(action, input, signedIn);
  }
}
