import {
  ONBOARD_PIPELINE,
  PUBLISH_A_BRANCH_PIPELINE,
  RESOLVE_CONFLICTS_PIPELINE,
  SET_UP_RUN_ENVIRONMENT_PIPELINE,
  SET_UP_TEST_TARGETS_PIPELINE,
} from "./built-in-pipelines.js";
import { asFlow, withoutLayout } from "./flow.js";
import { pipelineProblem, stageProblems, type Pipeline, type StageProblem } from "./pipeline.js";
import { PipelineAdded, PipelineSaved } from "./pipeline-library-events.js";
import { comparableName, pipelineNameProblems, type TakenName } from "./pipeline-names.js";
import type { ProjectPipeline } from "./project-pipeline.js";
import { unnamedRoutes, type StagePosition } from "./route.js";
import { sameAsKept, type Stage } from "./stage.js";
import { commandsWords, missingCommandsOnStages } from "./stage-commands.js";
import { staffingProblems, type RoleFilling } from "./stage-staffing.js";

/** What the user writes of a library Pipeline in the library editor; its id stays. */
export interface PipelineEdit {
  readonly name: string;
  readonly description: string;
  readonly stages: readonly Stage[];
  readonly endPosition?: StagePosition;
}

/** A Task as the library weighs who uses a Pipeline. */
export interface TaskOnPipeline {
  readonly state: string;
  readonly projectId: string;
  /** Undefined while the Task has none: it uses no Pipeline. */
  readonly pipelineId: string | undefined;
}

/** A Project as the library weighs who names a Pipeline as their default, and what it can run. */
export interface ProjectOnPipeline {
  readonly id: string;
  readonly name: string;
  readonly defaultPipeline: string;
  /** Each Kind's own default Pipeline, by Kind (feature, bug, chore); null follows `defaultPipeline`. */
  readonly kindDefaultPipelines?: Readonly<Record<string, string | null>>;
  /** The Pipeline it publishes a branch with; a null `pipelineId` is the built-in Publish a branch. */
  readonly pipelineForPublishingABranch?: {
    readonly pipelineId: string | null;
    readonly untickedStages: readonly string[];
  };
  readonly commands: readonly { readonly key: string }[];
}

/**
 * An Initiative as the library weighs who uses a Pipeline: one that names it as its own in one
 * Project it spans, so an Initiative on it in two Projects comes twice.
 */
export interface InitiativeOnPipeline {
  readonly name: string;
  readonly state: string;
  readonly projectId: string;
  readonly pipelineId: string;
  /** Whether its Pipeline started in that Project's Publishing Task, which walks its own Stages. */
  readonly pipelineStarted: boolean;
}

/** Who uses a library Pipeline: what removing it would leave without one, and what saving changes. */
export interface PipelineUse {
  readonly defaultFor: readonly { readonly projectId: string; readonly name: string }[];
  /** The Projects that name it as their Pipeline for publishing a branch. */
  readonly publishingABranchFor: readonly { readonly projectId: string; readonly name: string }[];
  readonly notStarted: number;
  readonly running: number;
  /** The names of the shaping and active Initiatives that name it. */
  readonly initiatives: readonly string[];
}

/** States of a Task that hasn't started: it reads its library Pipeline when it does. */
const NOT_STARTED_STATES: readonly string[] = ["shaping", "backlog", "planning", "ready"];

/** States of a started Task still at work, on the copy of the Stages it started with. */
const RUNNING_STATES: readonly string[] = ["in-progress", "waiting-on-you", "paused", "parked"];

/** States of an Initiative whose Pipeline hasn't started: its Tasks start on the library's Stages. */
const OPEN_INITIATIVE_STATES: readonly string[] = ["shaping", "active"];

/**
 * Every reason the edited Pipeline can't be saved: the name is its own among the other office-wide
 * Pipelines and every Project Pipeline (`projectPipelineNames`), and the Stages can run. Who fills
 * each Role is only flagged (`pipelineEditFlags`), unlike in a Task's editor: the library outlives
 * who is hired and how (spec §2.3).
 */
export function pipelineEditProblems(
  edit: PipelineEdit,
  otherPipelines: readonly Pipeline[],
  projectPipelineNames: readonly TakenName[],
): StageProblem[] {
  const taken = [
    ...otherPipelines.map(({ name }) => ({ name, projectName: undefined })),
    ...projectPipelineNames,
  ];
  return [...pipelineNameProblems(edit.name, taken), ...stageProblems(edit.stages)];
}

/**
 * What the editor flags but saves: Agent Stages whose Role nobody fills, or whose person's Task
 * limit is none. A Task's own Stage editor refuses both, so the Task can't start on them.
 */
export function pipelineEditFlags(
  edit: PipelineEdit,
  roles: ReadonlyMap<string, RoleFilling>,
): StageProblem[] {
  return staffingProblems(edit.stages, new Set(), roles);
}

/**
 * Every reason a Proposal of the Pipeline's new Stages (`to`) can't be saved on it now: its Stages
 * changed since the Proposal was drafted (`from`), nothing would change, or the new Stages break a
 * rule the library editor keeps, warnings aside. Its name and description stay. Both are weighed as
 * flows, so a Proposal drafted as a plain list reads as its straight line.
 */
export function proposedStagesProblems(
  pipeline: Pipeline,
  from: readonly Stage[],
  to: readonly Stage[],
  otherPipelines: readonly Pipeline[],
  projectPipelineNames: readonly TakenName[],
): StageProblem[] {
  // A draft from before flows, or one sending a plain list, reads as its conversion; where Stages
  // stand is layout, which may have changed since without making the draft stale.
  if (!sameAsKept(comparedOrder(pipeline.stages), comparedOrder(from))) {
    return [pipelineProblem(`${pipeline.name}'s Stages changed since this was proposed.`)];
  }
  if (sameAsKept(comparedFlow(from), comparedFlow(to))) {
    return [
      pipelineProblem(
        "Nothing changes: give the Pipeline's Stages as they should be, all of them.",
      ),
    ];
  }
  return pipelineEditProblems(proposedEdit(pipeline, to), otherPipelines, projectPipelineNames);
}

/**
 * The Pipeline with a Proposal's Stages, under its own name and description; End stays where it
 * stands unless `endPosition` is given.
 */
export function proposedEdit(
  pipeline: Pipeline,
  stages: readonly Stage[],
  endPosition: StagePosition | undefined = pipeline.endPosition,
): PipelineEdit {
  return {
    name: pipeline.name,
    description: pipeline.description,
    stages,
    ...(endPosition && { endPosition }),
  };
}

/** A Pipeline made from scratch, which `pipelineEditProblems` allowed. */
export function addedPipeline(
  id: string,
  edit: PipelineEdit,
): { readonly pipeline: Pipeline; readonly event: PipelineAdded } {
  return { pipeline: pipelineOf(id, edit), event: new PipelineAdded(id) };
}

/** A library Pipeline as the user saved it, which `pipelineEditProblems` allowed. */
export function savedPipeline(
  id: string,
  edit: PipelineEdit,
): { readonly pipeline: Pipeline; readonly event: PipelineSaved } {
  return { pipeline: pipelineOf(id, edit), event: new PipelineSaved(id) };
}

/**
 * A copy of a library Pipeline under a name of its own, such as "Full (copy)", which no office-wide
 * Pipeline or Project Pipeline has. Its Stages are the original's as they are, so the copy is never
 * refused: the editor flags what needs fixing.
 */
export function copiedPipeline(
  id: string,
  original: Pipeline,
  library: readonly Pipeline[],
  projectPipelines: readonly ProjectPipeline[],
): { readonly pipeline: Pipeline; readonly event: PipelineAdded } {
  const taken = new Set([...library, ...projectPipelines].map(({ name }) => comparableName(name)));
  let name = `${original.name} (copy)`;
  for (let number = 2; taken.has(comparableName(name)); number += 1) {
    name = `${original.name} (copy ${number})`;
  }
  return {
    pipeline: { ...original, id, name },
    event: new PipelineAdded(id),
  };
}

/** Who uses the Pipeline among these Projects, Tasks and Initiatives. */
export function pipelineUse(
  pipelineId: string,
  projects: readonly ProjectOnPipeline[],
  tasks: readonly TaskOnPipeline[],
  initiatives: readonly InitiativeOnPipeline[],
): PipelineUse {
  const onPipeline = tasks.filter((task) => task.pipelineId === pipelineId);
  return {
    defaultFor: projects
      .filter((project) => defaultKindsOf(pipelineId, project) !== undefined)
      .map(({ id, name }) => ({ projectId: id, name })),
    publishingABranchFor: projects
      .filter((project) => publishesABranchWith(pipelineId, project))
      .map(({ id, name }) => ({ projectId: id, name })),
    notStarted: onPipeline.filter(({ state }) => NOT_STARTED_STATES.includes(state)).length,
    running: onPipeline.filter(({ state }) => RUNNING_STATES.includes(state)).length,
    initiatives: [...new Set(openInitiativesOn(pipelineId, initiatives).map(({ name }) => name))],
  };
}

/** Whether the Project publishes a branch with the Pipeline: a Project with no setting uses the built-in. */
function publishesABranchWith(pipelineId: string, project: ProjectOnPipeline): boolean {
  return (
    (project.pipelineForPublishingABranch?.pipelineId ?? PUBLISH_A_BRANCH_PIPELINE) === pipelineId
  );
}

/**
 * Every Project that publishes a branch with the Pipeline, which a save taking its Publish Stage
 * out would leave unable to publish: one problem per Project.
 */
export function publishStageProblems(
  pipelineId: string,
  stages: readonly Stage[],
  projects: readonly ProjectOnPipeline[],
): StageProblem[] {
  if (asFlow(stages).some(({ kind }) => kind === "publish")) return [];
  return projects
    .filter((project) => publishesABranchWith(pipelineId, project))
    .map(({ name }) =>
      pipelineProblem(
        `${name} publishes a branch with this Pipeline, which needs a Publish Stage; keep it or choose another Pipeline there first.`,
      ),
    );
}

/**
 * The shaping and active Initiatives that name the Pipeline in a Project whose Publishing Task
 * hasn't started on it: done and dropped ones need it no more, and a Publishing Task that started
 * on it walks its own copy of the Stages.
 */
function openInitiativesOn(
  pipelineId: string,
  initiatives: readonly InitiativeOnPipeline[],
): readonly InitiativeOnPipeline[] {
  return initiatives.filter(
    (initiative) =>
      initiative.pipelineId === pipelineId &&
      OPEN_INITIATIVE_STATES.includes(initiative.state) &&
      !initiative.pipelineStarted,
  );
}

/**
 * The commands the Pipeline's `stages` name that a Project running it lacks: one that has it as its
 * default, has a Task that hasn't started on it, which starts on these Stages, or is spanned by a
 * shaping or active Initiative that names it, whose Tasks do (spec §2.3). One problem per Stage and
 * Project. Keys alone count: a command left blank passes, and fails as could-not-run when it runs.
 */
export function missingCommandProblems(
  pipelineId: string,
  stages: readonly Stage[],
  projects: readonly ProjectOnPipeline[],
  tasks: readonly TaskOnPipeline[],
  initiatives: readonly InitiativeOnPipeline[],
): StageProblem[] {
  const open = openInitiativesOn(pipelineId, initiatives);
  return projects.flatMap((project) => {
    const why = whyProjectRuns(pipelineId, project, tasks, open);
    return why
      ? missingCommandsOnStages(
          stages,
          project.commands,
          new Set(),
          (keys) => `${project.name} has no ${commandsWords(keys)} (${why})`,
        )
      : [];
  });
}

/** Why the Project runs the Pipeline, in the problem's words; `initiatives` are the open ones on it. */
function whyProjectRuns(
  pipelineId: string,
  project: ProjectOnPipeline,
  tasks: readonly TaskOnPipeline[],
  initiatives: readonly InitiativeOnPipeline[],
): string | undefined {
  const defaultKinds = defaultKindsOf(pipelineId, project);
  if (defaultKinds === "all") return "it is its default Pipeline";
  if (defaultKinds !== undefined) {
    return `it is its default Pipeline for ${defaultKinds.map((kind) => KIND_PLURALS[kind] ?? kind).join(" and ")}`;
  }
  if (publishesABranchWith(pipelineId, project)) {
    return "it is its Pipeline for publishing a branch";
  }
  const reasons = [
    notStartedTasksReason(pipelineId, project, tasks),
    initiativesReason(project, initiatives),
  ].filter((reason) => reason !== undefined);
  return reasons.length > 0 ? reasons.join("; ") : undefined;
}

/** The Kinds' words, as the problems name them. */
const KIND_PLURALS: Readonly<Record<string, string>> = {
  feature: "Features",
  bug: "Bugs",
  chore: "Chores",
};

/**
 * Whether the Pipeline is the Project's default: "all" when it is its default Pipeline, the Kinds
 * it is the own default of otherwise, undefined when it is neither.
 */
function defaultKindsOf(
  pipelineId: string,
  { defaultPipeline, kindDefaultPipelines = {} }: ProjectOnPipeline,
): "all" | readonly string[] | undefined {
  if (defaultPipeline === pipelineId) return "all";
  const kinds = Object.entries(kindDefaultPipelines)
    .filter(([, pipeline]) => pipeline === pipelineId)
    .map(([kind]) => kind);
  return kinds.length > 0 ? kinds : undefined;
}

function notStartedTasksReason(
  pipelineId: string,
  project: ProjectOnPipeline,
  tasks: readonly TaskOnPipeline[],
): string | undefined {
  const notStarted = tasks.filter(
    (task) =>
      task.projectId === project.id &&
      task.pipelineId === pipelineId &&
      NOT_STARTED_STATES.includes(task.state),
  ).length;
  if (notStarted === 0) return undefined;
  return notStarted === 1
    ? "a Task of it that hasn't started uses it"
    : `${notStarted} of its Tasks that haven't started use it`;
}

function initiativesReason(
  project: ProjectOnPipeline,
  initiatives: readonly InitiativeOnPipeline[],
): string | undefined {
  const names = initiatives
    .filter(({ projectId }) => projectId === project.id)
    .map(({ name }) => name);
  if (names.length === 0) return undefined;
  return names.length === 1
    ? `the Initiative ${names[0]} names it there`
    : `the Initiatives ${names.join(", ")} name it there`;
}

/**
 * Why the Pipeline can't be removed, in the UI's words; empty when it can. A Task that hasn't
 * started counts even when its Stages were edited for it: Start still needs its Pipeline. So does
 * each shaping or active Initiative that names it, whose Tasks start on it, and each Routine that
 * names it, On or Off.
 */
export function removalProblems(
  pipelineId: string,
  use: PipelineUse,
  routines: readonly { readonly title: string; readonly projectName: string }[] = [],
): string[] {
  const problems: string[] = [];
  if (pipelineId === ONBOARD_PIPELINE) {
    problems.push("Onboarding uses the Onboard Pipeline, so it stays in the library.");
  }
  if (pipelineId === SET_UP_RUN_ENVIRONMENT_PIPELINE) {
    problems.push(
      "Setting up a run environment uses the Set up run environment Pipeline, so it stays in the library.",
    );
  }
  if (pipelineId === SET_UP_TEST_TARGETS_PIPELINE) {
    problems.push(
      "Setting up test targets uses the Set up test targets Pipeline, so it stays in the library.",
    );
  }
  if (pipelineId === RESOLVE_CONFLICTS_PIPELINE) {
    problems.push(
      "Resolving a pull request's conflicts uses the Resolve conflicts Pipeline, so it stays in the library.",
    );
  }
  if (pipelineId === PUBLISH_A_BRANCH_PIPELINE) {
    problems.push(
      "Publishing a branch uses the Publish a branch Pipeline, so it stays in the library.",
    );
  }
  if (use.publishingABranchFor.length > 0) {
    const names = use.publishingABranchFor.map(({ name }) => name).join(", ");
    problems.push(
      `It is the Pipeline for publishing a branch of ${names}; choose another there first.`,
    );
  }
  if (use.defaultFor.length > 0) {
    const names = use.defaultFor.map(({ name }) => name).join(", ");
    problems.push(`It is the default Pipeline of ${names}; choose another default first.`);
  }
  if (use.notStarted === 1) {
    problems.push("A Task that hasn't started uses it; swap that Task's Pipeline first.");
  } else if (use.notStarted > 1) {
    problems.push(
      `${use.notStarted} Tasks that haven't started use it; swap their Pipeline first.`,
    );
  }
  for (const name of use.initiatives) {
    problems.push(`The Initiative ${name} names it; choose another Pipeline for it first.`);
  }
  for (const { title, projectName } of routines) {
    problems.push(
      `The Routine ${title} of ${projectName} names it; choose another Pipeline for it first.`,
    );
  }
  return problems;
}

function flowInOrder(stages: readonly Stage[]): Stage[] {
  return asFlow(stages);
}

/**
 * The flow in order as a Proposal compares it: the Stages' names in routes are for words alone,
 * and the old places are only for the previous release.
 */
function comparedFlow(stages: readonly Stage[]): object[] {
  return asFlow(stages).map(({ place: _place, ...stage }) => ({
    ...stage,
    routes: unnamedRoutes(stage.routes),
  }));
}

/** The flow in order as a Proposal's staleness weighs it, without where its Stages stand. */
function comparedOrder(stages: readonly Stage[]): object[] {
  return asFlow(stages).map((stage) => ({
    ...withoutLayout(stage),
    routes: unnamedRoutes(stage.routes),
  }));
}

function pipelineOf(
  id: string,
  { name, description, stages, endPosition }: PipelineEdit,
): Pipeline {
  return {
    id,
    name: name.trim(),
    description: description.trim(),
    stages: flowInOrder(stages),
    ...(endPosition && { endPosition }),
  };
}
