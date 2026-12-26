import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ExperimentsGoingOn } from "../../../run-environments/index.js";
import { ExperimentRepository } from "../../ports/experiment-repository.js";

/** Tells the run environments' startup sweep which Experiments go on, so it keeps theirs. */
@Injectable()
export class ExperimentsGoingOnRegistration implements OnModuleInit {
  constructor(
    private readonly goingOn: ExperimentsGoingOn,
    private readonly experiments: ExperimentRepository,
  ) {}

  onModuleInit(): void {
    this.goingOn.provide(async () =>
      (await this.experiments.list())
        .map(({ experiment }) => experiment)
        .filter(({ state }) => state !== "draft" && state !== "ended")
        .map(({ id }) => id),
    );
  }
}
