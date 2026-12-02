/**
 * A Pipeline's name and the Project commands, by key, its Stages run (spec §2.3); a Project
 * Pipeline names its Project and why it was Broken before The Office updated.
 */
export interface PipelineCommands {
  readonly name: string;
  readonly keys: readonly string[];
  /** Its Stages in order, as the Pipeline for publishing a branch ticks them. */
  readonly stages: readonly {
    readonly key: string;
    readonly name: string;
    readonly kind: string;
  }[];
  /** The Project whose Project Pipeline it is; undefined for an office-wide one. */
  readonly projectId?: string;
  /** Each reason it was Broken before The Office updated; empty when it wasn't. */
  readonly broken: readonly string[];
}

/**
 * Why the Project can't take the Pipeline as its default, before its commands are weighed (spec
 * §2.3, "Project Pipelines"): another Project's Project Pipeline, or one of its own Broken before
 * The Office updated and not saved since. A new Project (no id yet) takes an office-wide one only.
 * `ownerName` names the Project a Project Pipeline belongs to.
 */
export function defaultPipelineOwnerProblems(
  pipeline: PipelineCommands,
  projectId: string | undefined,
  ownerName: string,
): string[] {
  if (pipeline.projectId === undefined) return [];
  if (projectId === undefined) {
    return [
      `${pipeline.name} is a Project Pipeline of ${ownerName}; a new Project's default Pipeline is an office-wide one.`,
    ];
  }
  if (pipeline.projectId !== projectId) {
    return [
      `${pipeline.name} is a Project Pipeline of ${ownerName}: only ${ownerName}'s Tasks and default can follow it.`,
    ];
  }
  if (pipeline.broken.length === 0) return [];
  return [
    `${pipeline.name} was Broken before The Office updated: ${pipeline.broken.join(" ")} Save it once in ${ownerName}'s Pipelines, or choose another Pipeline.`,
  ];
}

/**
 * Why a Project with these commands can't take the Pipeline as its default: a key it names that the
 * Project lacks. Keys alone count: a command left blank passes, and fails as could-not-run when it
 * runs. A Stage is never skipped instead.
 */
export function missingPipelineCommandsProblems(
  pipeline: PipelineCommands,
  commands: readonly { readonly key: string }[],
  projectName: string,
  instead = "choose another default Pipeline",
): string[] {
  const keys = new Set(commands.map(({ key }) => key));
  const missing = pipeline.keys.filter((key) => !keys.has(key));
  if (missing.length === 0) return [];
  const project = projectName || "the Project";
  if (missing.length === 1) {
    return [
      `The Pipeline ${pipeline.name} runs ${missing[0]}, which ${project} has no command for. Add it to the Project's commands, or ${instead}.`,
    ];
  }
  return [
    `The Pipeline ${pipeline.name} runs ${listed(missing)}, which ${project} has no commands for. Add them to the Project's commands, or ${instead}.`,
  ];
}

/**
 * Why the Project can't take the Pipeline as its Pipeline for publishing a branch, before its
 * commands are weighed: another Project's Project Pipeline, one Broken before The Office updated
 * and not saved since, or one without a Publish Stage.
 */
export function publishingPipelineOwnerProblems(
  pipeline: PipelineCommands,
  projectId: string,
  ownerName: string,
): string[] {
  if (pipeline.projectId !== undefined && pipeline.projectId !== projectId) {
    return [
      `${pipeline.name} is a Project Pipeline of ${ownerName}: only ${ownerName} can publish a branch by it.`,
    ];
  }
  if (pipeline.broken.length > 0) {
    return [
      `${pipeline.name} was Broken before The Office updated: ${pipeline.broken.join(" ")} Save it once in ${ownerName}'s Pipelines, or choose another Pipeline.`,
    ];
  }
  if (!pipeline.stages.some(({ kind }) => kind === "publish")) {
    return [`${pipeline.name} has no Publish Stage: nothing would be published.`];
  }
  return [];
}

/** Why the command can't be removed: the Pipeline for publishing a branch runs it. */
export function namedByPublishingPipelineProblems(
  key: string,
  pipeline: PipelineCommands | undefined,
): string[] {
  if (!pipeline?.keys.includes(key)) return [];
  return [
    `${pipeline.name}, this Project's Pipeline for publishing a branch, runs ${key}; choose another Pipeline for publishing a branch first.`,
  ];
}

/** The Kinds' words, as the problems name them. */
const KIND_PLURALS: Readonly<Record<string, string>> = {
  feature: "Features",
  bug: "Bugs",
  chore: "Chores",
};

/**
 * Why the command can't be removed: a default Pipeline of the Project runs it, its default
 * Pipeline ("all") or the own default of `kinds`.
 */
export function namedByDefaultPipelineProblems(
  key: string,
  defaultPipeline: PipelineCommands | undefined,
  kinds: "all" | readonly string[] = "all",
): string[] {
  if (!defaultPipeline?.keys.includes(key)) return [];
  if (kinds === "all") {
    return [
      `${defaultPipeline.name}, this Project's default Pipeline, runs ${key}; choose another default first.`,
    ];
  }
  const forKinds = `for ${kinds.map((kind) => KIND_PLURALS[kind] ?? kind).join(" and ")}`;
  return [
    `${defaultPipeline.name}, this Project's default Pipeline ${forKinds}, runs ${key}; choose another default ${forKinds} first.`,
  ];
}

function listed(keys: readonly string[]): string {
  return `${keys.slice(0, -1).join(", ")} and ${keys.at(-1)}`;
}
