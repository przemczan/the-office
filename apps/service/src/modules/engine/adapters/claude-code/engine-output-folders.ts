import type { OperatingSystem } from "../../../../platform/os/operating-system.js";

/**
 * Where the engine writes the output of a session's background commands, which the session may
 * read (spec §6): `<engine temporary folder>/<working folder's name>/<session id>/tasks`, as Claude
 * Code 2.1.310 names it on both systems.
 */
export function engineTaskFolder(
  { engineTemporaryFolder, paths }: Pick<OperatingSystem, "engineTemporaryFolder" | "paths">,
  workingFolder: string,
  sessionId: string,
): string {
  return paths.join(engineTemporaryFolder, folderNameOf(workingFolder), sessionId, "tasks");
}

/**
 * Where the engine saves a tool result too large for the context, its Sub-agents' included, and
 * tells the Agent to read it: `<config folder>/projects/<working folder's name>/<session id>/tool-results`.
 */
export function toolResultsFolder(
  { paths }: Pick<OperatingSystem, "paths">,
  configFolder: string,
  workingFolder: string,
  sessionId: string,
): string {
  return paths.join(
    configFolder,
    "projects",
    folderNameOf(workingFolder),
    sessionId,
    "tool-results",
  );
}

/** The name the engine gives a working folder: each character other than a letter or digit a dash. */
function folderNameOf(workingFolder: string): string {
  return workingFolder.replaceAll(/[^a-zA-Z0-9]/g, "-");
}
