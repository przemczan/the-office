import type { AndroidEmulatorWorkstation } from "@the-office/contracts";

// The Android emulator card's words (spec screens/project-page.md, "Android emulator").

export const NEWEST_INSTALLED = "Newest installed";
export const VERSION_HINT =
  "Installed on the workstation. The Office downloads none. A change applies from the next start.";
export const EMULATOR_NEEDS_RUN_ENVIRONMENT =
  "Needs Run environment On: a Task's commands reach the emulator from there.";

export function emulatorNoteWords(projectName: string): string {
  return `A Task of ${projectName} can start a clean Android phone on the workstation, from its Devices or by its Agent.`;
}

/** The toast once a version is chosen; null is Newest installed. */
export function versionChosenWords(projectName: string, version: string | null): string {
  return `${projectName}'s emulators run ${version ?? "the newest version"} from the next start.`;
}

/** A chosen version that is gone, marked in the select, closed as well as open. */
export function notInstalledLabel(version: string): string {
  return `${version} · not installed`;
}

export function versionGoneWords(version: string): string {
  return `${version} isn't installed on this workstation any more. Choose another.`;
}

/**
 * What the workstation itself lacks, the first thing in its order, whole. Its own `missing` may be
 * the Project's version, which the card words apart.
 */
export function workstationLacks({
  checks,
}: Pick<AndroidEmulatorWorkstation, "checks">): string | undefined {
  return checks.find(({ missing }) => missing !== null)?.missing ?? undefined;
}
