import { Injectable } from "@nestjs/common";
import {
  IdeaService,
  InitiativeService,
  isOffBoardTask,
  RoadmapService,
  TaskService,
} from "../../../work/index.js";
import {
  OfficeWork,
  type IdeaRecord,
  type InitiativeRecord,
  type RoadmapRecord,
  type TaskRecord,
  type TasksQuery,
  type WholeTaskRecord,
} from "../../ports/office-records.js";

type FoundTask = Awaited<ReturnType<TaskService["newestCreated"]>>[number];

@Injectable()
export class WorkOfficeWork extends OfficeWork {
  constructor(
    private readonly taskService: TaskService,
    private readonly initiativeService: InitiativeService,
    private readonly roadmapService: RoadmapService,
    private readonly ideaService: IdeaService,
  ) {
    super();
  }

  async tasks({
    projects,
    initiative,
    state,
    after,
    limit,
  }: TasksQuery): Promise<readonly TaskRecord[]> {
    const found = await this.taskService.newestCreated({
      projects,
      initiativeId: initiative,
      state,
      after,
      limit,
    });
    return found.map(taskRecord);
  }

  async task(id: string): Promise<WholeTaskRecord | undefined> {
    const task = await this.taskService.find(id);
    if (!task || isOffBoardTask(task)) return undefined;
    const { description, plan, definitionOfDone } = task;
    return { ...taskRecord(task), description, plan, definitionOfDone };
  }

  async initiatives(): Promise<readonly InitiativeRecord[]> {
    const [initiatives, tasks] = await Promise.all([
      this.initiativeService.list(),
      this.initiativeService.tasksByInitiative(),
    ]);
    return initiatives.map(({ id, name, state, outcome }) => ({
      id,
      name,
      state,
      outcome,
      tasks: (tasks.get(id) ?? []).map((task) => ({ id: task.id, projectId: task.projectId })),
    }));
  }

  async roadmaps(): Promise<readonly RoadmapRecord[]> {
    return (await this.roadmapService.list()).map(({ roadmap, view }) => ({
      id: roadmap.id,
      name: roadmap.name,
      goal: roadmap.goal,
      archived: roadmap.archivedAt !== undefined,
      projectIds: roadmap.projectIds,
      items: view.items.map(({ record, state, waitingWhile, waitsFor }) => ({
        kind: record.kind,
        id: record.id,
        projectIds: record.projectIds,
        state,
        stateWithoutWaits: state === "waiting" ? (waitingWhile ?? "ready-to-shape") : state,
        heldBackBy: waitsFor
          .filter(({ standing }) => standing === "holding")
          .map((wait) => ({ projectIds: wait.record.projectIds })),
      })),
    }));
  }

  async ideas(): Promise<readonly IdeaRecord[]> {
    return (await this.ideaService.list()).map(({ id, title, notes, state, projectId }) => ({
      id,
      title,
      notes,
      state,
      projectId: projectId ?? null,
    }));
  }
}

function taskRecord(task: FoundTask): TaskRecord {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    state: task.state,
    priority: task.priority,
    tags: task.tags,
    projectId: task.projectId,
    initiativeId: task.initiativeId ?? null,
    createdAt: task.createdAt,
    endedAt: task.endedAt ?? null,
  };
}
