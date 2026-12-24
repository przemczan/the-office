import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  CiFailureTasks,
  type CiFailureTaskMaker,
  type CiFailureTaskStanding,
  type NewCiFailureTask,
} from "../../../projects/index.js";
import { CiFailureTaskOpenings } from "../../application/ci-failure-task-openings.js";
import { TaskService } from "../../application/task-service.js";
import { byTheUser } from "../../domain/author.js";

/**
 * Gives Projects where a failed CI run's Bug Task is made and read (spec §2.1.1). Work reads
 * Projects, so Projects can't ask Work directly.
 */
@Injectable()
export class ProjectsCiFailureTaskRegistration implements CiFailureTaskMaker, OnModuleInit {
  constructor(
    private readonly registry: CiFailureTasks,
    private readonly openings: CiFailureTaskOpenings,
    private readonly tasks: TaskService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  canOpenNow(): Promise<boolean> {
    return this.openings.canOpenNow();
  }

  open({ createdBy, ...task }: NewCiFailureTask): Promise<void> {
    return this.openings.open({ ...task, createdBy: byTheUser(createdBy) });
  }

  async standingOf(taskId: string): Promise<CiFailureTaskStanding | undefined> {
    const task = await this.tasks.find(taskId);
    if (!task) return undefined;
    if (task.state !== "done" && task.state !== "dropped") return { state: "open" };
    const { state } = task;
    const ended = (await this.tasks.stateChangesOf(taskId)).findLast(({ to }) => to === state);
    return { state, endedAt: ended?.at ?? task.createdAt };
  }

  async titlesOf(taskIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return new Map((await this.tasks.findAll(taskIds)).map(({ id, title }) => [id, title]));
  }
}
