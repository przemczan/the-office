// The access list (spec 2.19, "The access list"): the one place that says what a Shelf tool may ever
// be allowed. The service's domain reads it too, by this file's own package entry, so it is plain
// data and imports nothing (apps/service/docs/module-template.md).

export type ShelfToolAccessSettingName =
  "off" | "asked" | "allowed" | "read-only" | "read-and-write";

/** How far a version may ask to reach the files in its own folder (spec 2.19.1, "Files"). */
export const SHELF_TOOL_FILES_SETTINGS = ["read-only", "read-and-write"] as const;
export type ShelfToolFilesSetting = (typeof SHELF_TOOL_FILES_SETTINGS)[number];

interface AccessListEntry {
  /** The card of the Access tab its row is in. */
  readonly group:
    "reads" | "private-reads" | "creates" | "asks" | "files" | "tells" | "runs" | "sends";
  /** What it is, as a row's title and a badge say it. */
  readonly title: string;
  /** Short, as it fits after "It asks for". */
  readonly label: string;
  /** What it lets the tool do. */
  readonly letsTheTool: string;
  /** What a refused call says after "This tool may not". */
  readonly mayNot: string;
  /** The part of `tool.json` that asks for it. */
  readonly askedBy: "access" | "background";
  readonly settings: readonly ShelfToolAccessSettingName[];
  /** The setting it starts at as a user reviews a version. */
  readonly startsAt: Exclude<ShelfToolAccessSettingName, "off">;
  /**
   * What a user picks beside the setting: its Projects, with or without a tick for Office-wide, or
   * its Installed apps, or the people it asks.
   */
  readonly ownChoice: "projects" | "projects-and-office-wide" | "installed-apps" | "people" | null;
  /** Whether it uses tokens, so it is Off until the tool has a daily token limit. */
  readonly needsTokenLimit?: true;
  /** The calls of `office.js` that need it. */
  readonly calls: readonly string[];
  /** The events it lets the tool be told of. */
  readonly events: readonly string[];
  /** Whether it lets the tool learn something, which it could send on. */
  readonly isReading: boolean;
  /** Whether a version that asks for it must name its sites (spec 2.19.1, "Named sites"). */
  readonly isPrivate: boolean;
  /** What a version's maker must be allowed themselves, and what they lack without it, after "may not". */
  readonly maker: {
    readonly needs:
      | "anyCommand"
      | "captureIdeas"
      | "createTasks"
      | "changeWork"
      | "moveWork"
      | "readFiles"
      | "lookAtApps"
      | "nothing-is-enough";
    /** What they need as well when the version asks for this setting. */
    readonly needsToo?: { readonly setting: ShelfToolFilesSetting; readonly right: "writeFiles" };
    readonly lacks: string;
  } | null;
}

/** Each entry by its key, in the order the user sees them. */
export const SHELF_TOOL_ACCESS_LIST = {
  "read-projects": {
    group: "reads",
    title: "Read Projects",
    label: "your Projects",
    letsTheTool: "Read each Project's name, mark and repository address.",
    mayNot: "read The Office's Projects",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects",
    calls: ["read.projects"],
    events: [],
    isReading: true,
    isPrivate: false,
    maker: null,
  },
  "read-tasks": {
    group: "reads",
    title: "Read Tasks",
    label: "your Tasks",
    letsTheTool:
      "Read a Task's title, Kind, state, priority, Tags, Project, Initiative, Description, Plan, Definition of Done and dates.",
    mayNot: "read The Office's Tasks",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects",
    calls: ["read.tasks", "read.task"],
    events: ["task.created", "task.state-changed", "task.done", "task.dropped"],
    isReading: true,
    isPrivate: false,
    maker: null,
  },
  "read-initiatives": {
    group: "reads",
    title: "Read Initiatives and Roadmaps",
    label: "your Initiatives and Roadmaps",
    letsTheTool:
      "Read an Initiative's and a Roadmap's name, state, outcome or goal, and what is in it.",
    mayNot: "read The Office's Initiatives and Roadmaps",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects-and-office-wide",
    calls: ["read.initiatives", "read.roadmaps"],
    events: ["initiative.state-changed"],
    isReading: true,
    isPrivate: false,
    maker: null,
  },
  "read-ideas": {
    group: "reads",
    title: "Read Ideas",
    label: "your Ideas",
    letsTheTool: "Read an Idea's title, notes, state and Project.",
    mayNot: "read The Office's Ideas",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects-and-office-wide",
    calls: ["read.ideas"],
    events: ["idea.captured", "idea.shaped", "idea.dropped"],
    isReading: true,
    isPrivate: false,
    maker: null,
  },
  "read-stats": {
    group: "reads",
    title: "Read Stats",
    label: "the Stats figures",
    letsTheTool: "Read the figures of the Stats page.",
    mayNot: "read The Office's Stats",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects-and-office-wide",
    calls: ["read.stats", "read.stats-over-time"],
    events: [],
    isReading: true,
    isPrivate: false,
    // No Office tool reads the Stats page, so nobody may do this themselves.
    maker: { needs: "nothing-is-enough", lacks: "read the Stats figures" },
  },
  "read-repository": {
    group: "private-reads",
    title: "Read repositories",
    label: "your Projects' repositories",
    letsTheTool:
      "Read releases, tags, commits, pull requests, issues, CI runs and files of a Project's GitHub repository, private or not. It changes nothing there.",
    mayNot: "read a Project's repository",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects",
    calls: [
      "repository.releases",
      "repository.tags",
      "repository.commits",
      "repository.pull-requests",
      "repository.issues",
      "repository.ci-runs",
      "repository.files",
      "repository.file",
    ],
    events: [],
    isReading: true,
    isPrivate: true,
    maker: null,
  },
  "read-threads": {
    group: "private-reads",
    title: "Read Threads",
    label: "the Threads on Tasks and Initiatives",
    letsTheTool:
      "Read the Threads on a Project's Tasks and Initiatives: who wrote each message, when, and its text.",
    mayNot: "read the Threads on Tasks and Initiatives",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects",
    calls: ["threads.list", "threads.messages"],
    events: [],
    isReading: true,
    isPrivate: true,
    maker: null,
  },
  "read-attachments": {
    group: "private-reads",
    title: "Read Attachments",
    label: "the Attachments of Tasks, Ideas and Initiatives",
    letsTheTool:
      "Read the files and links attached to a Project's Tasks, Ideas and Initiatives, with their text. Of a file in a Files space it reads the name alone.",
    mayNot: "read the Attachments of Tasks, Ideas and Initiatives",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "projects",
    calls: ["attachments.list", "attachments.zip-files", "attachments.text", "attachments.file"],
    events: [],
    isReading: true,
    isPrivate: true,
    maker: null,
  },
  "read-installed-app-status": {
    group: "private-reads",
    title: "Read the status of Installed apps",
    label: "the status of your Installed apps",
    letsTheTool:
      "Read an Installed app's version, its health and what its Status command prints, masked, at most once every 5 minutes. It never gets the Server's address, account or key.",
    mayNot: "read an Installed app's status",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "installed-apps",
    calls: ["installed-apps.status"],
    events: [],
    isReading: true,
    isPrivate: true,
    maker: { needs: "lookAtApps", lacks: "read an Installed app's status" },
  },
  "read-installed-app-logs": {
    group: "private-reads",
    title: "Read the logs of Installed apps",
    label: "the logs of your Installed apps",
    letsTheTool:
      "Read what an Installed app's Logs command prints, masked, at most once every 5 minutes. It never gets the Server's address, account or key.",
    mayNot: "read an Installed app's logs",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: "installed-apps",
    calls: ["installed-apps.logs"],
    events: [],
    isReading: true,
    isPrivate: true,
    maker: { needs: "lookAtApps", lacks: "read an Installed app's logs" },
  },
  "create-ideas": {
    group: "creates",
    title: "Capture Ideas",
    label: "capturing Ideas",
    letsTheTool: "Capture an Idea.",
    mayNot: "create Ideas",
    askedBy: "access",
    settings: ["off", "asked", "allowed"],
    startsAt: "asked",
    ownChoice: "projects-and-office-wide",
    calls: ["create.idea"],
    events: [],
    isReading: false,
    isPrivate: false,
    maker: { needs: "captureIdeas", lacks: "capture Ideas" },
  },
  "create-tasks": {
    group: "creates",
    title: "Create Tasks",
    label: "creating Tasks",
    letsTheTool: "Create a Task in Backlog, with Auto mode off. It never starts one.",
    mayNot: "create Tasks",
    askedBy: "access",
    settings: ["off", "asked", "allowed"],
    startsAt: "asked",
    ownChoice: "projects",
    calls: ["create.task"],
    events: [],
    isReading: false,
    isPrivate: false,
    maker: { needs: "createTasks", lacks: "create Tasks" },
  },
  "change-work": {
    group: "creates",
    title: "Change Tasks and Ideas",
    label: "changing Tasks and Ideas",
    letsTheTool:
      "Change a Task's title and Description, or drop it, while it is in Backlog, and an Idea's while it is new; a Task's priority and Tags until it ends.",
    mayNot: "change Tasks and Ideas",
    askedBy: "access",
    settings: ["off", "asked", "allowed"],
    startsAt: "asked",
    ownChoice: "projects-and-office-wide",
    calls: ["change.task", "change.idea", "drop.task", "drop.idea"],
    events: [],
    isReading: false,
    isPrivate: false,
    maker: { needs: "changeWork", lacks: "change others' Tasks and Ideas" },
  },
  "start-tasks": {
    group: "creates",
    title: "Start Tasks",
    label: "starting Tasks",
    letsTheTool:
      "Start a Task that is Ready, through the queue and never past a usage cap. Its tokens count toward the tool's daily limit.",
    mayNot: "start Tasks",
    askedBy: "access",
    settings: ["off", "asked", "allowed"],
    startsAt: "asked",
    ownChoice: "projects",
    needsTokenLimit: true,
    calls: ["start.task"],
    events: [],
    isReading: false,
    isPrivate: false,
    maker: { needs: "moveWork", lacks: "start others' Tasks" },
  },
  "ask-people": {
    group: "asks",
    title: "Ask people",
    label: "asking the people of The Office",
    letsTheTool:
      "Put a question to a person you pick, who answers with their own Office tools and Authority. The answer goes back to the tool. Settings, access, Plans, Decisions and tools stay refused.",
    mayNot: "ask people",
    askedBy: "access",
    settings: ["off", "asked", "allowed"],
    startsAt: "asked",
    ownChoice: "people",
    needsTokenLimit: true,
    calls: ["ask", "people.list"],
    events: [],
    isReading: true,
    isPrivate: true,
    maker: { needs: "nothing-is-enough", lacks: "ask people for a tool" },
  },
  "own-folder": {
    group: "files",
    title: "Files",
    label: "keeping files in a folder of its own",
    letsTheTool:
      "Keep files in a folder of its own in the tools' folder, and reach nothing else in any Files space.",
    mayNot: "keep files",
    askedBy: "access",
    // From the least to the most: a user may give less than the version asks for, never more.
    settings: ["off", ...SHELF_TOOL_FILES_SETTINGS],
    startsAt: "read-and-write",
    ownChoice: null,
    calls: [
      "files.list",
      "files.read",
      "files.write",
      "files.make-folder",
      "files.move",
      "files.delete",
    ],
    events: [],
    isReading: true,
    isPrivate: true,
    maker: {
      needs: "readFiles",
      needsToo: { setting: "read-and-write", right: "writeFiles" },
      lacks: "keep files in a Files space",
    },
  },
  "reach-home-network": {
    group: "sends",
    title: "Reach your home network",
    label: "your home network",
    letsTheTool:
      "Read from and send commands to any device there, such as a router, a meter or a server.",
    mayNot: "reach your home network",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: null,
    // `fetch` needs it for an address at home alone.
    calls: [],
    events: [],
    isReading: true,
    isPrivate: false,
    maker: { needs: "anyCommand", lacks: "reach your home network" },
  },
  "send-notifications": {
    group: "tells",
    title: "Send Notifications",
    label: "sending Notifications",
    letsTheTool:
      "Tell every user one line, at most 20 a day, with its name before it. Each user can mute it.",
    mayNot: "send Notifications",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: null,
    calls: ["notify"],
    events: [],
    isReading: false,
    isPrivate: false,
    maker: null,
  },
  "open-records": {
    group: "tells",
    title: "Open Tasks, Ideas and Initiatives",
    label: "opening Tasks, Ideas and Initiatives",
    letsTheTool:
      "Open one in The Office when you press for it in the tool. It learns nothing of it.",
    mayNot: "open Tasks, Ideas and Initiatives",
    askedBy: "access",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: null,
    calls: ["open-record"],
    events: [],
    isReading: false,
    isPrivate: false,
    maker: null,
  },
  "run-on-schedule": {
    group: "runs",
    title: "Runs on a schedule",
    label: "running on a schedule",
    letsTheTool:
      "Run its background part on the server at the times you set, also while it is closed, with the rest of its access.",
    mayNot: "run on a schedule",
    askedBy: "background",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: null,
    calls: [],
    events: ["schedule.due"],
    isReading: false,
    isPrivate: false,
    maker: null,
  },
  "run-in-background": {
    group: "runs",
    title: "Runs in the background",
    label: "running in the background",
    letsTheTool:
      "Run its background part on the server when an event it names happens, also while it is closed, with the rest of its access.",
    mayNot: "run in the background",
    askedBy: "background",
    settings: ["off", "allowed"],
    startsAt: "allowed",
    ownChoice: null,
    calls: [],
    events: [],
    isReading: false,
    isPrivate: false,
    maker: null,
  },
} as const satisfies Readonly<Record<string, AccessListEntry>>;

type AccessList = typeof SHELF_TOOL_ACCESS_LIST;
export type ShelfToolAccessKey = keyof AccessList;

/** A call that needs an access, and an event that needs one. */
export type ShelfToolAccessCall = AccessList[ShelfToolAccessKey]["calls"][number];
type EventWithAccess = AccessList[ShelfToolAccessKey]["events"][number];

/** An access whose maker must be allowed something. */
export type ShelfToolMakerLackKey = {
  [Key in ShelfToolAccessKey]: AccessList[Key]["maker"] extends null ? never : Key;
}[ShelfToolAccessKey];

export const SHELF_TOOL_ACCESS_KEYS = Object.keys(
  SHELF_TOOL_ACCESS_LIST,
) as readonly ShelfToolAccessKey[];

/** The entry of `key`, its fields as wide as any entry's. */
export function shelfToolAccessEntry(key: ShelfToolAccessKey): AccessListEntry {
  return SHELF_TOOL_ACCESS_LIST[key];
}

export const SHELF_TOOL_MAKER_LACK_KEYS = SHELF_TOOL_ACCESS_KEYS.filter(
  (key) => shelfToolAccessEntry(key).maker !== null,
) as readonly ShelfToolMakerLackKey[];

/** The events about what the tool itself asked, which need no access. */
const EVENTS_OF_ITS_OWN = ["request.answered", "question.answered"] as const;
export type ShelfToolEventKindName = EventWithAccess | (typeof EVENTS_OF_ITS_OWN)[number];

export const SHELF_TOOL_EVENT_KINDS: readonly ShelfToolEventKindName[] = [
  ...SHELF_TOOL_ACCESS_KEYS.flatMap<EventWithAccess>((key) => SHELF_TOOL_ACCESS_LIST[key].events),
  ...EVENTS_OF_ITS_OWN,
];
