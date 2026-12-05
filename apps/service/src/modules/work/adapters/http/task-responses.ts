import { Injectable } from "@nestjs/common";
import type {
  ArchivedTasksPage as ArchivedTasksPageResponse,
  Task as TaskResponse,
  TaskSummary as TaskSummaryResponse,
} from "@the-office/contracts";
import { ARCHIVE_PAGE_SIZE } from "../../domain/initiative-archive.js";
import type { Task, TaskSummary } from "../../domain/task.js";
import type { ArchivedTasksPage, ArchivedTasksSearch } from "../../domain/task-archive.js";
import { InitiativeRepository } from "../../ports/initiative-repository.js";
import {
  toTaskResponse,
  toTaskSummaryResponse,
  type TaskInitiativeSettings,
} from "./work-responses.js";

/**
 * A Task as the routes answer it, with its Initiative's engine override (spec 5.4.5) and Auto mode,
 * which apply while it has none of its own: read once per Initiative however many of its Tasks are
 * answered.
 */
@Injectable()
export class TaskResponses {
  constructor(private readonly initiatives: InitiativeRepository) {}

  async task(task: Task): Promise<TaskResponse> {
    return toTaskResponse(task, (await this.initiativeSettings([task])).get(task.id));
  }

  /** What answers each of `tasks`, their Initiatives read once beforehand. */
  async responder(tasks: readonly Task[]): Promise<(task: Task) => TaskResponse> {
    const settings = await this.initiativeSettings(tasks);
    return (task) => toTaskResponse(task, settings.get(task.id));
  }

  async summaries(tasks: readonly TaskSummary[]): Promise<TaskSummaryResponse[]> {
    const settings = await this.initiativeSettings(tasks);
    return tasks.map((task) => toTaskSummaryResponse(task, settings.get(task.id)));
  }

  /** A page of the archived Tasks, each answered as `summaries` does. */
  async archivedPage(
    { tasks, counts }: ArchivedTasksPage,
    { state, page }: Pick<ArchivedTasksSearch, "state" | "page">,
  ): Promise<ArchivedTasksPageResponse> {
    return {
      tasks: await this.summaries(tasks),
      page,
      pageSize: ARCHIVE_PAGE_SIZE,
      total: state === "all" ? counts.done + counts.dropped : counts[state],
      counts: { ...counts },
    };
  }

  /** Each Task's Initiative's settings, by the Task's id; none for a Task in no Initiative. */
  private async initiativeSettings(
    tasks: readonly Pick<TaskSummary, "id" | "initiativeId">[],
  ): Promise<ReadonlyMap<string, TaskInitiativeSettings>> {
    const ids = [...new Set(tasks.flatMap(({ initiativeId }) => initiativeId ?? []))];
    const read = await Promise.all(ids.map((id) => this.initiatives.find(id)));
    const initiatives = new Map(
      ids.flatMap((id, at) => (read[at] ? [[id, read[at]] as const] : [])),
    );
    return new Map(
      tasks.flatMap(({ id, initiativeId }) => {
        const initiative = initiativeId === undefined ? undefined : initiatives.get(initiativeId);
        return initiative ? [[id, initiative] as const] : [];
      }),
    );
  }
}
