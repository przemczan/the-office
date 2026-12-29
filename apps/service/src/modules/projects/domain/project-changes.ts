import type { DomainEvent } from "../../../platform/events/domain-event.js";
import {
  engineTypeOffersOf,
  standInListWithout,
  standInListWithPlaced,
  type Engine,
  type EngineRemoval,
  type EngineTypeOffers,
} from "../../engine/index.domain.js";
import {
  changedCiFailureSettings,
  DEFAULT_CI_FAILURE_SETTINGS,
  type CiFailureSettingsChange,
} from "./ci-failure-settings.js";
import {
  changedSharedCacheSetting,
  DEFAULT_SHARED_CACHE_SETTING,
  type SharedCacheSetting,
} from "./shared-cache-setting.js";
import {
  DEFAULT_ISSUE_SETTINGS,
  type IssueSettings,
  type IssueSettingsChange,
  type IssueUser,
} from "./issue-settings.js";
import { NO_KIND_DEFAULT_PIPELINES, type TaskKind } from "./kind-default-pipeline.js";
import {
  commandFieldsProblems,
  commandKeyProblems,
  commandOf,
  commandProblem,
  DEFAULT_PIPELINE_FOR_PUBLISHING_A_BRANCH,
  DEFAULT_PROJECT_LIMIT,
  PUBLISH_A_BRANCH_PIPELINE,
  INSTALL_COMMAND_KEY,
  installInputsProblems,
  NO_PROJECT_ENGINE,
  markProblem,
  nameProblem,
  newProjectProblems,
  projectLimitProblem,
  publishingLineProblem,
  sameCommandFields,
  trimmedCommand,
  trimmedInstallInputs,
  trimmedMark,
  trimmedNewProject,
  type NewProject,
  type Project,
  type ProjectCommand,
  type ProjectCommandFields,
  type ProjectEngine,
  type ProjectEnginePerson,
  type ProjectMark,
  type PublishingLine,
  type PublishingMode,
  type RunEnvironmentSetting,
} from "./project.js";
import {
  ProjectAdded,
  ProjectAfterPublishingCommandChanged,
  ProjectBeforePublishingCommandChanged,
  ProjectCommandAdded,
  ProjectCommandChanged,
  ProjectCommandRemoved,
  ProjectDefaultPipelineChanged,
  ProjectFeaturesChanged,
  ProjectCiFailureSettingsChanged,
  ProjectSharedCacheChanged,
  ProjectIssueSettingsChanged,
  ProjectKindDefaultPipelineChanged,
  ProjectEnvironmentChanged,
  ProjectImageChanged,
  ProjectInstallCommandChanged,
  ProjectInstallInputsChanged,
  ProjectLimitChanged,
  ProjectMarkChanged,
  ProjectRenamed,
  ProjectPipelineForPublishingABranchChanged,
  ProjectPublishingModeChanged,
  ProjectAskWhenNotReportedMetChanged,
  ProjectDeleteMergedBranchesChanged,
  ProjectEngineChanged,
  ProjectRunEnvironmentChanged,
  ProjectAndroidVersionChanged,
  ProjectSkillUseChanged,
  ProjectUseProjectSkillsChanged,
} from "./project-events.js";
import {
  sameEnvironment,
  shownEnvironment,
  UNCHANGED_ENVIRONMENT,
  type ProjectEnvironment,
} from "./project-environment.js";
import {
  NO_PROJECT_IMAGE,
  type ProjectImage,
  type ProjectImageKey,
  type ProjectImagePalette,
} from "./project-image.js";
import {
  changedFeatureSwitches,
  featureStatesOf,
  sameFeatureSwitches,
  type ProjectFeatureSwitches,
} from "./project-features.js";
import { forceOfferedBy, sameProjectEngine, type ProjectEngineChange } from "./project-engine.js";
import { ProjectRefused } from "./project-refused.js";

/** A Project after a change, with the event that announces it. */
export interface ProjectChange<Event extends DomainEvent> {
  readonly project: Project;
  readonly event: Event;
}

/** A Project after one or more changes kept together, with each change's event in order. */
export interface ProjectChanges {
  readonly project: Project;
  readonly events: readonly DomainEvent[];
}

/** One change, or none, as changes kept together. */
export function asProjectChanges(
  project: Project,
  change: ProjectChange<DomainEvent> | undefined,
): ProjectChanges {
  return change ? { project: change.project, events: [change.event] } : { project, events: [] };
}

/**
 * One edit of the Project's commands, as the Project page's command routes, the Agents' tool and an
 * applied Proposal of commands make them: each is kept in turn after the ones before it.
 */
export type CommandEdit =
  | { readonly kind: "add"; readonly command: ProjectCommand }
  | { readonly kind: "change"; readonly key: string; readonly fields: ProjectCommandFields }
  | { readonly kind: "remove"; readonly key: string }
  | { readonly kind: "install"; readonly commandLine: string }
  | { readonly kind: "installInputs"; readonly inputs: readonly string[] }
  | {
      readonly kind: "publishingLine";
      readonly line: PublishingLine;
      readonly commandLine: string;
    };

/** The keys of the commands the edits remove. */
export function removedKeysOf(edits: readonly CommandEdit[]): string[] {
  return edits.flatMap((edit) => (edit.kind === "remove" ? [edit.key] : []));
}

function commandEditChange(
  current: Project,
  edit: CommandEdit,
): ProjectChange<DomainEvent> | undefined {
  switch (edit.kind) {
    case "add":
      return addCommand(current, edit.command);
    case "change":
      return changeCommand(current, edit.key, edit.fields);
    case "remove":
      return removeCommand(current, edit.key);
    case "install":
      return changeInstallCommand(current, edit.commandLine);
    case "installInputs":
      return changeInstallInputs(current, edit.inputs);
    case "publishingLine":
      return changePublishingLine(current, edit.line, edit.commandLine);
  }
}

/**
 * Applies the edits in turn, all or nothing: the first one that breaks a rule refuses the whole,
 * else every edit that changes something, each with its own event, as the Project page would save
 * them one by one.
 */
export function changeCommandsBy(project: Project, edits: readonly CommandEdit[]): ProjectChanges {
  return changesInTurn(
    project,
    edits.map((edit) => (current: Project) => commandEditChange(current, edit)),
  );
}

/**
 * Every reason the edits can't apply, each edit judged on the Project the ones before it leave, an
 * edit that breaks a rule left out of that Project.
 */
export function commandEditsProblems(project: Project, edits: readonly CommandEdit[]): string[] {
  const problems: string[] = [];
  let current = project;
  for (const edit of edits) {
    try {
      current = asProjectChanges(current, commandEditChange(current, edit)).project;
    } catch (error) {
      if (!(error instanceof ProjectRefused)) throw error;
      problems.push(...error.reasons);
    }
  }
  return problems;
}

/**
 * Moves the Project's levels naming the engine being removed (spec §5.4.5, "Removing an engine"):
 * the Project default to the replacement, which gives it its type, a forced model or effort the new
 * type doesn't offer among the engines `listed` but the removed one going back to "Engine's
 * default", or, moved to none with the only engine, the default and the force clear; and its
 * Stand-in Engine list, used or not, with the replacement in the engine's place
 * (`standInListWithout`). People's settings name engine types, so they stay. None when no level
 * names the engine.
 */
export function moveEngineLevels(
  project: Project,
  removal: EngineRemoval,
  listed: readonly Engine[],
): ProjectChanges {
  const { replacement } = removal;
  const left = engineTypeOffersOf(listed.filter(({ id }) => id !== removal.engineId));
  const engine: ProjectEngine = {
    ...project.engine,
    ...movedDefault(project.engine, removal, left),
    standIns: {
      ...project.engine.standIns,
      engineIds: standInListWithout(
        project.engine.standIns.engineIds,
        removal.engineId,
        replacement?.id ?? null,
      ),
    },
  };
  return asProjectChanges(project, engineChange(project, engine));
}

/** The Project default and force once the removal is done; as they are when it names another. */
function movedDefault(
  { default: projectDefault, force }: ProjectEngine,
  { engineId, replacement }: EngineRemoval,
  offers: EngineTypeOffers,
): Pick<ProjectEngine, "default" | "force"> {
  if (projectDefault?.engineId !== engineId) return { default: projectDefault, force };
  if (replacement === null) return { default: null, force: null };
  return {
    default: { engineType: replacement.kind, engineId: replacement.id },
    force:
      force && replacement.kind !== projectDefault.engineType
        ? forceOfferedBy(force, replacement.kind, offers)
        : force,
  };
}

/** Each change applied to the Project the one before left, kept together. */
function changesInTurn(
  project: Project,
  fieldChanges: readonly ((current: Project) => ProjectChange<DomainEvent> | undefined)[],
): ProjectChanges {
  return fieldChanges.reduce<ProjectChanges>(
    (changes, fieldChange) => {
      const next = asProjectChanges(changes.project, fieldChange(changes.project));
      return { project: next.project, events: [...changes.events, ...next.events] };
    },
    { project, events: [] },
  );
}

/** Refuses with every reason when the new Project's own fields break a rule. */
export function addProject(
  id: string,
  given: NewProject,
  addedAt: Date,
): ProjectChange<ProjectAdded> {
  const newProject = trimmedNewProject(given);
  const problems = newProjectProblems(newProject);
  if (problems.length > 0) throw new ProjectRefused(problems);
  const project: Project = {
    id,
    ...newProject,
    repositoryUrl: newProject.repositoryUrl ?? null,
    icon: NO_PROJECT_IMAGE,
    logo: NO_PROJECT_IMAGE,
    beforePublishingCommand: "",
    afterPublishingCommand: "",
    deleteMergedBranches: false,
    askWhenNotReportedMet: true,
    environment: UNCHANGED_ENVIRONMENT,
    useProjectSkills: true,
    projectSkillsOff: [],
    engine: NO_PROJECT_ENGINE,
    runEnvironment: "off",
    androidVersion: null,
    runEnvironmentSetUpProblems: [],
    projectLimit: DEFAULT_PROJECT_LIMIT,
    addedAt,
    kindDefaultPipelines: NO_KIND_DEFAULT_PIPELINES,
    pipelineForPublishingABranch: DEFAULT_PIPELINE_FOR_PUBLISHING_A_BRANCH,
    issueSettings: DEFAULT_ISSUE_SETTINGS,
    ciFailureSettings: DEFAULT_CI_FAILURE_SETTINGS,
    sharedCache: DEFAULT_SHARED_CACHE_SETTING,
    features: newProject.features ?? {},
  };
  return { project, event: new ProjectAdded(project) };
}

/** Once set, install can be changed but not cleared. Undefined when it is already that line. */
export function changeInstallCommand(
  project: Project,
  commandLine: string,
): ProjectChange<ProjectInstallCommandChanged> | undefined {
  const problem = commandProblem(INSTALL_COMMAND_KEY, commandLine);
  if (problem) throw new ProjectRefused([problem]);
  const installCommand = commandLine.trim();
  if (project.installCommand === installCommand) return undefined;
  return {
    project: { ...project, installCommand },
    event: new ProjectInstallCommandChanged(project.id, installCommand),
  };
}

/**
 * Sets Publish's before or after line, blank clearing it (spec §2.3 Defaults). Undefined when it is
 * already that line.
 */
export function changePublishingLine(
  project: Project,
  line: PublishingLine,
  commandLine: string,
):
  | ProjectChange<ProjectBeforePublishingCommandChanged | ProjectAfterPublishingCommandChanged>
  | undefined {
  const problem = publishingLineProblem(line, commandLine);
  if (problem) throw new ProjectRefused([problem]);
  const trimmed = commandLine.trim();
  if (project[line] === trimmed) return undefined;
  return {
    project: { ...project, [line]: trimmed },
    event:
      line === "beforePublishingCommand"
        ? new ProjectBeforePublishingCommandChanged(project.id, trimmed)
        : new ProjectAfterPublishingCommandChanged(project.id, trimmed),
  };
}

/** Adds the command after the Project's others, refused with every reason it breaks a rule. */
export function addCommand(
  project: Project,
  given: ProjectCommand,
): ProjectChange<ProjectCommandAdded> {
  const command = trimmedCommand(given);
  const problems = [
    ...commandKeyProblems(command.key, project.commands),
    ...commandFieldsProblems(command, { blankAllowed: false }),
  ];
  if (problems.length > 0) throw new ProjectRefused(problems);
  return {
    project: { ...project, commands: [...project.commands, command] },
    event: new ProjectCommandAdded(project.id, command),
  };
}

/**
 * The command's name, kind, command line and re-run command; its key stays, as Pipelines name it
 * by its key. Undefined when it already has them.
 */
export function changeCommand(
  project: Project,
  key: string,
  given: ProjectCommandFields,
): ProjectChange<ProjectCommandChanged> | undefined {
  const current = existingCommand(project, key);
  const command: ProjectCommand = { key, ...trimmedCommand(given) };
  const problems = commandFieldsProblems(command, { blankAllowed: false });
  if (problems.length > 0) throw new ProjectRefused(problems);
  if (sameCommandFields(current, command)) return undefined;
  return {
    project: {
      ...project,
      commands: project.commands.map((each) => (each.key === key ? command : each)),
    },
    event: new ProjectCommandChanged(project.id, command),
  };
}

export function removeCommand(project: Project, key: string): ProjectChange<ProjectCommandRemoved> {
  existingCommand(project, key);
  return {
    project: { ...project, commands: project.commands.filter((each) => each.key !== key) },
    event: new ProjectCommandRemoved(project.id, key),
  };
}

function existingCommand(project: Project, key: string): ProjectCommand {
  const command = commandOf(project, key);
  if (!command) throw new ProjectRefused([`The Project has no command with the key "${key}".`]);
  return command;
}

/** Undefined when the Project already has those install inputs, in that order. */
export function changeInstallInputs(
  project: Project,
  given: readonly string[],
): ProjectChange<ProjectInstallInputsChanged> | undefined {
  const problems = installInputsProblems(given);
  if (problems.length > 0) throw new ProjectRefused(problems);
  const installInputs = trimmedInstallInputs(given);
  const unchanged =
    installInputs.length === project.installInputs.length &&
    installInputs.every((input, index) => input === project.installInputs[index]);
  if (unchanged) return undefined;
  return {
    project: { ...project, installInputs },
    event: new ProjectInstallInputsChanged(project.id, installInputs),
  };
}

/**
 * Undefined when the Project already has that environment. That it follows the rules is for the
 * caller to know.
 */
export function changeEnvironment(
  project: Project,
  environment: ProjectEnvironment,
): ProjectChange<ProjectEnvironmentChanged> | undefined {
  if (sameEnvironment(project.environment, environment)) return undefined;
  return {
    project: { ...project, environment },
    event: new ProjectEnvironmentChanged(project.id, shownEnvironment(environment)),
  };
}

/** Undefined when the setting is already so. */
export function changeDeleteMergedBranches(
  project: Project,
  on: boolean,
): ProjectChange<ProjectDeleteMergedBranchesChanged> | undefined {
  if (project.deleteMergedBranches === on) return undefined;
  return {
    project: { ...project, deleteMergedBranches: on },
    event: new ProjectDeleteMergedBranchesChanged(project.id, on),
  };
}

/** Undefined when the setting is already so. */
export function changeAskWhenNotReportedMet(
  project: Project,
  on: boolean,
): ProjectChange<ProjectAskWhenNotReportedMetChanged> | undefined {
  if (project.askWhenNotReportedMet === on) return undefined;
  return {
    project: { ...project, askWhenNotReportedMet: on },
    event: new ProjectAskWhenNotReportedMetChanged(project.id, on),
  };
}

/** Undefined when the Project already publishes that way. */
export function changePublishingMode(
  project: Project,
  publishingMode: PublishingMode,
): ProjectChange<ProjectPublishingModeChanged> | undefined {
  if (project.publishingMode === publishingMode) return undefined;
  return {
    project: { ...project, publishingMode },
    event: new ProjectPublishingModeChanged(project.id, publishingMode),
  };
}

/**
 * The user's On or Off, either way at any time: nothing is checked, as each Task's checks read the
 * definition on its own branch. Undefined when nothing would change.
 */
export function changeRunEnvironment(
  project: Project,
  runEnvironment: RunEnvironmentSetting,
): ProjectChange<ProjectRunEnvironmentChanged> | undefined {
  return runEnvironmentChange(project, runEnvironment, []);
}

/**
 * A "Set up the run environment" Task is Done: On with a valid definition on its branch, else the
 * setting stays as it was and the definition's problems say why. Undefined when nothing would change.
 */
export function finishRunEnvironmentSetUp(
  project: Project,
  definitionProblems: readonly string[],
): ProjectChange<ProjectRunEnvironmentChanged> | undefined {
  return definitionProblems.length === 0
    ? runEnvironmentChange(project, "on", [])
    : runEnvironmentChange(project, project.runEnvironment, definitionProblems);
}

function runEnvironmentChange(
  project: Project,
  runEnvironment: RunEnvironmentSetting,
  setUpProblems: readonly string[],
): ProjectChange<ProjectRunEnvironmentChanged> | undefined {
  const unchanged =
    project.runEnvironment === runEnvironment &&
    setUpProblems.length === project.runEnvironmentSetUpProblems.length &&
    setUpProblems.every((problem, index) => problem === project.runEnvironmentSetUpProblems[index]);
  if (unchanged) return undefined;
  return {
    project: { ...project, runEnvironment, runEnvironmentSetUpProblems: setUpProblems },
    event: new ProjectRunEnvironmentChanged(project.id, runEnvironment, setUpProblems),
  };
}

/** Why a Project can't choose this version, given those installed now; Newest installed always can. */
export function androidVersionProblems(
  androidVersion: string | null,
  installed: readonly string[],
): string[] {
  if (androidVersion === null || installed.includes(androidVersion)) return [];
  if (installed.length === 0) return ["No Android version is installed on this workstation."];
  return [
    `"${androidVersion}" isn't installed on this workstation. Installed: ${installed.join(", ")}.`,
  ];
}

/** Undefined when the Project already has that version, installed or not. */
export function changeAndroidVersion(
  project: Project,
  androidVersion: string | null,
  installed: readonly string[],
): ProjectChange<ProjectAndroidVersionChanged> | undefined {
  if (project.androidVersion === androidVersion) return undefined;
  const problems = androidVersionProblems(androidVersion, installed);
  if (problems.length > 0) throw new ProjectRefused(problems);
  return {
    project: { ...project, androidVersion },
    event: new ProjectAndroidVersionChanged(project.id, androidVersion),
  };
}

/** Undefined when the Project already has that limit. */
export function changeProjectLimit(
  project: Project,
  projectLimit: number,
): ProjectChange<ProjectLimitChanged> | undefined {
  const problem = projectLimitProblem(projectLimit);
  if (problem) throw new ProjectRefused([problem]);
  if (project.projectLimit === projectLimit) return undefined;
  return {
    project: { ...project, projectLimit },
    event: new ProjectLimitChanged(project.id, projectLimit),
  };
}

/** Undefined when the Project already has that name. The mark and the id stay as they are. */
export function renameProject(
  project: Project,
  given: string,
): ProjectChange<ProjectRenamed> | undefined {
  const problem = nameProblem(given);
  if (problem) throw new ProjectRefused([problem]);
  const name = given.trim();
  if (project.name === name) return undefined;
  return { project: { ...project, name }, event: new ProjectRenamed(project.id, name) };
}

/** Undefined when the Project already has that label and colour. */
export function changeMark(
  project: Project,
  given: ProjectMark,
): ProjectChange<ProjectMarkChanged> | undefined {
  const mark = trimmedMark(given);
  const problem = markProblem(mark);
  if (problem) throw new ProjectRefused([problem]);
  if (project.mark.label === mark.label && project.mark.colour === mark.colour) return undefined;
  return { project: { ...project, mark }, event: new ProjectMarkChanged(project.id, mark) };
}

/** Undefined when the Project already holds that version, or has none to remove. */
export function changeImage(
  project: Project,
  key: ProjectImageKey,
  palette: ProjectImagePalette,
  image: ProjectImage | null,
): ProjectChange<ProjectImageChanged> | undefined {
  if (project[key][palette]?.id === image?.id) return undefined;
  return {
    project: { ...project, [key]: { ...project[key], [palette]: image } },
    event: new ProjectImageChanged(project.id, key, palette, image),
  };
}

/**
 * Undefined when it is already the default. That the Pipeline exists is checked by the caller,
 * which can ask the Pipelines.
 */
export function changeDefaultPipeline(
  project: Project,
  defaultPipeline: string,
): ProjectChange<ProjectDefaultPipelineChanged> | undefined {
  if (project.defaultPipeline === defaultPipeline) return undefined;
  return {
    project: { ...project, defaultPipeline },
    event: new ProjectDefaultPipelineChanged(project.id, defaultPipeline),
  };
}

/**
 * A Kind's own default Pipeline; null follows the Project's default Pipeline. Undefined when it is
 * already so. That the Pipeline can run in the Project is checked by the caller.
 */
export function changeKindDefaultPipeline(
  project: Project,
  kind: TaskKind,
  pipelineId: string | null,
): ProjectChange<ProjectKindDefaultPipelineChanged> | undefined {
  if (project.kindDefaultPipelines[kind] === pipelineId) return undefined;
  return {
    project: {
      ...project,
      kindDefaultPipelines: { ...project.kindDefaultPipelines, [kind]: pipelineId },
    },
    event: new ProjectKindDefaultPipelineChanged(project.id, kind, pipelineId),
  };
}

/** One Stage of the Pipeline for publishing a branch, as ticking needs it. */
export interface PublishingStage {
  readonly key: string;
  readonly name: string;
  readonly kind: string;
}

/**
 * The Pipeline for publishing a branch and the Stages unticked by default (spec §2.1.1). `pipeline`
 * is the Pipeline the Project has after the change, with its Stages: another Pipeline resets the
 * ticks to every Stage ticked, then the ticks given in the same change apply. A key that isn't one
 * of its Stages is refused, and so is unticking a Publish Stage; keys of Stages since removed are
 * dropped. Undefined when nothing changes. That the Pipeline can run is checked by the caller.
 */
export function changePipelineForPublishingABranch(
  project: Project,
  change: { readonly pipelineId?: string; readonly untickedStages?: readonly string[] },
  pipeline: { readonly name: string; readonly stages: readonly PublishingStage[] },
): ProjectChange<ProjectPipelineForPublishingABranchChanged> | undefined {
  const before = project.pipelineForPublishingABranch;
  // The built-in Pipeline is stored as null, so naming it again is no change.
  const named = change.pipelineId === PUBLISH_A_BRANCH_PIPELINE ? null : change.pipelineId;
  const pipelineId = named === undefined ? before.pipelineId : named;
  const asked =
    change.untickedStages ?? (pipelineId === before.pipelineId ? before.untickedStages : []);
  const problems: string[] = [];
  if (change.untickedStages !== undefined) {
    for (const key of new Set(change.untickedStages)) {
      const stage = pipeline.stages.find((each) => each.key === key);
      if (!stage) problems.push(`${key} is not a Stage of ${pipeline.name}.`);
      else if (stage.kind === "publish") problems.push("Publish always runs.");
    }
  }
  if (problems.length > 0) throw new ProjectRefused([...new Set(problems)]);
  const unticked = pipeline.stages
    .filter(({ key, kind }) => kind !== "publish" && asked.includes(key))
    .map(({ key }) => key);
  const same =
    pipelineId === before.pipelineId &&
    unticked.length === before.untickedStages.length &&
    unticked.every((key, index) => before.untickedStages[index] === key);
  if (same) return undefined;
  return {
    project: { ...project, pipelineForPublishingABranch: { pipelineId, untickedStages: unticked } },
    event: new ProjectPipelineForPublishingABranchChanged(project.id, pipelineId, unticked),
  };
}

/**
 * The Project's GitHub issue switches. A label set or changed records `by` as who set it, whom the
 * auto-import names as the creator of its Tasks; no label forgets them. Undefined when nothing
 * changed.
 */
export function changeIssueSettings(
  project: Project,
  { autoImportLabel, closeOnDone, commentOnStartAndDone, closeOnDrop }: IssueSettingsChange,
  by: IssueUser,
): ProjectChange<ProjectIssueSettingsChanged> | undefined {
  const before = project.issueSettings;
  const label = autoImportLabel?.trim() || null;
  const autoImportLabelSetBy =
    label === null ? null : label === before.autoImportLabel ? before.autoImportLabelSetBy : by;
  const issueSettings: IssueSettings = {
    autoImportLabel: label,
    autoImportLabelSetBy,
    closeOnDone,
    commentOnStartAndDone,
    closeOnDrop,
  };
  if (
    before.autoImportLabel === label &&
    before.closeOnDone === closeOnDone &&
    before.commentOnStartAndDone === commentOnStartAndDone &&
    before.closeOnDrop === closeOnDrop
  ) {
    return undefined;
  }
  return {
    project: { ...project, issueSettings },
    event: new ProjectIssueSettingsChanged(project.id, issueSettings),
  };
}

/**
 * What the Project does with its failed CI runs. Switching the Tasks on records `by` as who did,
 * whom those Tasks name as their creator, and `at`, before which no failure counts. Refuses Auto
 * mode without the Tasks; undefined when nothing changed.
 */
export function changeCiFailureSettings(
  project: Project,
  change: CiFailureSettingsChange,
  by: IssueUser,
  at: Date,
): ProjectChange<ProjectCiFailureSettingsChanged> | undefined {
  if (change.autoMode && !change.createTasks) {
    throw new ProjectRefused([
      "Auto mode for these Tasks can only be on while failed CI runs create Tasks.",
    ]);
  }
  const ciFailureSettings = changedCiFailureSettings(project.ciFailureSettings, change, by, at);
  return (
    ciFailureSettings && {
      project: { ...project, ciFailureSettings },
      event: new ProjectCiFailureSettingsChanged(project.id, ciFailureSettings),
    }
  );
}

/** How the Project's Shared cache is filled; undefined when nothing changed. */
export function changeSharedCache(
  project: Project,
  setting: SharedCacheSetting,
): ProjectChange<ProjectSharedCacheChanged> | undefined {
  const sharedCache = changedSharedCacheSetting(project, setting);
  return (
    sharedCache && {
      project: { ...project, sharedCache },
      event: new ProjectSharedCacheChanged(project.id, sharedCache),
    }
  );
}

/**
 * The Project's feature switches after `changes` (project-features.ts' rules), announced with every
 * feature as it reads after. Undefined when no switch changed.
 */
export function changeFeatures(
  project: Project,
  changes: ProjectFeatureSwitches,
): ProjectChange<ProjectFeaturesChanged> | undefined {
  const features = changedFeatureSwitches(project, project.name, changes);
  if (sameFeatureSwitches(features, project.features)) return undefined;
  const changed = { ...project, features };
  return {
    project: changed,
    event: new ProjectFeaturesChanged(project.id, featureStatesOf(changed)),
  };
}

/**
 * Saves the Project page's Engine block (spec §5.4.5, "The API"): each level sent replaces the
 * Project's, each left out stays. Refused for a force without a default engine type and for a
 * person named twice or by no Role key; a person with nothing set on any type isn't kept. Clearing
 * the default clears the force; a default changed to another type keeps the force on with what the
 * new type doesn't offer, among `offers`, back to "Engine's default". That the engines are listed
 * and offer what is set is checked by the caller (`projectEngineProblems`); that a Role is filled
 * under a person's key is not, since People reads these levels and not the other way round. The
 * Stand-in Engine list sent replaces the Project's whole; turned off, its engines are kept as sent
 * (spec §5.4.6, "A Project's own list"). Undefined when nothing changes.
 */
export function changeProjectEngine(
  project: Project,
  change: ProjectEngineChange,
  offers: EngineTypeOffers,
): ProjectChange<ProjectEngineChanged> | undefined {
  const stored = project.engine;
  const projectDefault = change.default === undefined ? stored.default : change.default;
  let force = change.force === undefined ? stored.force : change.force;
  if (projectDefault === null) {
    if (change.force !== undefined && change.force !== null) {
      throw new ProjectRefused(["Pick an engine type first."]);
    }
    force = null;
  } else if (
    change.force === undefined &&
    force !== null &&
    projectDefault.engineType !== stored.default?.engineType
  ) {
    force = forceOfferedBy(force, projectDefault.engineType, offers);
  }
  const people = change.people === undefined ? stored.people : keptPeople(change.people);
  return engineChange(project, { ...stored, default: projectDefault, force, people });
}

/**
 * The Project's own Stand-in Engine list turned on or off, its engines kept (spec §5.4.6, "A
 * Project's own list"). Undefined when it already is so.
 */
export function useOwnStandIns(
  project: Project,
  useOwnList: boolean,
): ProjectChange<ProjectEngineChanged> | undefined {
  const { standIns } = project.engine;
  return engineChange(project, { ...project.engine, standIns: { ...standIns, useOwnList } });
}

/**
 * `engineId` placed right after `after` on the Project's own list as stored, or first with null;
 * one listed already moves there. Refused when `after` isn't on the list, which another change
 * meanwhile may have made so.
 */
export function placeStandIn(
  project: Project,
  engineId: string,
  after: string | null,
): ProjectChange<ProjectEngineChanged> | undefined {
  const { standIns } = project.engine;
  const engineIds = standInListWithPlaced(standIns.engineIds, engineId, after);
  if (engineIds === undefined) {
    throw new ProjectRefused([
      "The Stand-in Engines changed meanwhile: place the engine after one of the list, or first.",
    ]);
  }
  return engineChange(project, { ...project.engine, standIns: { ...standIns, engineIds } });
}

/** `engineId` taken off the Project's own list; undefined when it isn't on it. */
export function removeStandIn(
  project: Project,
  engineId: string,
): ProjectChange<ProjectEngineChanged> | undefined {
  const { standIns } = project.engine;
  return engineChange(project, {
    ...project.engine,
    standIns: { ...standIns, engineIds: standIns.engineIds.filter((each) => each !== engineId) },
  });
}

/** The people sent, without those that set nothing; refused for a person named twice or by none. */
function keptPeople(people: readonly ProjectEnginePerson[]): readonly ProjectEnginePerson[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const { roleKey } of people) {
    if (roleKey.trim() === "") {
      problems.push("Each person's setting names its person.");
    } else if (seen.has(roleKey)) {
      problems.push(`"${roleKey}" is named twice.`);
    }
    seen.add(roleKey);
  }
  if (problems.length > 0) throw new ProjectRefused([...new Set(problems)]);
  return people.filter(({ engineSettings }) =>
    Object.values(engineSettings).some(
      (setting) => setting.model !== null || setting.effort !== null,
    ),
  );
}

function engineChange(
  project: Project,
  engine: ProjectEngine,
): ProjectChange<ProjectEngineChanged> | undefined {
  if (sameProjectEngine(project.engine, engine)) return undefined;
  return { project: { ...project, engine }, event: new ProjectEngineChanged(project.id, engine) };
}

/** Undefined when the Project already does, or doesn't, use its own skills. */
export function changeUseProjectSkills(
  project: Project,
  useProjectSkills: boolean,
): ProjectChange<ProjectUseProjectSkillsChanged> | undefined {
  if (project.useProjectSkills === useProjectSkills) return undefined;
  return {
    project: { ...project, useProjectSkills },
    event: new ProjectUseProjectSkillsChanged(project.id, useProjectSkills),
  };
}

/** Undefined when the repository's skill of this key is already on, or off. */
export function changeProjectSkillUse(
  project: Project,
  key: string,
  use: boolean,
): ProjectChange<ProjectSkillUseChanged> | undefined {
  if (project.projectSkillsOff.includes(key) !== use) return undefined;
  const projectSkillsOff = use
    ? project.projectSkillsOff.filter((offKey) => offKey !== key)
    : [...project.projectSkillsOff, key];
  return {
    project: { ...project, projectSkillsOff },
    event: new ProjectSkillUseChanged(project.id, key, use),
  };
}
