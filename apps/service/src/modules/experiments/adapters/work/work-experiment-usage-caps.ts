import { Injectable } from "@nestjs/common";
import { OwnCapHolds } from "../../../work/index.js";
import type { ExperimentSetup } from "../../domain/experiment.js";
import {
  ExperimentUsageCaps,
  type UsageHold,
  type UsageWeighing,
} from "../../ports/experiment-usage-caps.js";

@Injectable()
export class WorkExperimentUsageCaps extends ExperimentUsageCaps {
  constructor(private readonly caps: OwnCapHolds) {
    super();
  }

  holdOn(
    engineId: string,
    usageCap: ExperimentSetup["usageCap"],
    weighing: UsageWeighing,
  ): Promise<UsageHold | undefined> {
    return this.caps.holdOn(engineId, usageCap, weighing);
  }

  onChange(listener: () => void): void {
    this.caps.onChange(listener);
  }
}
