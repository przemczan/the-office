import type {
  CiRun,
  Experiment,
  Idea,
  Initiative,
  PullRequest,
  RoadmapSummary,
  TaskSummary,
} from "@the-office/contracts";
import { isArchived, isOnBoard, projectIdsOfIdea } from "./work-words.ts";

/** The Project filter's rule: whether it shows a record of these Projects. */
export type ShownByProjectFilter = (projectIds: readonly string[]) => boolean;

/**
 * The Tasks section's count: the Tasks on the board neither Done nor Dropped, in the Projects the Project
 * filter shows. The board's own filters leave it as it is.
 */
export function openTasksCount(tasks: readonly TaskSummary[], shows: ShownByProjectFilter): number {
  return tasks.filter(
    (task) =>
      isOnBoard(task) &&
      task.state !== "done" &&
      task.state !== "dropped" &&
      shows([task.projectId]),
  ).length;
}

/**
 * The Initiatives section's count: those in Shaping or Active, not archived, in the Projects the filter
 * shows.
 */
export function openInitiativesCount(
  initiatives: readonly Initiative[],
  shows: ShownByProjectFilter,
): number {
  return initiatives.filter(
    (initiative) =>
      !isArchived(initiative) &&
      (initiative.state === "shaping" || initiative.state === "active") &&
      shows(initiative.projectIds),
  ).length;
}

/** The Pull requests section's count: the open pull requests in the Projects the Project filter shows. */
export function openPullRequestsCount(
  pullRequests: readonly PullRequest[],
  shows: ShownByProjectFilter,
): number {
  return pullRequests.filter((pullRequest) => shows([pullRequest.projectId])).length;
}

/** The Ideas section's count: the new Ideas in the Projects the Project filter shows. */
export function newIdeasCount(ideas: readonly Idea[], shows: ShownByProjectFilter): number {
  return ideas.filter((idea) => idea.state === "new" && shows(projectIdsOfIdea(idea))).length;
}

/** Whether an Experiment is Running, Held or Paused. */
export function isGoingOn({ state }: Pick<Experiment, "state">): boolean {
  return state !== "draft" && state !== "ended";
}

/** The Experiments section's count: those going on, in the Projects the Project filter shows. */
export function goingOnExperimentsCount(
  experiments: readonly Pick<Experiment, "state" | "projectId">[],
  shows: ShownByProjectFilter,
): number {
  return experiments.filter((experiment) => isGoingOn(experiment) && shows([experiment.projectId]))
    .length;
}

/**
 * The Roadmaps section's count: the active Roadmaps, those not archived and not yet All done, in the
 * Projects the Project filter shows. One with no item yet is active.
 */
export function activeRoadmapsCount(
  roadmaps: readonly RoadmapSummary[],
  shows: ShownByProjectFilter,
): number {
  return roadmaps.filter(
    (roadmap) => roadmap.archivedAt === null && !isAllDone(roadmap) && shows(roadmap.projectIds),
  ).length;
}

/** Spec 2.1.7, "Progress": every item Done or Dropped. */
function isAllDone({ items, progress }: RoadmapSummary): boolean {
  return items.length > 0 && progress.done === progress.counted;
}

/** The CI runs section's count: the runs Queued or Running, in the Projects the Project filter shows. */
export function runningCiRunsCount(runs: readonly CiRun[], shows: ShownByProjectFilter): number {
  return runs.filter(
    (run) => (run.status === "queued" || run.status === "running") && shows([run.projectId]),
  ).length;
}
