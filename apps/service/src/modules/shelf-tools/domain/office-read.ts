import type { TaskState } from "../../work/index.js";
import type { AccessKey } from "./tool-access.js";

/** Each call that reads The Office (spec §2.19, "The access list"). */
export type OfficeRead =
  | { readonly call: "read.projects" }
  | {
      readonly call: "read.tasks";
      readonly project?: string | undefined;
      readonly initiative?: string | undefined;
      readonly state?: TaskState | undefined;
      readonly after?: TaskPlace | undefined;
    }
  | { readonly call: "read.task"; readonly id: string }
  | { readonly call: "read.initiatives" }
  | { readonly call: "read.roadmaps" }
  | { readonly call: "read.ideas" }
  | { readonly call: "read.stats" }
  | {
      readonly call: "read.stats-over-time";
      readonly range: "24h" | "7d" | "30d";
      readonly split: StatsSplit;
    };

export type StatsSplit = "model" | "role" | "stage" | "pipeline" | "project";

/** A Task's place among the Tasks, the newest created first: the next page starts after it. */
export interface TaskPlace {
  readonly at: Date;
  readonly id: string;
}

/** How many Tasks `read.tasks` answers at a time, as the contract tells. */
export const TASKS_A_PAGE = 100;

/** The access each call needs, and what a refusal tells the user the tool may not read. */
export const READ_ACCESS: Readonly<
  Record<OfficeRead["call"], { readonly key: AccessKey; readonly reads: string }>
> = {
  "read.projects": { key: "read-projects", reads: "Projects" },
  "read.tasks": { key: "read-tasks", reads: "Tasks" },
  "read.task": { key: "read-tasks", reads: "Tasks" },
  "read.initiatives": { key: "read-initiatives", reads: "Initiatives and Roadmaps" },
  "read.roadmaps": { key: "read-initiatives", reads: "Initiatives and Roadmaps" },
  "read.ideas": { key: "read-ideas", reads: "Ideas" },
  "read.stats": { key: "read-stats", reads: "Stats" },
  "read.stats-over-time": { key: "read-stats", reads: "Stats" },
};
