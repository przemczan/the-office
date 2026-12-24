import type {
  InstalledAppOperation,
  InstalledAppSetup,
  InstalledAppSummary,
  RunAs,
  RunKind,
} from "@the-office/contracts";
import type { BadgeProps } from "@the-office/ui";

// Installed apps' words (spec screens/project-page.md, "Installed apps").

export const ADD_AN_INSTALLED_APP = "Add an Installed app";
export const READ_AGAIN = "Read again";
export const SHOW_THE_SETUP_COMMAND = "Show the setup command";
export const FIRE_ALARM_ON = "The fire alarm is on";

/** The five operations, always in this order. */
export const OPERATIONS: readonly {
  readonly key: InstalledAppOperation;
  readonly label: string;
  readonly icon: string;
}[] = [
  { key: "status", label: "Status", icon: "activity" },
  { key: "logs", label: "Logs", icon: "scroll-text" },
  { key: "restart", label: "Restart", icon: "rotate-cw" },
  { key: "back-up", label: "Back up", icon: "archive" },
  { key: "update", label: "Update", icon: "circle-arrow-up" },
];

/** What Agents have a setting for: the operations, then any command. */
export const RUN_KINDS: readonly {
  readonly key: RunKind;
  readonly label: string;
  readonly icon: string;
}[] = [...OPERATIONS, { key: "any-command", label: "Any command", icon: "terminal" }];

const LABELS = new Map(RUN_KINDS.map(({ key, label }) => [key, label]));
const ICONS = new Map(RUN_KINDS.map(({ key, icon }) => [key, icon]));

export function operationLabel(operation: RunKind): string {
  return LABELS.get(operation) ?? operation;
}

export function operationIcon(operation: RunKind): string {
  return ICONS.get(operation) ?? "terminal";
}

export const RUN_AS_WORDS: Readonly<Record<RunAs, string>> = {
  account: "The app's account",
  root: "root",
};

/** "NotHomeAlone's Installed apps". */
export function installedAppsOf(projectName: string): string {
  return `${projectName}'s Installed apps`;
}

/** "30 s", "10 min", "2 h", in the largest unit that keeps it whole. */
export function timeLimitWords(seconds: number): string {
  if (seconds % 3600 === 0 && seconds > 3600) return `${seconds / 3600} h`;
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds} s`;
}

/** How long a run took: "<1 s", "42 s", "3 min 12 s", "1 h 4 min". */
export function tookWords(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 1) return "<1 s";
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60)
    return seconds % 60 === 0 ? `${minutes} min` : `${minutes} min ${seconds % 60} s`;
  return minutes % 60 === 0
    ? `${minutes / 60} h`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** What of the setup is out of date: "Update and Logs", or that all of it is an earlier version. */
export function outOfDateWords({ outOfDate }: Pick<InstalledAppSetup, "outOfDate">): string {
  return outOfDate.length === 0 ? "an earlier version" : inWords(outOfDate.map(operationLabel));
}

/** "Restart", "Restart and Update", "Restart, Back up and Update". */
export function inWords(labels: readonly string[]): string {
  return labels.length < 2
    ? labels.join("")
    : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

export function setupBadge(setup: InstalledAppSetup): {
  readonly tone: NonNullable<BadgeProps["tone"]>;
  readonly label: string;
} {
  switch (setup.state) {
    case "not-set-up":
      return { tone: "warning", label: "Not set up" };
    case "set-up":
      return { tone: "success", label: "Set up" };
    case "out-of-date":
      return { tone: "warning", label: `Out of date: ${outOfDateWords(setup)}` };
    case "not-known":
      return { tone: "neutral", label: "Not known" };
  }
}

/** Whether the user has to run the setup command on the Server. */
export function needsSetup({ setup }: Pick<InstalledAppSummary, "setup">): boolean {
  return setup.state === "not-set-up" || setup.state === "out-of-date";
}

/** Whether the app still shows its first steps: until the setup is checked and a status is read. */
export function isNew({ status }: Pick<InstalledAppSummary, "status">): boolean {
  return status === null;
}

/** What to do next once a command was saved, as its toast ends. */
export function runTheSetupWords(setup: InstalledAppSetup): string {
  if (!needsSetup({ setup })) return "";
  return setup.state === "not-set-up"
    ? " Run the setup on the Server."
    : " Run the setup on the Server again.";
}
