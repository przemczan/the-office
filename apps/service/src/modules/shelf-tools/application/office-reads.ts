import { Injectable } from "@nestjs/common";
import { TASKS_A_PAGE, type OfficeRead } from "../domain/office-read.js";
import { addressWithoutSignIn } from "../domain/repository-address.js";
import { isInRow, type RowProjects } from "../domain/row-projects.js";
import {
  OfficeProjects,
  OfficeStats,
  OfficeWork,
  type FiguresOverTime,
  type RoadmapItemRecord,
  type Spend,
  type TaskRecord,
} from "../ports/office-records.js";

type ReadOf<Name extends OfficeRead["call"]> = Extract<OfficeRead, { readonly call: Name }>;

/** The group of a split by Project whose name isn't one Project's now. */
const UNKNOWN_PROJECT = "unknown";

/**
 * What a tool reads of The Office (spec §2.19, "In which Projects"): the fields the contract names
 * and no others, each written out here. A record outside the Projects picked for the row, `picked`,
 * doesn't exist: it is in no answer, in no count, and asked for by its id it answers as an unknown
 * one does. Whether the tool may read at all is checked before, by `ToolCalls`.
 */
@Injectable()
export class OfficeReads {
  constructor(
    private readonly projects: OfficeProjects,
    private readonly work: OfficeWork,
    private readonly stats: OfficeStats,
  ) {}

  async answer(read: OfficeRead, picked: RowProjects): Promise<unknown> {
    const seen = new SeenProjects(picked);
    switch (read.call) {
      case "read.projects":
        return { projects: await this.readProjects(seen) };
      case "read.tasks":
        return this.readTasks(read, seen);
      case "read.task":
        return { task: await this.readTask(read, seen) };
      case "read.initiatives":
        return { initiatives: await this.readInitiatives(seen) };
      case "read.roadmaps":
        return { roadmaps: await this.readRoadmaps(seen) };
      case "read.ideas":
        return { ideas: await this.readIdeas(seen) };
      case "read.stats":
        return { stats: await this.readStats(seen) };
      case "read.stats-over-time":
        return { stats: await this.readStatsOverTime(read, seen) };
    }
  }

  private async readProjects(seen: SeenProjects) {
    return (await this.projects.list())
      .filter(({ id }) => seen.has(id))
      .map(({ id, name, mark, repositoryUrl }) => ({
        id,
        name,
        mark: { label: mark.label, colour: mark.colour },
        repositoryAddress: repositoryUrl === null ? null : addressWithoutSignIn(repositoryUrl),
      }));
  }

  private async readTasks(
    { project, initiative, state, after }: ReadOf<"read.tasks">,
    seen: SeenProjects,
  ) {
    if (project !== undefined && !seen.has(project)) return { tasks: [], next: null };
    // One past the page tells whether another follows.
    const read = await this.work.tasks({
      projects: project === undefined ? seen.filter : [project],
      initiative,
      state,
      after,
      limit: TASKS_A_PAGE + 1,
    });
    const tasks = read.slice(0, TASKS_A_PAGE);
    const last = tasks.at(-1);
    return {
      tasks: tasks.map(taskLine),
      next: read.length > TASKS_A_PAGE && last ? { at: last.createdAt, id: last.id } : null,
    };
  }

  private async readTask({ id }: ReadOf<"read.task">, seen: SeenProjects) {
    const task = await this.work.task(id);
    if (!task || !seen.has(task.projectId)) return null;
    const { description, plan, definitionOfDone } = task;
    return { ...taskLine(task), description, plan, definitionOfDone };
  }

  private async readInitiatives(seen: SeenProjects) {
    return (await this.work.initiatives()).flatMap(({ id, name, state, outcome, tasks }) => {
      if (!seen.hasAny(tasks.map(({ projectId }) => projectId))) return [];
      const seenTasks = tasks.filter(({ projectId }) => seen.has(projectId));
      return [
        {
          id,
          name,
          state,
          outcome,
          projectIds: [...new Set(seenTasks.map(({ projectId }) => projectId))],
          taskIds: seenTasks.map((task) => task.id),
        },
      ];
    });
  }

  private async readRoadmaps(seen: SeenProjects) {
    return (await this.work.roadmaps())
      .filter(({ projectIds }) => seen.hasAny(projectIds))
      .map(({ id, name, archived, goal, projectIds, items }) => ({
        id,
        name,
        state: archived ? "archived" : "open",
        goal,
        projectIds: projectIds.filter((projectId) => seen.has(projectId)),
        items: items
          .filter((item) => seen.hasAny(item.projectIds))
          .map((item) => ({ kind: item.kind, id: item.id, state: itemState(item, seen) })),
      }));
  }

  private async readIdeas(seen: SeenProjects) {
    return (await this.work.ideas())
      .filter(({ projectId }) => seen.hasAny(projectId === null ? [] : [projectId]))
      .map(({ id, title, notes, state, projectId }) => ({ id, title, notes, state, projectId }));
  }

  private async readStats(seen: SeenProjects) {
    const week = await this.stats.thisWeek(seen.filter);
    return {
      weekStartsAt: week.weekStartsAt,
      tasksDone: week.tasksDone,
      stageRetries: week.stageRetries,
      topTasks: week.topTasks.map(({ taskId, projectId, tokens }) => ({
        taskId,
        projectId,
        tokens,
      })),
      days: seen.wholeOffice
        ? week.days.map(({ day, tokens: { input, output, cacheRead, cacheCreation } }) => ({
            day,
            tokens: { input, output, cacheRead, cacheCreation },
          }))
        : null,
    };
  }

  private async readStatsOverTime(
    { range, split }: ReadOf<"read.stats-over-time">,
    seen: SeenProjects,
  ) {
    const every = await this.projects.list();
    // The figures know a Project by its name alone, so one that shares its name with a Project
    // outside would bring that one's figures along.
    const outside = new Set(every.filter(({ id }) => !seen.has(id)).map(({ name }) => name));
    const read = await this.stats.overTime(
      { range, split },
      seen.wholeOffice
        ? "all"
        : every.filter(({ id, name }) => seen.has(id) && !outside.has(name)).map(({ id }) => id),
    );
    if (!read) return { state: "not-available" };
    return {
      state: "read",
      from: read.from,
      to: read.to,
      usage: split === "project" ? byProjectId(read.usage, every) : read.usage.map(usageStep),
      costliestTasks: read.costliestTasks
        .filter(({ projectId }) => seen.has(projectId))
        .map(({ taskId, projectId, ...spend }) => ({ taskId, projectId, ...spent(spend) })),
      // Its total counts all its work, so one with any outside is left out whole.
      costliestInitiatives: read.costliestInitiatives
        .filter(({ projectIds }) => seen.hasAll(projectIds))
        .map(({ initiativeId, ...spend }) => ({ initiativeId, ...spent(spend) })),
    };
  }
}

/** The Projects picked for the row the tool reads by. */
class SeenProjects {
  constructor(private readonly picked: RowProjects) {}

  /** Whether it reads the figures that count the whole Office's work together. */
  get wholeOffice(): boolean {
    return this.picked.projects === null && this.picked.officeWide;
  }

  get filter(): "all" | readonly string[] {
    return this.picked.projects ?? "all";
  }

  has(projectId: string): boolean {
    return isInRow(this.picked, [projectId]);
  }

  /** Whether a record in these Projects is seen: one in none only with Office-wide. */
  hasAny(projectIds: readonly string[]): boolean {
    return isInRow(this.picked, projectIds);
  }

  hasAll(projectIds: readonly string[]): boolean {
    return this.hasAny(projectIds) && projectIds.every((id) => this.has(id));
  }
}

function taskLine(task: TaskRecord) {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    state: task.state,
    priority: task.priority,
    tags: task.tags,
    projectId: task.projectId,
    initiativeId: task.initiativeId,
    createdAt: task.createdAt,
    endedAt: task.endedAt,
  };
}

/** An item held back only by records the tool doesn't see waits for nothing, as far as it knows. */
function itemState(
  { state, stateWithoutWaits, heldBackBy }: RoadmapItemRecord,
  seen: SeenProjects,
): string {
  if (heldBackBy.length === 0) return state;
  return heldBackBy.some(({ projectIds }) => seen.hasAny(projectIds)) ? state : stateWithoutWaits;
}

type UsageStep = FiguresOverTime["usage"][number];

function usageStep({ at, groups }: UsageStep) {
  return { at, groups: groups.map(({ name, ...spend }) => ({ name, ...spent(spend) })) };
}

/** The usage with each Project's id for its name, which is not for a tool that only reads Stats. */
function byProjectId(
  usage: FiguresOverTime["usage"],
  every: readonly { readonly id: string; readonly name: string }[],
) {
  const idOf = (name: string): string => {
    if (name === "") return "";
    const [found, ...others] = every.filter((project) => project.name === name);
    return found && others.length === 0 ? found.id : UNKNOWN_PROJECT;
  };
  return usage.map(({ at, groups }) => {
    const byId = new Map<string, Spend>();
    for (const { name, ...spend } of groups) {
      const id = idOf(name);
      const before = byId.get(id) ?? { tokens: 0, estimatedCostUsd: 0 };
      byId.set(id, {
        tokens: before.tokens + spend.tokens,
        estimatedCostUsd: before.estimatedCostUsd + spend.estimatedCostUsd,
      });
    }
    return { at, groups: [...byId].map(([name, spend]) => ({ name, ...spent(spend) })) };
  });
}

/** A sum of floating figures can come out a hair below zero, which the contract refuses. */
function spent({ tokens, estimatedCostUsd }: Spend): Spend {
  return { tokens: Math.max(0, tokens), estimatedCostUsd: Math.max(0, estimatedCostUsd) };
}
