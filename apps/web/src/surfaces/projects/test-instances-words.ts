/** The card's note under its title. */
export const TEST_INSTANCES_NOTE =
  "Launch a test target on any branch. One launched on an active Initiative's branch shows on its page too.";

/** With no Hosted or Build to install test target to launch. */
export function nothingToLaunchWords(projectName: string): string {
  return `${projectName} has no Hosted or Build to install test targets yet.`;
}

/** Under the card's rows. */
export const LAUNCH_FOOT =
  "Each launch runs the branch's tip, fetched first, on its own checkout and data.";

/** Over the groups of the branches other than the one picked. */
export const OTHER_BRANCHES = "Other branches";

/** The card's foot button, shown while the Project has a Stopped or Failed instance. */
export const REMOVE_STOPPED_INSTANCES = "Remove stopped instances";

/** Asked before every Stopped or Failed instance of the Project leaves the lists. */
export function removeStoppedConfirmWords(count: number): string {
  return `Remove ${count} stopped or failed test ${count === 1 ? "instance" : "instances"}? Their logs stay with any Action run that launched them.`;
}

/** Said once they are removed. */
export function removedInstancesToast(count: number): string {
  return `Removed ${count} test ${count === 1 ? "instance" : "instances"}.`;
}
