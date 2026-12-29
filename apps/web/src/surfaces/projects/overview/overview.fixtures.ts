import type {
  CiRun,
  Idea,
  Initiative,
  NamedGitStateOperation,
  Project,
  ProjectSettingChange,
  PullRequest,
  TaskSummary,
  TestInstance,
} from "@the-office/contracts";
import { PIPELINE_FOR_PUBLISHING_A_BRANCH } from "../../../shell/pipelines/publishing-a-branch.fixtures.ts";

// Records of the Shop Project as the Overview's tests read them.

export const NOW = new Date("2026-11-20T12:00:00.000Z");

export const PROJECT: Project = {
  id: "shop",
  name: "Shop",
  path: "/projects/shop",
  baseBranch: "main",
  mark: { label: "SH", colour: "teal" },
  installCommand: "npm ci",
  commands: [],
  installInputs: [],
  publishingMode: "merge",
  defaultPipeline: "full",
  icon: { light: null, dark: null },
  logo: { light: null, dark: null },
  repositoryUrl: null,
  beforePublishingCommand: "",
  afterPublishingCommand: "",
  deleteMergedBranches: false,
  askWhenNotReportedMet: true,
  environment: { set: [], unset: [], prependPath: [] },
  useProjectSkills: true,
  projectSkillsOff: [],
  engine: {
    default: null,
    force: null,
    people: [],
    standIns: { useOwnList: false, engineIds: [] },
  },
  runEnvironment: "on",
  features: {
    "connected-devices": true,
    "test-targets": true,
    "github-issues": true,
    "run-environment": true,
    actions: true,
  },
  androidVersion: null,
  projectLimit: 2,
  addedAt: "2026-11-01T10:00:00.000Z",
  codeHost: "GitHub",
  kindDefaultPipelines: { feature: null, bug: null, chore: null },
  defaultPipelineOfKind: { feature: "full", bug: "full", chore: "full" },
  pipelineForPublishingABranch: PIPELINE_FOR_PUBLISHING_A_BRANCH,
  projectSpace: null,
  issueSettings: {
    autoImportLabel: null,
    closeOnDone: true,
    commentOnStartAndDone: false,
    closeOnDrop: false,
  },
  ciFailureSettings: { createTasks: false, autoMode: false },
};

/** A record's id as the contracts take one, the `n`th. */
export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

/** "2026-11-20T12:00:00.000Z" less `hours`. */
export function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * 60 * 60_000).toISOString();
}

/** A change to one of the Shop Project's settings, by the user Ann Lee unless `fields` says. */
export function aSettingChange(
  id: string,
  fields: Partial<ProjectSettingChange> = {},
): ProjectSettingChange {
  return {
    id,
    setting: "commands",
    summary: "changed Commands",
    by: { kind: "user", user: { userId: uuid(90), name: "Ann Lee" } },
    at: hoursAgo(1),
    ...fields,
  };
}

export function aGitOperation(
  id: string,
  fields: Partial<NamedGitStateOperation> = {},
): NamedGitStateOperation {
  return {
    id,
    projectId: PROJECT.id,
    taskId: null,
    operation: "fast-forward-branch",
    folder: null,
    branch: "main",
    why: "The base branch is behind origin.",
    madeBy: { kind: "person", roleKey: "devops" },
    askedBy: null,
    allowedBy: null,
    before: { head: "a".repeat(40), branch: "main" },
    after: { head: "b".repeat(40), branch: "main" },
    outcome: "done",
    detail: null,
    startedAt: hoursAgo(1),
    endedAt: hoursAgo(1),
    madeByName: null,
    askedByName: null,
    allowedByName: null,
    ...fields,
  };
}

export function aTask(id: string, fields: Partial<TaskSummary> = {}): TaskSummary {
  return {
    id,
    title: `Task ${id}`,
    projectId: PROJECT.id,
    priority: "normal",
    tags: [],
    state: "backlog",
    pausedBy: null,
    engineStandIns: [],
    resumesAt: null,
    autoMode: false,
    ownAutoMode: null,
    autoModeFrom: "none",
    initiativePlanningThreadId: null,
    markedPlanned: false,
    hasPlanningThread: false,
    planConfirmed: false,
    filesToChange: [],
    estimatedTokens: null,
    definitionOfDoneConfirmed: false,
    commitMessagePublishedAt: null,
    pipelineId: "full",
    blockedBy: [],
    originIdeaId: null,
    engineOverride: null,
    initiativeEngineOverride: null,
    peopleEngineSettings: [],
    initiativeId: null,
    madeFor: null,
    resolvesTaskId: null,
    targetBranch: null,
    publishBranch: null,
    routineRun: null,
    fromTry: null,
    projectMoves: [],
    createdBy: { kind: "user", user: null },
    createdAt: "2026-11-01T10:00:00.000Z",
    archivedAt: null,
    endedAt: null,
    pullRequestEnd: null,
    kind: "feature",
    causedBy: null,
    foundInVersion: null,
    foundWhileWorkingOn: null,
    dropReason: null,
    ...fields,
  };
}

export function anIdea(id: string, fields: Partial<Idea> = {}): Idea {
  return {
    id,
    title: `Idea ${id}`,
    notes: "",
    projectId: PROJECT.id,
    state: "new",
    taskId: null,
    initiativeId: null,
    foundWhileWorkingOn: null,
    capturedBy: { kind: "user", user: null },
    capturedAt: hoursAgo(1),
    droppedAt: null,
    ...fields,
  };
}

export function anInitiative(id: string, fields: Partial<Initiative> = {}): Initiative {
  return {
    id,
    name: `Initiative ${id}`,
    outcome: "",
    state: "active",
    originIdeaId: null,
    projectIds: [PROJECT.id],
    createdBy: { kind: "user", user: null },
    createdAt: "2026-11-01T10:00:00.000Z",
    endedAt: null,
    archivedAt: null,
    pausedAt: null,
    planningThreadId: null,
    autoMode: false,
    pipelines: [],
    engineOverride: null,
    shortName: null,
    branches: [],
    ...fields,
  };
}

export function aCiRun(id: number, fields: Partial<CiRun> = {}): CiRun {
  return {
    id,
    projectId: PROJECT.id,
    number: id,
    attempt: 1,
    workflow: "CI",
    title: `Run ${id}`,
    trigger: "push",
    branch: PROJECT.baseBranch,
    commit: "0123456789abcdef0123456789abcdef01234567",
    status: "succeeded",
    startedAt: hoursAgo(2),
    updatedAt: hoursAgo(2),
    url: `https://github.com/acme/shop/actions/runs/${id}`,
    taskId: null,
    failure: null,
    ...fields,
  };
}

export function aPullRequest(number: number, fields: Partial<PullRequest> = {}): PullRequest {
  return {
    id: uuid(1000 + number),
    projectId: PROJECT.id,
    taskId: "11111111-1111-4111-8111-111111111111",
    number,
    url: `https://github.com/acme/shop/pull/${number}`,
    title: `Pull request ${number}`,
    branch: `office/${number}`,
    baseBranch: PROJECT.baseBranch,
    openedAt: hoursAgo(3),
    checks: "passing",
    mergeable: "yes",
    checkedAt: hoursAgo(1),
    stale: false,
    ...fields,
  };
}

export function anInstance(id: string, fields: Partial<TestInstance> = {}): TestInstance {
  return {
    id,
    initiativeId: null,
    projectId: PROJECT.id,
    branch: "main",
    targetKey: "web",
    targetName: "Web app",
    kind: "hosted",
    state: "running",
    commit: null,
    port: 4500,
    failedReason: null,
    launchedBy: { kind: "user", user: null },
    launchedAt: hoursAgo(1),
    runningAt: hoursAgo(1),
    endedAt: null,
    files: [],
    filesRemoved: false,
    removedAt: null,
    runAs: null,
    device: null,
    buildInstanceId: null,
    builtFor: null,
    ...fields,
  };
}
