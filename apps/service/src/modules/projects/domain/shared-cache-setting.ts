import { ProjectRefused } from "./project-refused.js";
import { INSTALL_COMMAND_KEY, isInsideTheRepository, trimmedInstallInputs } from "./project.js";
import type { Project } from "./project.js";

/** How a Project's Shared cache is filled (spec §5.5, "The Shared cache"). */
export interface SharedCacheSetting {
  /** The key of the Project's command that fills it; null while none is chosen. */
  readonly commandKey: string | null;
  /** The keys of the commands run before it, in order, `install` for the install command. */
  readonly commandsBefore: readonly string[];
  /**
   * Files and folders, as paths inside the repository, whose change on the base branch starts a
   * fill; none: it is filled only when asked.
   */
  readonly files: readonly string[];
}

/** Until the user chooses a command: never filled. */
export const DEFAULT_SHARED_CACHE_SETTING: SharedCacheSetting = {
  commandKey: null,
  commandsBefore: [],
  files: [],
};

/**
 * The setting as it is kept, its files trimmed. Refused for a command the
 * Project doesn't have and a path outside the repository; undefined when nothing changed.
 */
export function changedSharedCacheSetting(
  project: Project,
  given: SharedCacheSetting,
): SharedCacheSetting | undefined {
  const keys = project.commands.map(({ key }) => key);
  const beforeKeys = project.installCommand === "" ? keys : [INSTALL_COMMAND_KEY, ...keys];
  const files = trimmedFiles(given.files);
  const problems = [
    ...(given.commandKey === null || keys.includes(given.commandKey)
      ? []
      : [`${given.commandKey} isn't one of «${project.name}»'s commands.`]),
    ...[...new Set(given.commandsBefore)]
      .filter((key) => !beforeKeys.includes(key))
      .map(
        (key) => `${key}, among the commands before it, isn't one of «${project.name}»'s commands.`,
      ),
    ...files
      .filter((file) => !isInsideTheRepository(file))
      .map(
        (file) => `A file that starts a fill is a path inside the repository; "${file}" is not.`,
      ),
  ];
  if (problems.length > 0) throw new ProjectRefused(problems);
  const before = project.sharedCache;
  const same =
    before.commandKey === given.commandKey &&
    sameList(before.commandsBefore, given.commandsBefore) &&
    sameList(before.files, files);
  if (same) return undefined;
  return { commandKey: given.commandKey, commandsBefore: [...given.commandsBefore], files };
}

/** As Install inputs are, and a folder without its last `/`, so `gradle/` and `gradle` are one. */
function trimmedFiles(files: readonly string[]): string[] {
  return [...new Set(trimmedInstallInputs(files).map((file) => file.replace(/(?<=.)\/$/, "")))];
}

function sameList(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((each, index) => each === other[index]);
}
