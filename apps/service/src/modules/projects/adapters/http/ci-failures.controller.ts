import { Controller, Get, Query } from "@nestjs/common";
import {
  taskCiFailureQuerySchema,
  type TaskCiFailureAnswer,
  type TaskCiFailureQuery,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { CiFailures } from "../../application/ci-failures.js";
import { toTaskCiFailureResponse } from "./ci-failure-responses.js";

/** The failed CI runs a Task was made for, which the Task page shows (spec §2.1.1). */
@Controller()
export class CiFailuresController {
  constructor(private readonly failures: CiFailures) {}

  @Get("ci-failures")
  async ofTask(
    @Query(new ContractPipe(taskCiFailureQuerySchema)) { taskId }: TaskCiFailureQuery,
  ): Promise<TaskCiFailureAnswer> {
    const record = await this.failures.ofTask(taskId);
    return { failure: record ? toTaskCiFailureResponse(record) : null };
  }
}
