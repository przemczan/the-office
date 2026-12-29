import type { Project, Role, ShelfTool, ShelfToolVersion } from "@the-office/contracts";
import { NEVER_EVERYWHERE } from "../../shell/authority.fixtures.ts";
import { PIPELINE_FOR_PUBLISHING_A_BRANCH } from "../../shell/pipelines/publishing-a-branch.fixtures.ts";

export const TOOL_ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";

export const TOOL: ShelfTool = {
  id: TOOL_ID,
  name: "Tip splitter",
  whatItDoes: "Splits a bill.",
  icon: "receipt",
  colour: "teal",
  state: "on",
  versionInUse: 1,
  waitingVersion: null,
  backgroundState: "off",
  background: null,
  schedule: null,
  switchedOff: null,
  access: [],
  sites: null,
  secrets: [],
  tokenLimit: null,
  versions: [],
};

export function toolVersion(number: number, dataFormat = 1): ShelfToolVersion {
  return {
    number,
    changed: `Change ${number}`,
    filesChanged: 1,
    madeBy: "Ada",
    madeAt: "2026-12-20T10:00:00.000Z",
    madeFrom: number === 1 ? null : number - 1,
    thread: null,
    files: 3,
    bytes: 2048,
    dataFormat,
    asksFor: [],
    sites: null,
    secrets: [],
    backgroundEvents: [],
    suggestedSchedule: null,
    waitsFor: [],
    givenByItsMakers: { access: [], sites: [] },
  };
}

/** Projects whose ids are their names. */
export function projectsNamed(...names: readonly string[]): Project[] {
  return names.map((name) => ({ ...PROJECT, id: name, name }));
}

const PROJECT: Omit<Project, "id" | "name"> = {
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

/** The CTO, Andy, as the list of Roles names them. */
export const CTO_ROLE: Role = {
  key: "cto",
  card: {
    name: "Andy",
    title: "CTO",
    responsibilities: "",
    instructions: "",
    engineId: null,
    engineSettings: {},
    capabilities: {
      sharedMemory: false,
      chat: true,
      consultant: false,
      runEnvironment: false,
    },
    permissionProfile: { edit: false, run: "read-only-git", web: false, mcpTools: {} },
    hardSwitches: {
      runInstalls: { kind: "ask-me" },
      publishOutsideThePipeline: { kind: "ask-me" },
      changeRoles: { kind: "never" },
      changeProjectSettings: { kind: "never" },
    },
    authority: {},
    taskLimit: 1,
    sessionDefault: "context-policy",
    skills: [],
  },
  presetAuthority: NEVER_EVERYWHERE,
  cardVersion: 1,
  hiredAt: "2026-11-01T10:00:00.000Z",
  cardSavedAt: "2026-11-01T10:00:00.000Z",
  letGoAt: null,
  avatar: null,
  builtIn: false,
  askingYouUntilHired: [],
  mcpServers: [],
};
