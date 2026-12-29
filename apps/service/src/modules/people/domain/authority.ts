import {
  ALLOWED,
  ASK_ME,
  consult,
  HARD_SWITCH_KEYS,
  hardSwitchInEffect,
  NEVER,
  type HardSwitches,
  type HardSwitchKey,
  type HardSwitchValue,
} from "./hard-switches.js";
import {
  CARETAKER,
  CTO,
  DEVELOPER,
  DEVOPS,
  OFFICE_MANAGER,
  PLANNER,
  REVIEWER,
} from "./known-roles.js";

/** Spec §6 › Authority's groups and single tools, in the Role card's order. */
export const AUTHORITY_GROUPS = [
  "taskRecords",
  "movingWork",
  "experiments",
  "publishBranch",
  "gatesAndRuns",
  "continueAtGateOnOwnWork",
  "branchesAndWorktrees",
  "discardUncommittedChanges",
  "initiativeRecords",
  "runningAnInitiative",
  "roadmaps",
  "ideas",
  "captureIdea",
  "changeProjectSettings",
  "publishingSettings",
  "projectSettings",
  "projectUpkeep",
  "routines",
  "secretValues",
  "changeRoles",
  "memoryAndAvatar",
  "skills",
  "mcpServers",
  "pipelinesAndStageTemplates",
  "promptTemplates",
  "officeSettings",
  "postLinkCard",
  "showOfficeStatus",
  "testInstances",
  "projectDevices",
  "androidEmulators",
  "readThePage",
  "operateThePage",
  "readFiles",
  "writeFiles",
  "lookAtApps",
  "operateApps",
  "anyCommand",
  "proposeCommandsAndNotes",
  "lookAtTools",
  "makeAndChangeTools",
  "switchOffAndRemoveTools",
  "giveToolsAccess",
  "fireAlarm",
  "checks",
  "updatesAndRestarts",
  "workstationCommands",
  "runInstalls",
  "publishOutsideThePipeline",
  "approveHeldCallsAndApplyProposals",
] as const;
export type AuthorityGroup = (typeof AUTHORITY_GROUPS)[number];

/**
 * The rows of an earlier release's catalog that no longer are (spec 5.4.1, "Per-kind Proposal
 * tools fold in"): a stored card may still hold them, and none is read.
 */
export const RETIRED_AUTHORITY_GROUPS = [
  "proposeProjectCommands",
  "proposeTestTargets",
  "proposeActions",
] as const;

/** `authority` as the catalog reads it: a row that no longer is one, from a card saved before, left out. */
export function withoutRetiredRows<Rows extends object>(authority: Rows): Rows {
  return Object.fromEntries(
    Object.entries(authority).filter(([key]) => isAuthorityGroup(key)),
  ) as Rows;
}

/** Whether `key` is a group of the catalog, as the Office tools of other modules name theirs. */
export function isAuthorityGroup(key: string): key is AuthorityGroup {
  return (AUTHORITY_GROUPS as readonly string[]).includes(key);
}

/** A Hard switch's values, and Proposal: the person drafts it and the user applies it. */
export type AuthorityValue = HardSwitchValue | { readonly kind: "proposal" };
export type AuthorityValueKind = AuthorityValue["kind"];

/** A record row's value on the person's own records and on others'. */
export interface OwnAndOthers {
  readonly kind: "own-and-others";
  readonly own: AuthorityValue;
  readonly others: AuthorityValue;
}

/**
 * Write files' value in the work's places and elsewhere (spec §6 › The Files space by Agents): the
 * row's one setting, both halves alike included.
 */
export interface PlacesAndElsewhere {
  readonly kind: "places-and-elsewhere";
  readonly places: AuthorityValue;
  readonly elsewhere: AuthorityValue;
}

export type AuthoritySetting = AuthorityValue | OwnAndOthers | PlacesAndElsewhere;

/** The rows whose setting is always a value in the work's places and one elsewhere. */
export const PLACES_AND_ELSEWHERE_GROUPS = [
  "writeFiles",
] as const satisfies readonly AuthorityGroup[];

export function isPlacesAndElsewhereGroup(group: AuthorityGroup): boolean {
  return (PLACES_AND_ELSEWHERE_GROUPS as readonly AuthorityGroup[]).includes(group);
}

export function placesAndElsewhere(
  places: AuthorityValue,
  elsewhere: AuthorityValue,
): PlacesAndElsewhere {
  return { kind: "places-and-elsewhere", places, elsewhere };
}

/** The rows a card sets; a row left out is at the preset's default. */
export type Authority = Partial<Readonly<Record<AuthorityGroup, AuthoritySetting>>>;

/** Every row's setting, the preset's defaults filled in. */
export type AuthorityInEffect = Readonly<Record<AuthorityGroup, AuthoritySetting>>;

export const PROPOSAL: AuthorityValue = { kind: "proposal" };

/**
 * Why a row takes only some values (spec §6): the trust anchor, or The user's alone for Publishing
 * settings, each Proposal, Ask me or Never only; or destructive, Ask me or Never only, as discarding
 * loses work nothing else keeps and the approval in the moment is the confirmation.
 */
export type AuthorityCap = "trust-anchor" | "users-alone" | "destructive";

export interface AuthorityRow {
  readonly group: AuthorityGroup;
  readonly label: string;
  /** What the row holds, in plain words, shown beside its name (spec §6 › Tool areas). */
  readonly description: string;
  readonly cap: AuthorityCap | null;
  /** Work, Initiatives and Ideas records: it may take an own and an others' value. */
  readonly ownAndOthers: boolean;
  /** Write files: it always takes a value in the work's places and one elsewhere. */
  readonly placesAndElsewhere: boolean;
  /** The Agent follows it in plain words; no Office tool can draft it, so it takes no Proposal. */
  readonly followed: boolean;
  /** The Office tool that enforces a followed group all the same. */
  readonly enforcedOn: string | null;
  /**
   * The only values a row takes when it isn't the whole set: Allowed or Never for a single tool that
   * runs at once; every value but Proposal for a row whose tools act on state that moves, so no
   * Proposal applied later acts on what is there then; Proposal or Never for a row whose tools only
   * draft; null for every other row.
   */
  readonly onlyValues: readonly AuthorityValueKind[] | null;
}

export interface AuthorityArea {
  /** Null for the followed groups and the row in no area, shown last. */
  readonly label: string | null;
  /** What the area covers, in plain words. */
  readonly description: string;
  readonly rows: readonly AuthorityRow[];
}

function row(
  group: AuthorityGroup,
  label: string,
  {
    description,
    cap = null,
    ownAndOthers = false,
    onlyValues = null,
  }: {
    description: string;
    cap?: AuthorityCap | null;
    ownAndOthers?: boolean;
    onlyValues?: readonly AuthorityValueKind[] | null;
  },
): AuthorityRow {
  return {
    group,
    label,
    description,
    cap,
    ownAndOthers,
    placesAndElsewhere: isPlacesAndElsewhereGroup(group),
    followed: false,
    enforcedOn: null,
    onlyValues,
  };
}

/** A single tool that runs at once or is not offered. */
const ALLOWED_OR_NEVER: readonly AuthorityValueKind[] = ["allowed", "never"];

/** A row whose tools act on state that moves: every value but Proposal. */
const NO_PROPOSAL: readonly AuthorityValueKind[] = ["allowed", "consult", "ask-me", "never"];

/** A row whose tools only draft what the user applies, on every card, the Caretaker's included. */
const PROPOSAL_OR_NEVER: readonly AuthorityValueKind[] = ["proposal", "never"];

/** The Role card's Authority section (spec §6 › Tool areas), in its order. */
export const AUTHORITY_AREAS: readonly AuthorityArea[] = [
  {
    label: "Work",
    description: "Tasks: their records, moving them along and Gates, and Experiments.",
    rows: [
      row("taskRecords", "Task records", {
        description:
          "Creating and changing Tasks (title, Description, kind, priority, Plan, Definition of Done, commit message and links), and dropping, archiving and restoring them.",
        ownAndOthers: true,
      }),
      row("movingWork", "Moving work", {
        description:
          "Starting, pausing, stopping, parking and queueing Tasks, placing them on the board, confirming their Plan and Definition of Done, choosing their Pipeline and engine, saved views, and starting and stopping Experiments.",
      }),
      row("experiments", "Experiments", {
        description:
          "Setting up, changing, copying and removing Experiments. A Draft runs nothing and spends nothing; the final check is the user's.",
        ownAndOthers: true,
      }),
      row("publishBranch", "Publish a branch", {
        description:
          "Publishing a branch of a Project that no Task of the Project's own Pipeline carries: opening a pull request or merging it.",
      }),
      row("gatesAndRuns", "Gates and runs", {
        description:
          "Continuing at a Gate on others' work, sending back and dropping at a Gate, restarting from a Stage, starting over and reopening a Dropped Task.",
      }),
      row("continueAtGateOnOwnWork", "Continue at a Gate on own work", {
        description: "Continuing at a Gate on a Task the person created or worked a Stage of.",
        cap: "trust-anchor",
      }),
      row("branchesAndWorktrees", "Branches and worktrees", {
        description:
          "Releasing a Task's worktree, fast-forwarding a branch and detaching The Office's own clone (release_worktree, fast_forward_branch, detach_office_clone), never losing uncommitted work.",
        onlyValues: NO_PROPOSAL,
      }),
      row("discardUncommittedChanges", "Discard uncommitted changes", {
        description:
          "Discarding the uncommitted changes in a Task's worktree or in The Office's own clone (discard_task_changes, discard_clone_changes).",
        cap: "destructive",
      }),
    ],
  },
  {
    label: "Initiatives",
    description: "Initiatives: their records and running them.",
    rows: [
      row("initiativeRecords", "Initiative records", {
        description:
          "Creating and changing Initiatives (their Tasks and what each waits for, Pipeline, engine, outcome and Short name), and dropping, archiving and restoring them.",
        ownAndOthers: true,
      }),
      row("runningAnInitiative", "Running an Initiative", {
        description:
          "Confirming an Initiative, starting its Ready Tasks, sending it back to Shaping, pausing and resuming it.",
      }),
      row("roadmaps", "Roadmaps", {
        description:
          "Creating, changing, archiving and restoring Roadmaps, and adding Ideas and Initiatives to them and taking them out (create_roadmap, change_roadmap, archive_roadmap, restore_roadmap, add_to_roadmap, take_out_of_roadmap).",
        ownAndOthers: true,
      }),
    ],
  },
  {
    label: "Ideas",
    description: "Capturing and handling Ideas.",
    rows: [
      row("ideas", "Ideas", {
        description:
          "Editing Ideas, shaping one into a Task or an Initiative, planning one as a Task, and dropping and restoring them.",
        ownAndOthers: true,
      }),
      row("captureIdea", "capture_idea", { description: "Capturing an Idea from a Thread." }),
    ],
  },
  {
    label: "Projects and settings",
    description: "A Project's settings, publishing, upkeep, Routines and Secret values.",
    rows: [
      row("changeProjectSettings", "Change Project settings", {
        description:
          "Changing a Project's settings through change_project_settings: commands, environment, test targets, Actions and the run environment.",
      }),
      row("publishingSettings", "Publishing settings", {
        description:
          "How a Project publishes: the Publishing mode, Before and After publishing, Delete branches once merged, Ask when the Definition of Done isn't reported met, GitHub issues write-back and Actions that leave the workstation.",
        cap: "users-alone",
      }),
      row("projectSettings", "Project settings", {
        description:
          "A Project's other settings: Project limit, mark, features, skills, Icon and Logo, Engine, Default Pipeline, Project Pipelines, Server values that aren't secret, onboarding and setting up its run environment.",
      }),
      row("projectUpkeep", "Project upkeep", {
        description:
          "Looking after a Project: fetching the base branch, importing GitHub issues, closing a pull request, re-running CI and starting a Workflow.",
      }),
      row("routines", "Routines", {
        description:
          "Adding, changing, switching on and off and removing a Project's Routines. Confirming one is the user's.",
      }),
      row("secretValues", "Secret values", {
        description:
          "Setting the values of a Project's Secret variables and of an MCP server's secret Server values.",
        cap: "trust-anchor",
      }),
    ],
  },
  {
    label: "People and Roles",
    description: "Hiring and changing Roles, and each person's Memory and Avatar.",
    rows: [
      row("changeRoles", "Change Roles", {
        description:
          "Hiring, changing a Role card (its Authority, profile, capabilities and MCP tool settings included), letting a Role go and hiring one back.",
        cap: "trust-anchor",
      }),
      row("memoryAndAvatar", "Memory and Avatar", {
        description: "Deleting a person's Memory notes, and setting or removing their Avatar.",
      }),
    ],
  },
  {
    label: "Library",
    description:
      "The library in Settings: skills, MCP servers, Pipelines, Stage templates and Prompt templates.",
    rows: [
      row("skills", "Skills", {
        description:
          "Writing, installing, editing, updating and deleting skills in the library, turning them on or off and giving them to Roles.",
      }),
      row("mcpServers", "MCP servers", {
        description:
          "Adding, changing, turning on or off and removing MCP servers in the library, and giving them to Roles.",
      }),
      row("pipelinesAndStageTemplates", "Pipelines and Stage templates", {
        description:
          "Adding, copying, changing and deleting Pipelines and Stage templates in the library, and applying a Stage template to its linked Stages.",
      }),
      row("promptTemplates", "Prompt templates", {
        description: "Saving and resetting Prompt templates.",
      }),
    ],
  },
  {
    label: "Office settings",
    description:
      "The Office's own settings, and the tools that post link cards and show its status.",
    rows: [
      row("officeSettings", "Office settings", {
        description:
          "The Office's own settings that aren't credentials: limits, Office instructions, duty holders, Archive period, Drop reasons, engines, usage and telemetry.",
      }),
      row("postLinkCard", "post_link_card", {
        description: "Posting a link card in a Thread.",
        onlyValues: ALLOWED_OR_NEVER,
      }),
      row("showOfficeStatus", "show_office_status", {
        description: "Showing The Office's status in a Thread.",
        onlyValues: ALLOWED_OR_NEVER,
      }),
    ],
  },
  {
    label: "Test instances and devices",
    description: "Test instances, Project devices and Android emulators.",
    rows: [
      row("testInstances", "Test instances", {
        description:
          "Launching, opening and stopping test instances of a Task's, an Initiative's or a branch's work, and a built file's link.",
      }),
      row("projectDevices", "Project devices", {
        description: "Lending a Project device to a Task.",
      }),
      row("androidEmulators", "Android emulators", {
        description:
          "In a Stage, starting an Android emulator for its Task, shutting it down, and taking screenshots and recordings of it.",
      }),
    ],
  },
  {
    label: "Page bridge",
    description: "What a person does on the tab the user shares with their Thread.",
    rows: [
      row("readThePage", "Read the page", {
        description:
          "Reading the shared tab: its DOM, console, network requests, performance and app state.",
        onlyValues: ALLOWED_OR_NEVER,
      }),
      row("operateThePage", "Operate the page", {
        description: "Clicking, typing and running script on the shared tab.",
        onlyValues: ALLOWED_OR_NEVER,
      }),
    ],
  },
  {
    label: "Files space",
    description: "Reading and writing the Files spaces' folders and files.",
    rows: [
      row("readFiles", "Read files", {
        description:
          "Listing a folder and the bin, searching by name, reading a file, copying into a Task's worktree, and a Rescan.",
        onlyValues: NO_PROPOSAL,
      }),
      row("writeFiles", "Write files", {
        description:
          "Writing, saving from the worktree, making a folder, moving, renaming, copying, deleting into the bin, restoring from it, and renaming a Files space.",
      }),
    ],
  },
  {
    label: "Installed apps",
    description: "The Projects' apps on the user's Servers.",
    rows: [
      row("lookAtApps", "Look at apps", {
        description:
          "Listing the Installed apps the person may see, reading one with its Notes, and running its Status and Logs, as far as the app's own permissions allow.",
        onlyValues: NO_PROPOSAL,
      }),
      row("operateApps", "Operate apps", {
        description:
          "Restarting, backing up and updating an Installed app, as far as the app's own permissions allow.",
        onlyValues: NO_PROPOSAL,
      }),
      row("anyCommand", "Any command", {
        description:
          "Running any command on an Installed app's Server, as root, where you turned Full access on for the app.",
        onlyValues: NO_PROPOSAL,
      }),
      row("proposeCommandsAndNotes", "Propose commands and Notes", {
        description:
          "Drafting an Installed app's Notes, and its commands in a chat you opened for that app (propose_installed_app_notes, propose_installed_app_commands). You apply them.",
        onlyValues: PROPOSAL_OR_NEVER,
      }),
    ],
  },
  {
    label: "Tool shelf",
    description: "The small tools Agents build for you.",
    rows: [
      row("lookAtTools", "Look at tools", {
        description:
          "Listing the tools on the Tool shelf, and reading one with its versions, its files and the guide to building one.",
        onlyValues: NO_PROPOSAL,
      }),
      row("makeAndChangeTools", "Make and change tools", {
        description:
          "Making a tool, changing its files, its name, icon and What it does, and going back to an earlier version.",
        onlyValues: NO_PROPOSAL,
      }),
      row("switchOffAndRemoveTools", "Switch off and remove tools", {
        description:
          "Switching a tool off, removing it from the shelf and restoring a removed one.",
        onlyValues: NO_PROPOSAL,
      }),
      row("giveToolsAccess", "Give tools access", {
        description:
          "Gives a tool what this person's own card allows, never one they made. Only you set this, by hand on the card.",
        onlyValues: ALLOWED_OR_NEVER,
      }),
    ],
  },
  {
    label: "Operations",
    description: "The fire alarm, checks, and updates and restarts of The Office.",
    rows: [
      row("fireAlarm", "Fire alarm", {
        description:
          "Sounding the fire alarm, which stops all running work. Only the user eases it.",
      }),
      row("checks", "Checks", {
        description:
          "Checking for updates, GitHub's permissions and Grafana, and starting the bundled Grafana again.",
      }),
      row("updatesAndRestarts", "Updates and restarts", {
        description: "Scheduling or cancelling an Office update or restart.",
      }),
      row("workstationCommands", "Workstation commands", {
        description:
          "Installs outside the worktree done through The Office: run_workstation_command runs one shell command on the workstation to repair a Project's environment. Run installs rules the Agent's own shell.",
        onlyValues: NO_PROPOSAL,
      }),
    ],
  },
  {
    label: null,
    description: "The groups the Agent follows, and the row in no area.",
    rows: [
      {
        ...row("runInstalls", "Run installs", {
          description:
            "Installs that change the machine outside the worktree. The Agent follows it; The Office enforces it on run_environment_check.",
        }),
        followed: true,
        enforcedOn: "run_environment_check",
      },
      {
        ...row("publishOutsideThePipeline", "Publish outside the Pipeline", {
          description:
            "Pushing, opening a pull request, releasing or deploying outside a Publish Stage. The Agent follows it.",
        }),
        followed: true,
      },
      row("approveHeldCallsAndApplyProposals", "Approve held calls and apply Proposals", {
        description: "Answering an approval for the user, and applying or declining a Proposal.",
        cap: "trust-anchor",
      }),
    ],
  },
];

const ROWS: ReadonlyMap<AuthorityGroup, AuthorityRow> = new Map(
  AUTHORITY_AREAS.flatMap((area) => area.rows.map((each) => [each.group, each] as const)),
);

export function authorityRow(group: AuthorityGroup): AuthorityRow {
  const found = ROWS.get(group);
  if (!found) throw new Error(`No Authority row for ${group}.`);
  return found;
}

/**
 * What a row's value is held to, so a card edited by hand past the Role card's own checks still
 * holds the call: on a capped row (the trust anchor, Users alone) Allowed and Consult read as Ask
 * me, and on the destructive one Proposal too; on a row whose values have no Proposal, a Proposal
 * reads as Ask me, so none is ever drafted, and on a row that only drafts every value but Never reads
 * as Proposal. No cap holds the Caretaker, whose Discard uncommitted
 * changes still takes no Proposal.
 */
export function heldToCap(
  roleKey: string,
  group: AuthorityGroup,
  value: AuthorityValue,
): AuthorityValue {
  const { cap, onlyValues } = authorityRow(group);
  if (value.kind === "proposal" && onlyValues && !onlyValues.includes("proposal")) return ASK_ME;
  if (onlyValues === PROPOSAL_OR_NEVER) return value.kind === "never" ? NEVER : PROPOSAL;
  if (cap === null) return value;
  if (roleKey === CARETAKER) {
    return cap === "destructive" && value.kind === "proposal" ? ASK_ME : value;
  }
  if (value.kind === "allowed" || value.kind === "consult") return ASK_ME;
  return cap === "destructive" && value.kind === "proposal" ? ASK_ME : value;
}

const ALL_VALUE_KINDS: readonly AuthorityValueKind[] = [
  "allowed",
  "consult",
  "ask-me",
  "proposal",
  "never",
];

const valuesBut = (left: AuthorityValueKind): readonly AuthorityValueKind[] =>
  ALL_VALUE_KINDS.filter((kind) => kind !== left);

/**
 * The values a row takes on the Role's card (undefined for a Role yet to be hired), in the select's
 * order. No cap holds the Caretaker: its rows leave out only a value that would mean nothing there.
 * A Proposal to discard, applied days later, would discard what is there then, and an approval is
 * given at once or left to the user.
 */
export function valuesTakenBy(
  roleKey: string | undefined,
  group: AuthorityGroup,
): readonly AuthorityValueKind[] {
  const { cap, followed, onlyValues } = authorityRow(group);
  if (onlyValues) return onlyValues;
  if (roleKey === CARETAKER && cap) {
    if (cap === "destructive") return valuesBut("proposal");
    return group === "approveHeldCallsAndApplyProposals" ? valuesBut("consult") : ALL_VALUE_KINDS;
  }
  if (cap === "destructive") return ["ask-me", "never"];
  if (cap) return ["proposal", "ask-me", "never"];
  if (followed) return valuesBut("proposal");
  return ALL_VALUE_KINDS;
}

const own = (ownValue: AuthorityValue, others: AuthorityValue): OwnAndOthers => ({
  kind: "own-and-others",
  own: ownValue,
  others,
});

/**
 * The defaults of a Role hired from scratch: Ask me, the capped rows Never, and Branches and
 * worktrees Never, off until a card grants it (spec §6 › Defaults).
 */
export const FROM_SCRATCH_AUTHORITY: AuthorityInEffect = {
  ...(Object.fromEntries(
    AUTHORITY_GROUPS.map((group) => [group, authorityRow(group).cap ? NEVER : ASK_ME]),
  ) as Record<AuthorityGroup, AuthoritySetting>),
  skills: PROPOSAL,
  proposeCommandsAndNotes: PROPOSAL,
  captureIdea: ALLOWED,
  // The single tools that take no Ask me are Never until the card sets them.
  postLinkCard: NEVER,
  showOfficeStatus: NEVER,
  readThePage: NEVER,
  operateThePage: NEVER,
  giveToolsAccess: NEVER,
  branchesAndWorktrees: NEVER,
  writeFiles: placesAndElsewhere(ASK_ME, ASK_ME),
};

/** Write files Never in the work's places and elsewhere: the row's Never, kept as its pair. */
const WRITE_FILES_NEVER = placesAndElsewhere(NEVER, NEVER);

/** Write files as the presets that write have it: their work's places Allowed, elsewhere Ask me. */
const WRITES_ITS_WORKS_PLACES = placesAndElsewhere(ALLOWED, ASK_ME);

/** Every row Never but what `set` gives, as each preset reads in spec §6 › Authority by role. */
function neverBut(set: Authority): AuthorityInEffect {
  return {
    ...(Object.fromEntries(AUTHORITY_GROUPS.map((group) => [group, NEVER])) as Record<
      AuthorityGroup,
      AuthoritySetting
    >),
    writeFiles: WRITE_FILES_NEVER,
    ideas: own(ALLOWED, ASK_ME),
    captureIdea: ALLOWED,
    skills: PROPOSAL,
    workstationCommands: ASK_ME,
    ...set,
  };
}

/** Each preset's defaults, by its Role's key (spec §6 › Defaults › Authority by role). */
const PRESET_AUTHORITY: Readonly<Record<string, AuthorityInEffect>> = {
  [PLANNER]: neverBut({
    taskRecords: own(ALLOWED, ASK_ME),
    experiments: own(ALLOWED, ASK_ME),
    movingWork: ASK_ME,
    publishBranch: ASK_ME,
    routines: PROPOSAL,
    memoryAndAvatar: ASK_ME,
    readFiles: ALLOWED,
    lookAtApps: ALLOWED,
    runInstalls: consult(DEVOPS),
    lookAtTools: ALLOWED,
  }),
  [DEVELOPER]: neverBut({
    taskRecords: own(ALLOWED, ASK_ME),
    experiments: own(ALLOWED, ASK_ME),
    publishBranch: ASK_ME,
    changeProjectSettings: consult(DEVOPS),
    testInstances: ALLOWED,
    androidEmulators: ALLOWED,
    projectDevices: ASK_ME,
    readFiles: ALLOWED,
    lookAtApps: ALLOWED,
    operateApps: ASK_ME,
    anyCommand: ASK_ME,
    writeFiles: WRITES_ITS_WORKS_PLACES,
    proposeCommandsAndNotes: PROPOSAL,
    runInstalls: consult(DEVOPS),
    publishOutsideThePipeline: consult(CTO),
    lookAtTools: ALLOWED,
    makeAndChangeTools: ALLOWED,
    switchOffAndRemoveTools: ASK_ME,
  }),
  [REVIEWER]: neverBut({
    taskRecords: own(ALLOWED, NEVER),
    experiments: own(ALLOWED, NEVER),
    ideas: own(ALLOWED, NEVER),
    testInstances: ALLOWED,
    androidEmulators: ALLOWED,
    readFiles: ALLOWED,
    lookAtApps: ALLOWED,
    runInstalls: consult(DEVOPS),
    lookAtTools: ALLOWED,
  }),
  [CTO]: neverBut({
    taskRecords: own(ALLOWED, ASK_ME),
    experiments: own(ALLOWED, ASK_ME),
    movingWork: ASK_ME,
    publishBranch: ASK_ME,
    gatesAndRuns: ASK_ME,
    continueAtGateOnOwnWork: ASK_ME,
    initiativeRecords: own(ALLOWED, ASK_ME),
    runningAnInitiative: ASK_ME,
    roadmaps: own(ALLOWED, ASK_ME),
    changeProjectSettings: consult(DEVOPS),
    routines: PROPOSAL,
    memoryAndAvatar: ASK_ME,
    testInstances: ALLOWED,
    androidEmulators: ALLOWED,
    readFiles: ALLOWED,
    lookAtApps: ALLOWED,
    operateApps: ASK_ME,
    writeFiles: WRITES_ITS_WORKS_PLACES,
    proposeCommandsAndNotes: PROPOSAL,
    fireAlarm: ALLOWED,
    checks: ALLOWED,
    runInstalls: consult(DEVOPS),
    publishOutsideThePipeline: ASK_ME,
    lookAtTools: ALLOWED,
    makeAndChangeTools: ALLOWED,
    switchOffAndRemoveTools: ASK_ME,
  }),
  [DEVOPS]: neverBut({
    taskRecords: own(ALLOWED, ASK_ME),
    experiments: own(ALLOWED, ASK_ME),
    publishBranch: ASK_ME,
    changeProjectSettings: ALLOWED,
    publishingSettings: PROPOSAL,
    projectSettings: PROPOSAL,
    projectUpkeep: ALLOWED,
    routines: PROPOSAL,
    memoryAndAvatar: ASK_ME,
    mcpServers: PROPOSAL,
    pipelinesAndStageTemplates: PROPOSAL,
    testInstances: ALLOWED,
    androidEmulators: ALLOWED,
    projectDevices: ASK_ME,
    readFiles: ALLOWED,
    lookAtApps: ALLOWED,
    operateApps: ALLOWED,
    anyCommand: ALLOWED,
    writeFiles: WRITES_ITS_WORKS_PLACES,
    proposeCommandsAndNotes: PROPOSAL,
    fireAlarm: ALLOWED,
    checks: ALLOWED,
    updatesAndRestarts: ASK_ME,
    runInstalls: ALLOWED,
    publishOutsideThePipeline: consult(CTO),
    lookAtTools: ALLOWED,
    makeAndChangeTools: ALLOWED,
    switchOffAndRemoveTools: ASK_ME,
  }),
  [OFFICE_MANAGER]: neverBut({
    movingWork: ASK_ME,
    publishBranch: ASK_ME,
    gatesAndRuns: ASK_ME,
    initiativeRecords: own(ALLOWED, ASK_ME),
    runningAnInitiative: ASK_ME,
    roadmaps: own(ALLOWED, ASK_ME),
    changeRoles: PROPOSAL,
    memoryAndAvatar: ASK_ME,
    promptTemplates: PROPOSAL,
    officeSettings: PROPOSAL,
    postLinkCard: ALLOWED,
    showOfficeStatus: ALLOWED,
    readFiles: ALLOWED,
    writeFiles: placesAndElsewhere(ASK_ME, ASK_ME),
    fireAlarm: ALLOWED,
    checks: ALLOWED,
    updatesAndRestarts: ASK_ME,
    lookAtTools: ALLOWED,
    switchOffAndRemoveTools: ASK_ME,
  }),
};

/**
 * The Caretaker's defaults (spec §2.2 › Caretaker): Allowed on every row, which no cap holds,
 * but Proposal on the row that only drafts and Never on Give tools access. In some areas a row at its default offers only the Caretaker's usual tools, so a row the user sets
 * to Allowed isn't the same as one left at its default, and is kept as set.
 */
export const CARETAKER_AUTHORITY: AuthorityInEffect = {
  ...(Object.fromEntries(AUTHORITY_GROUPS.map((group) => [group, ALLOWED])) as Record<
    AuthorityGroup,
    AuthoritySetting
  >),
  writeFiles: placesAndElsewhere(ALLOWED, ALLOWED),
  proposeCommandsAndNotes: PROPOSAL,
  giveToolsAccess: NEVER,
};

/** Where the Role's rows stand at its preset's default; a Role no preset has is from scratch's. */
export function presetAuthority(roleKey: string): AuthorityInEffect {
  if (roleKey === CARETAKER) return CARETAKER_AUTHORITY;
  return PRESET_AUTHORITY[roleKey] ?? FROM_SCRATCH_AUTHORITY;
}

/** What the card's Authority amounts to: its set rows over its preset's defaults. */
export function authorityInEffect(roleKey: string, authority: Authority): AuthorityInEffect {
  return { ...presetAuthority(roleKey), ...authority };
}

/**
 * A setting's values: one, the own and others' values of a pair, or the values in the work's
 * places and elsewhere.
 */
export function valuesOf(setting: AuthoritySetting): readonly AuthorityValue[] {
  switch (setting.kind) {
    case "own-and-others":
      return [setting.own, setting.others];
    case "places-and-elsewhere":
      return [setting.places, setting.elsewhere];
    default:
      return [setting];
  }
}

/**
 * A setting's two sides: own and others', in the work's places and elsewhere, or its one value
 * twice.
 */
export function sidesOf(setting: AuthoritySetting): readonly [AuthorityValue, AuthorityValue] {
  switch (setting.kind) {
    case "own-and-others":
      return [setting.own, setting.others];
    case "places-and-elsewhere":
      return [setting.places, setting.elsewhere];
    default:
      return [setting, setting];
  }
}

/**
 * A setting shaped as `like` with the given sides: Write files' pair stays its pair, any other row
 * an own and others' pair kept as its one value when both sides are equal (`keptSetting`).
 */
export function withSides(
  like: AuthoritySetting,
  first: AuthorityValue,
  second: AuthorityValue,
): AuthoritySetting {
  return like.kind === "places-and-elsewhere"
    ? placesAndElsewhere(first, second)
    : keptSetting({ kind: "own-and-others", own: first, others: second });
}

export function sameAuthorityValue(first: AuthorityValue, second: AuthorityValue): boolean {
  if (first.kind === "consult" && second.kind === "consult") return first.role === second.role;
  return first.kind === second.kind;
}

/** How strictly each kind of value rules a call, the strictest first. */
const STRICTNESS: readonly AuthorityValueKind[] = [
  "never",
  "proposal",
  "ask-me",
  "consult",
  "allowed",
];

/** The stricter of two values: Never, then Proposal, Ask me, Consult and Allowed; `first` on a tie. */
export function stricterValue(first: AuthorityValue, second: AuthorityValue): AuthorityValue {
  return STRICTNESS.indexOf(second.kind) < STRICTNESS.indexOf(first.kind) ? second : first;
}

/**
 * The one value a setting stands at where People must pick one: a pair in the work's places and
 * elsewhere at its stricter half, an own and others' pair at its others' value.
 */
export function oneValueOf(setting: AuthoritySetting): AuthorityValue {
  switch (setting.kind) {
    case "own-and-others":
      return setting.others;
    case "places-and-elsewhere":
      return stricterValue(setting.places, setting.elsewhere);
    default:
      return setting;
  }
}

/**
 * A pair of own and others' values with two equal sides is the same setting as its one value; a
 * pair in the work's places and elsewhere is the same only as such a pair with the same halves.
 */
export function sameAuthoritySetting(first: AuthoritySetting, second: AuthoritySetting): boolean {
  if ((first.kind === "places-and-elsewhere") !== (second.kind === "places-and-elsewhere")) {
    return false;
  }
  const [firstOwn, firstOthers] = sidesOf(first);
  const [secondOwn, secondOthers] = sidesOf(second);
  return sameAuthorityValue(firstOwn, secondOwn) && sameAuthorityValue(firstOthers, secondOthers);
}

/**
 * The setting as it is kept: an own and others' pair with two equal sides as its one value; a pair
 * in the work's places and elsewhere always as itself.
 */
export function keptSetting(setting: AuthoritySetting): AuthoritySetting {
  return setting.kind === "own-and-others" && sameAuthorityValue(setting.own, setting.others)
    ? setting.own
    : setting;
}

/** The card's Authority as it is kept: each pair of equal sides as one value. */
export function keptAuthority(authority: Authority): Authority {
  return Object.fromEntries(
    Object.entries(authority).map(([group, setting]) => [group, keptSetting(setting)]),
  );
}

/** The set rows without those equal to the preset's default, which stand at it instead. */
export function withoutPresetDefaults(roleKey: string, authority: Authority): Authority {
  const defaults = presetAuthority(roleKey);
  return Object.fromEntries(
    Object.entries(authority)
      .filter(
        ([group, setting]) => !sameAuthoritySetting(setting, defaults[group as AuthorityGroup]),
      )
      .map(([group, setting]) => [group, keptSetting(setting)]),
  );
}

/**
 * Why a Role's Authority can't be saved, in the UI's words; empty when it can. A row takes only the
 * values `valuesTakenBy` gives it: a row with `onlyValues` those alone; the trust anchor and Users
 * alone Proposal, Ask me or Never; the destructive cap Ask me or Never; a followed row no Proposal.
 * Only the record rows take own and others' values; Write files takes only, and always, a value in
 * the work's places and one elsewhere; a Consult names a Role of `consultable`
 * (`consultableRoleKeys`), never the Role itself. No cap holds the Caretaker's rows.
 */
export function authorityProblems(
  roleKey: string,
  authority: Authority,
  consultable: ReadonlySet<string>,
): string[] {
  return Object.entries(authority).flatMap(([key, setting]) => {
    const group = key as AuthorityGroup;
    const found = ROWS.get(group);
    if (!found) return [`The Authority has no row "${key}".`];
    const { label, cap, ownAndOthers, placesAndElsewhere: takesPlaces } = found;
    const problems: string[] = [];
    if (takesPlaces && setting.kind !== "places-and-elsewhere") {
      problems.push(`${label} takes a value in the work's places and one elsewhere.`);
    } else if (!takesPlaces && setting.kind === "places-and-elsewhere") {
      problems.push(`${label} takes no value in the work's places apart from elsewhere.`);
    } else if (setting.kind === "own-and-others" && !ownAndOthers) {
      problems.push(`${label} takes one value, the same on everyone's work.`);
    }
    const taken = valuesTakenBy(roleKey, group);
    for (const value of valuesOf(setting)) {
      if (!taken.includes(value.kind)) {
        problems.push(
          cap || found.onlyValues
            ? `${label} takes ${valuesWords(taken)} only.`
            : `${label} can't be Proposal: no Office tool drafts it.`,
        );
      } else if (value.kind === "consult" && !consultable.has(value.role)) {
        problems.push(`${label} consults a Role The Office doesn't know.`);
      } else if (value.kind === "consult" && value.role === roleKey) {
        problems.push(`${label} can't consult the Role itself.`);
      }
    }
    return [...new Set(problems)];
  });
}

/**
 * Why an Agent's call or Proposal can't take the card from `before` to `after`: only a user sets
 * Give tools access, by hand on the card, or a person could let themselves in (spec §6 › Tool shelf
 * by Agents). Empty when the row stays as it is.
 */
export function usersAloneRowProblems(
  roleKey: string,
  before: Authority,
  after: Authority,
): string[] {
  const [was, becomes] = [before, after].map(
    (authority) => authorityInEffect(roleKey, authority).giveToolsAccess,
  ) as [AuthoritySetting, AuthoritySetting];
  if (sameAuthoritySetting(was, becomes)) return [];
  const { label } = authorityRow("giveToolsAccess");
  return [
    `Only a user sets ${label}, by hand on the Role card. Leave it at ${valuesWords(valuesOf(was).map(({ kind }) => kind))}.`,
  ];
}

/** Values in the UI's words, as a list: "Proposal, Ask me or Never". */
function valuesWords(kinds: readonly AuthorityValueKind[]): string {
  const words = kinds.map(valueWords);
  const last = words.pop();
  return words.length === 0 ? (last ?? "") : `${words.join(", ")} or ${last}`;
}

function valueWords(kind: AuthorityValueKind): string {
  switch (kind) {
    case "allowed":
      return "Allowed";
    case "consult":
      return "Consult";
    case "ask-me":
      return "Ask me";
    case "proposal":
      return "Proposal";
    case "never":
      return "Never";
  }
}

/** The rows whose Consult value names a Role nobody fills, so they ask the user until it is. */
export function rowsAskingYouUntilHired(
  authority: AuthorityInEffect,
  hiredRoles: ReadonlySet<string>,
): AuthorityGroup[] {
  return AUTHORITY_GROUPS.filter((group) =>
    valuesOf(authority[group]).some(
      (value) => value.kind === "consult" && hardSwitchInEffect(value, hiredRoles) !== value,
    ),
  );
}

/**
 * The Hard switches as the release before Authority reads them, and as today's held calls do: each
 * its named group's value, Proposal read as Never, since the direct tool isn't offered then and the
 * person's drafting tools carry it.
 */
export function hardSwitchesOf(roleKey: string, authority: Authority): HardSwitches {
  const inEffect = authorityInEffect(roleKey, authority);
  return Object.fromEntries(
    HARD_SWITCH_KEYS.map((key) => [key, asHardSwitch(inEffect[key])]),
  ) as Record<HardSwitchKey, HardSwitchValue>;
}

function asHardSwitch(setting: AuthoritySetting): HardSwitchValue {
  const value = oneValueOf(setting);
  return value.kind === "proposal" ? NEVER : value;
}

/**
 * The Authority of a card that carries Hard switches the Authority `base` doesn't say (an earlier
 * release's save, an open Proposal's draft): each switch that differs from `base`'s view of it is
 * set, Change Roles held to the trust anchor's cap, Allowed and Consult reading as Ask me. A missing
 * switch, as Change Project settings on a card saved before it existed, reads as Ask me. The
 * Caretaker's switches never set a row: an earlier release kept its then fixed values in them.
 */
export function authorityWithHardSwitches(
  roleKey: string,
  base: Authority,
  switches: Partial<HardSwitches>,
): Authority {
  if (roleKey === CARETAKER) return base;
  const view = hardSwitchesOf(roleKey, base);
  const overlaid: Partial<Record<AuthorityGroup, AuthoritySetting>> = { ...base };
  for (const key of HARD_SWITCH_KEYS) {
    const value = switches[key] ?? ASK_ME;
    if (sameAuthorityValue(value, view[key])) continue;
    overlaid[key] = key === "changeRoles" && value.kind !== "never" ? ASK_ME : value;
  }
  return overlaid;
}
