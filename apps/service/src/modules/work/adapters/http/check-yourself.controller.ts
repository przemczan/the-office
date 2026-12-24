import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  UseFilters,
} from "@nestjs/common";
import {
  checkYourselfTickSchema,
  type CheckYourselfList,
  type CheckYourselfTick,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { CheckYourselfService } from "../../application/check-yourself-service.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";
import { toCheckYourselfListResponse } from "./work-responses.js";

/**
 * A Done Task's Check yourself list and the user's ticks on it. Opening a Bug Task from a statement
 * is the Office action open_bug_task_from_statement.
 */
@Controller("tasks/:taskId/check-yourself")
@UseFilters(WorkRefusalsFilter)
export class CheckYourselfController {
  constructor(private readonly checkYourself: CheckYourselfService) {}

  @Get()
  async read(@Param("taskId", ParseUUIDPipe) taskId: string): Promise<CheckYourselfList> {
    return toCheckYourselfListResponse(await this.checkYourself.read(taskId));
  }

  @Put(":number/tick")
  async tick(
    @Param("taskId", ParseUUIDPipe) taskId: string,
    @Param("number", ParseIntPipe) number: number,
    @Body(new ContractPipe(checkYourselfTickSchema)) { ticked }: CheckYourselfTick,
    @SignedIn() signedIn: SignedIn,
  ): Promise<CheckYourselfList> {
    return toCheckYourselfListResponse(
      await this.checkYourself.tick({ taskId, number }, ticked, userOf(signedIn)),
    );
  }
}
