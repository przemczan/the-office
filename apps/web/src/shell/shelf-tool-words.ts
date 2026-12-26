import type { ShelfToolAccessKey, ShelfToolMakerLack } from "@the-office/contracts";

/** "1 file changed", "3 files changed", as a Tool version's row and its chat card say it. */
export function filesChangedWords(count: number): string {
  return `${count === 1 ? "1 file" : `${count} files`} changed`;
}

interface AccessWords {
  /** Short, as it fits after "It asks for". */
  readonly label: string;
  /** What it is, as a row's title and a badge say it. */
  readonly title: string;
  /** What it lets the tool do (spec 2.19, "The access list"). */
  readonly letsTheTool: string;
}

const ACCESS_WORDS: Readonly<Record<ShelfToolAccessKey, AccessWords>> = {
  "read-projects": {
    label: "your Projects",
    title: "Read Projects",
    letsTheTool: "Read each Project's name, mark and repository address.",
  },
  "read-tasks": {
    label: "your Tasks",
    title: "Read Tasks",
    letsTheTool:
      "Read a Task's title, Kind, state, priority, Tags, Project, Initiative, Description, Plan, Definition of Done and dates.",
  },
  "read-initiatives": {
    label: "your Initiatives and Roadmaps",
    title: "Read Initiatives and Roadmaps",
    letsTheTool:
      "Read an Initiative's and a Roadmap's name, state, outcome or goal, and what is in it.",
  },
  "read-ideas": {
    label: "your Ideas",
    title: "Read Ideas",
    letsTheTool: "Read an Idea's title, notes, state and Project.",
  },
  "read-stats": {
    label: "the Stats figures",
    title: "Read Stats",
    letsTheTool: "Read the figures of the Stats page.",
  },
  "create-ideas": {
    label: "capturing Ideas",
    title: "Capture Ideas",
    letsTheTool: "Capture an Idea.",
  },
  "create-tasks": {
    label: "creating Tasks",
    title: "Create Tasks",
    letsTheTool: "Create a Task in Backlog, with Auto mode off. It never starts one.",
  },
  "reach-home-network": {
    label: "your home network",
    title: "Reach your home network",
    letsTheTool:
      "Read from and send commands to any device there, such as a router, a meter or a server.",
  },
  "run-in-background": {
    label: "running in the background",
    title: "Runs in the background",
    letsTheTool:
      "Run its background part on the server when an event it names happens, also while it is closed, with the rest of its access.",
  },
};

/** One access as it fits after "It asks for": "your Tasks". */
export function shelfToolAccessLabel(key: ShelfToolAccessKey): string {
  return ACCESS_WORDS[key].label;
}

/** Everything The Office says of one access, wherever a tool asks for it. */
export function shelfToolAccessWords(key: ShelfToolAccessKey): AccessWords {
  return ACCESS_WORDS[key];
}

const LACK_WORDS: Readonly<Record<ShelfToolMakerLack, string>> = {
  web: "reach the internet",
  "reach-home-network": "reach your home network",
  "read-stats": "read the Stats figures",
  "create-ideas": "capture Ideas",
  "create-tasks": "create Tasks",
};

/** What a version could do that its maker may not, as it fits after "may not": "reach the internet". */
export function shelfToolLackWords(lack: ShelfToolMakerLack): string {
  return LACK_WORDS[lack];
}
