import { Injectable, type OnModuleInit } from "@nestjs/common";
import { TaskParks } from "../../work/index.js";
import { isPublishStage } from "../domain/stage.js";
import { StageRunRepository } from "../ports/stage-run-repository.js";
import { TaskStagesService } from "./task-stages-service.js";

/** What a Publish running its Stage says against Park (spec §2.4.5, "Park and Unpark"). */
export const PUBLISH_RUNNING_AGAINST_PARK = "A Publish is running: park the Task once it ends.";

/**
 * Pipelines' part of Park, which Work's `TaskParks` asks for: a Task whose running Stage is a
 * Publish Stage can't be parked, as the Publish can't be held.
 */
@Injectable()
export class TaskParkRefusals implements OnModuleInit {
  constructor(
    private readonly parks: TaskParks,
    private readonly runs: StageRunRepository,
    private readonly taskStages: TaskStagesService,
  ) {}

  onModuleInit(): void {
    this.parks.register((taskId) => this.refusals(taskId));
  }

  async refusals(taskId: string): Promise<readonly string[]> {
    const last = (await this.runs.list(taskId)).at(-1);
    if (!last || last.outcome) return [];
    const stages = (await this.taskStages.stagesToWork(taskId)) ?? [];
    const running = stages.find(({ key }) => key === last.stageKey);
    return isPublishStage(running) ? [PUBLISH_RUNNING_AGAINST_PARK] : [];
  }
}
