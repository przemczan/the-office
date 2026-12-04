import type { AutoModeSource } from "@the-office/contracts";

/** The Task's Auto mode choices in an Initiative, as the radio group's values. */
export type AutoModeChoice = "follow" | "on" | "off";

/** The choice a Task's own switch stands for: null follows its Initiative. */
export function choiceOf(own: boolean | null): AutoModeChoice {
  return own === null ? "follow" : own ? "on" : "off";
}

/** The own switch a choice sets. */
export function ownOf(choice: AutoModeChoice): boolean | null {
  return choice === "follow" ? null : choice === "on";
}

/** Whether a record in this state can still change its Auto mode. */
export function autoModeEditable(state: string): boolean {
  return state !== "done" && state !== "dropped";
}

export const autoModeWords = {
  title: "Auto mode",
  follow: (initiativeAutoMode: boolean | undefined): string =>
    initiativeAutoMode === undefined
      ? "Follow the Initiative"
      : `Follow the Initiative (${initiativeAutoMode ? "On" : "Off"})`,
  /** Where the Task's value comes from, in a line. */
  source: (from: AutoModeSource, autoMode: boolean): string => {
    const value = autoMode ? "On" : "Off";
    if (from === "task") return `${value}: set on this Task.`;
    if (from === "initiative") return `${value}: from its Initiative.`;
    return "Off: no Initiative and no switch on this Task.";
  },
  hint: "In Auto mode a planned Task is confirmed and marked Ready without your Confirm.",
  cardMark: (from: AutoModeSource): string =>
    from === "initiative" ? "Auto mode: from its Initiative" : "Auto mode: set on this Task",
  toast: (title: string, own: boolean | null): string =>
    own === null
      ? `${title} follows its Initiative's Auto mode.`
      : `Auto mode is ${own ? "on" : "off"} for ${title}.`,
  initiativeToast: (name: string, on: boolean): string =>
    `Auto mode is ${on ? "on" : "off"} for ${name}.`,
  initiativeHint:
    "Its Tasks follow it unless a Task has a switch of its own: a Task in Auto mode is marked Ready once planned.",
  /** The History line for the entry. */
  historyLine: (autoMode: boolean | null, by: string): string =>
    autoMode === null
      ? `Auto mode follows the Initiative by ${by}`
      : `Auto mode turned ${autoMode ? "on" : "off"} by ${by}`,
};
