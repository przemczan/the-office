import type { TaskState } from "../../work/index.js";
import type { OfficeRead, TaskPlace } from "../domain/office-read.js";

// What The Office holds, as the reads of a tool take it: every record, but for `tasks`. Which of
// them a tool sees is `OfficeReads`' to say.

export interface ProjectRecord {
  readonly id: string;
  readonly name: string;
  readonly mark: { readonly label: string; readonly colour: string };
  /** As it was given, a sign-in in it included. */
  readonly repositoryUrl: string | null;
}

export interface TaskRecord {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly state: TaskState;
  readonly priority: string;
  readonly tags: readonly string[];
  readonly projectId: string;
  readonly initiativeId: string | null;
  readonly createdAt: Date;
  readonly endedAt: Date | null;
}

export interface WholeTaskRecord extends TaskRecord {
  readonly description: string;
  readonly plan: string;
  readonly definitionOfDone: readonly string[];
}

export interface InitiativeRecord {
  readonly id: string;
  readonly name: string;
  readonly state: string;
  readonly outcome: string;
  readonly tasks: readonly { readonly id: string; readonly projectId: string }[];
}

/** An Idea or an Initiative in a Roadmap; an Office-wide Idea is in no Project. */
export interface RoadmapItemRecord {
  readonly kind: "idea" | "initiative";
  readonly id: string;
  readonly projectIds: readonly string[];
  readonly state: string;
  /** Its state if it waited for nothing. */
  readonly stateWithoutWaits: string;
  /** The Projects of each record that holds it back. */
  readonly heldBackBy: readonly { readonly projectIds: readonly string[] }[];
}

export interface RoadmapRecord {
  readonly id: string;
  readonly name: string;
  readonly goal: string;
  readonly archived: boolean;
  readonly projectIds: readonly string[];
  readonly items: readonly RoadmapItemRecord[];
}

export interface IdeaRecord {
  readonly id: string;
  readonly title: string;
  readonly notes: string;
  readonly state: string;
  readonly projectId: string | null;
}

/** The Projects a read is kept to; "all" for every one, and never that for an empty list. */
export type ReadProjects = "all" | readonly string[];

export interface TasksQuery {
  readonly projects: ReadProjects;
  readonly initiative: string | undefined;
  readonly state: TaskState | undefined;
  readonly after: TaskPlace | undefined;
  readonly limit: number;
}

export abstract class OfficeProjects {
  abstract list(): Promise<readonly ProjectRecord[]>;
}

export abstract class OfficeWork {
  /** The Tasks the query asks for, archived ones too, the newest created first; none kept off the board. */
  abstract tasks(query: TasksQuery): Promise<readonly TaskRecord[]>;
  /** Undefined for one The Office doesn't know, and for one kept off the board. */
  abstract task(id: string): Promise<WholeTaskRecord | undefined>;
  abstract initiatives(): Promise<readonly InitiativeRecord[]>;
  abstract roadmaps(): Promise<readonly RoadmapRecord[]>;
  abstract ideas(): Promise<readonly IdeaRecord[]>;
}

export interface WeekFigures {
  readonly weekStartsAt: Date;
  readonly tasksDone: number;
  readonly stageRetries: number;
  readonly topTasks: readonly {
    readonly taskId: string;
    readonly projectId: string;
    readonly tokens: number;
  }[];
  /** The whole Office's, whatever the Projects asked for. */
  readonly days: readonly {
    readonly day: string;
    readonly tokens: {
      readonly input: number;
      readonly output: number;
      readonly cacheRead: number;
      readonly cacheCreation: number;
    };
  }[];
}

export interface Spend {
  readonly tokens: number;
  readonly estimatedCostUsd: number;
}

export interface FiguresOverTime {
  readonly from: Date;
  readonly to: Date;
  /** Split by Project, a group has the Project's name at the time. */
  readonly usage: readonly {
    readonly at: Date;
    readonly groups: readonly (Spend & { readonly name: string })[];
  }[];
  readonly costliestTasks: readonly (Spend & {
    readonly taskId: string;
    readonly projectId: string;
  })[];
  readonly costliestInitiatives: readonly (Spend & {
    readonly initiativeId: string;
    /** The Projects its figures count work in. */
    readonly projectIds: readonly string[];
  })[];
}

export type OverTimeQuery = Omit<
  Extract<OfficeRead, { readonly call: "read.stats-over-time" }>,
  "call"
>;

export abstract class OfficeStats {
  abstract thisWeek(projects: ReadProjects): Promise<WeekFigures>;
  /** Undefined while no Grafana answers it. */
  abstract overTime(
    query: OverTimeQuery,
    projects: ReadProjects,
  ): Promise<FiguresOverTime | undefined>;
}
