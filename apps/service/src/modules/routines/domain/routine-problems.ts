import { switchOnProblems, type Routine } from "./routine.js";

/** Why a Routine can't run or be switched on, and where that is settled. */
export interface RoutineProblem {
  readonly reason: string;
  readonly settledIn: "routine" | "project-commands" | "pipeline" | "office-limits" | "people";
}

/** One Daily cap of an engine with today's use, in tokens or in dollars. */
export interface DailyMeasure {
  readonly cap: number;
  readonly used: number;
}

/** An engine a Routine's Stages run on, by the measure that caps it, with its use now. */
export interface RoutineEngine {
  readonly engineId: string;
  readonly name: string;
  readonly measure:
    | {
        readonly kind: "usage-windows";
        /** In %; undefined while it isn't read yet. */
        readonly fiveHour: number | undefined;
        readonly sevenDay: number | undefined;
      }
    | {
        readonly kind: "daily-cap";
        /** Undefined where no Daily cap is set. */
        readonly tokens: DailyMeasure | undefined;
        readonly dollars: DailyMeasure | undefined;
      };
}

/** A Routine's Pipeline, as far as running it goes. */
export interface RoutinePipeline {
  readonly name: string;
  /** Why it is Broken, in the UI's words; empty when it isn't. */
  readonly broken: readonly string[];
  /** The Project commands its Stages run, by key. */
  readonly commandKeys: readonly string[];
}

/** Who and what a Routine's Stages would run with now. */
export interface RoutineStaffing {
  readonly engines: readonly RoutineEngine[];
  /** The Roles its Pipeline names that nobody fills, by title or key. */
  readonly vacantRoles: readonly string[];
  /** The duties it names that nobody holds, by label. */
  readonly unheldDuties: readonly string[];
}

export interface RoutineProject {
  readonly id: string;
  readonly name: string;
  readonly commandKeys: readonly string[];
}

/** What a Routine runs with now. */
export interface RoutineSurroundings {
  readonly project: RoutineProject;
  /** Undefined when its Project can't choose the Pipeline, or it is gone. */
  readonly pipeline: RoutinePipeline | undefined;
  readonly staffing: RoutineStaffing;
}

/** Why the Routine can't be switched on; empty when it can (spec 2.20, "On and Off"). */
export function whyNotSwitchedOn(
  routine: Routine,
  surroundings: RoutineSurroundings,
): RoutineProblem[] {
  return [
    ...switchOnProblems(routine).map((reason) => ({ reason, settledIn: "routine" as const })),
    ...pipelineProblems(surroundings),
    ...uncappedProblems(surroundings.staffing),
  ];
}

/** What a due run would fail to start for (spec 2.20, "When it can't run"). */
export function whyItCannotRun(surroundings: RoutineSurroundings): RoutineProblem[] {
  return [
    ...pipelineProblems(surroundings),
    ...vacancyProblems(surroundings.staffing),
    ...uncappedProblems(surroundings.staffing),
  ];
}

function pipelineProblems({ project, pipeline }: RoutineSurroundings): RoutineProblem[] {
  if (pipeline === undefined) {
    return [
      { reason: "Its Pipeline is gone: choose another in the Routine.", settledIn: "routine" },
    ];
  }
  if (pipeline.broken.length > 0) {
    return [
      {
        reason: `Its Pipeline ${pipeline.name} is Broken: ${pipeline.broken.join(" ")}`,
        settledIn: "pipeline",
      },
    ];
  }
  const missing = pipeline.commandKeys.filter((key) => !project.commandKeys.includes(key));
  if (missing.length === 0) return [];
  return [
    {
      reason: `Its Pipeline ${pipeline.name} runs ${listed(missing)}, which ${project.name} has no command${missing.length === 1 ? "" : "s"} for.`,
      settledIn: "project-commands",
    },
  ];
}

function vacancyProblems({ vacantRoles, unheldDuties }: RoutineStaffing): RoutineProblem[] {
  return [
    ...vacantRoles.map((role) => `Nobody fills the Role ${role}, which its Pipeline names.`),
    ...unheldDuties.map((duty) => `Nobody holds the duty "${duty}", which its Pipeline names.`),
  ].map((reason) => ({ reason, settledIn: "people" as const }));
}

function uncappedProblems({ engines }: RoutineStaffing): RoutineProblem[] {
  return engines
    .filter(({ measure }) => measure.kind === "daily-cap" && !measure.tokens && !measure.dollars)
    .map(({ name }) => ({
      reason: `${name} has no usage windows and no Daily cap, so nothing would cap this Routine.`,
      settledIn: "office-limits" as const,
    }));
}

function listed(keys: readonly string[]): string {
  return keys.length < 2 ? keys.join("") : `${keys.slice(0, -1).join(", ")} and ${keys.at(-1)}`;
}
