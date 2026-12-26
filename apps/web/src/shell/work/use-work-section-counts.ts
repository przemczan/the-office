import { useQuery } from "@tanstack/react-query";
import { ciRunQueries } from "../../api/ci-runs.ts";
import { experimentQueries } from "../../api/experiments.ts";
import { pullRequestQueries } from "../../api/pull-requests.ts";
import { roadmapQueries } from "../../api/roadmaps.ts";
import { ideaQueries, initiativeQueries, taskQueries } from "../../api/work.ts";
import { useProjectFilter } from "../project-filter/use-project-filter.ts";
import type { Section, WorkSectionKey } from "../surfaces.ts";
import {
  activeRoadmapsCount,
  goingOnExperimentsCount,
  newIdeasCount,
  openInitiativesCount,
  openPullRequestsCount,
  openTasksCount,
  runningCiRunsCount,
} from "./work-section-counts.ts";

/** Each of Work's sections that has a count, while the count is above 0. */
export type WorkSectionCounts = Readonly<Partial<Record<WorkSectionKey, number>>>;

/**
 * Work's section counts for the Projects the Project filter shows. They read the same lists as the
 * boards, so the boards' events keep them current.
 */
export function useWorkSectionCounts(): WorkSectionCounts {
  const tasks = useQuery(taskQueries.list());
  const ideas = useQuery(ideaQueries.list());
  const initiatives = useQuery(initiativeQueries.list());
  const experiments = useQuery(experimentQueries.list());
  const roadmaps = useQuery(roadmapQueries.list());
  const pullRequests = useQuery(pullRequestQueries.list());
  const ciRuns = useQuery(ciRunQueries.list());
  const { shows } = useProjectFilter();
  const counts: Record<string, number> = {
    tasks: openTasksCount(tasks.data ?? [], shows),
    ideas: newIdeasCount(ideas.data ?? [], shows),
    initiatives: openInitiativesCount(initiatives.data ?? [], shows),
    experiments: goingOnExperimentsCount(experiments.data?.experiments ?? [], shows),
    roadmaps: activeRoadmapsCount(roadmaps.data?.roadmaps ?? [], shows),
    "pull-requests": openPullRequestsCount(pullRequests.data?.pullRequests ?? [], shows),
    "ci-runs": runningCiRunsCount(ciRuns.data?.runs ?? [], shows),
  };
  return Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0));
}

/** What a section's count says in words: "3 new". Empty for a section with no count. */
export function sectionCountWords(section: Section, count: number | undefined): string {
  return count && section.countWords ? `${count} ${section.countWords}` : "";
}
