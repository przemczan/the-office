import { Injectable } from "@nestjs/common";
import { ProjectService } from "../../../projects/index.js";
import { RunEnvironmentRoom } from "../../../run-environments/index.js";
import { FreeDesks, TaskService } from "../../../work/index.js";
import type { Experiment } from "../../domain/experiment.js";
import { ExperimentRoom } from "../../ports/experiment-room.js";

/** For a holder that is no Task any more, such as one removed since. */
const NO_TASK = "other work that needs a run environment";

/** Work's desks and, for a Project whose Run environment is On, Run environments' slots. */
@Injectable()
export class WorkExperimentRoom extends ExperimentRoom {
  constructor(
    private readonly desks: FreeDesks,
    private readonly runEnvironments: RunEnvironmentRoom,
    private readonly projects: ProjectService,
    private readonly tasks: TaskService,
  ) {
    super();
  }

  async takenBy({ projectId }: Experiment, runEnvironment: string): Promise<string | undefined> {
    const atTheDesk = await this.desks.takenBy();
    if (atTheDesk) return atTheDesk.title;
    if ((await this.projects.find(projectId))?.runEnvironment !== "on") return undefined;
    const holder = await this.runEnvironments.takenBy(runEnvironment);
    if (holder === undefined) return undefined;
    return (await this.tasks.find(holder))?.title ?? NO_TASK;
  }

  onChange(listener: () => void): void {
    this.desks.onChange(listener);
    this.runEnvironments.onChange(listener);
  }
}
