import type { BetterScore } from "./experiment.js";

/** The hidden final command (spec 2.21, "The final check"), the users' alone. */
export interface FinalCheck {
  readonly commandLine: string;
  readonly better: BetterScore;
  readonly label: string;
  readonly timeLimitMinutes: number;
  /** An absolute path on the workstation; null for none. */
  readonly dataFolder: string | null;
}

/** A data folder as named, with where it really is; undefined when there is no such folder. */
export interface DataFolder {
  readonly named: string;
  readonly resolved: string | undefined;
}

/** The folders a data folder can't be in or hold, each resolved through its links. */
export interface DataFolderSurroundings {
  readonly officeDataDirectory: string;
  readonly projectFolders: readonly { readonly name: string; readonly folder: string }[];
  readonly filesSpaceFolders: readonly string[];
}

export function writtenFinalCheck(finalCheck: FinalCheck): FinalCheck {
  return {
    ...finalCheck,
    commandLine: finalCheck.commandLine.trim(),
    label: finalCheck.label.trim(),
    dataFolder: finalCheck.dataFolder?.trim() || null,
  };
}

/** Why the final check couldn't run as it stands, in the UI's words. */
export function finalCheckProblems(
  { commandLine, label }: FinalCheck,
  dataFolder: DataFolder | undefined,
  around: DataFolderSurroundings,
): string[] {
  return [
    ...(commandLine === "" ? ["The final check has no command: write one."] : []),
    ...(label === "" ? ["The final score needs the label it is printed after."] : []),
    ...(dataFolder ? dataFolderProblems(dataFolder, around) : []),
  ];
}

function dataFolderProblems(
  { named, resolved }: DataFolder,
  { officeDataDirectory, projectFolders, filesSpaceFolders }: DataFolderSurroundings,
): string[] {
  if (!named.startsWith("/")) {
    return [`The data folder is named from the workstation's root, starting with "/".`];
  }
  if (resolved === undefined) return ["There is no such data folder on the workstation."];
  const touches = (folder: string) => isWithin(resolved, folder) || isWithin(folder, resolved);
  return [
    ...projectFolders
      .filter(({ folder }) => touches(folder))
      .map(({ name }) => `The data folder is inside or holds ${name}'s repository.`),
    ...(touches(officeDataDirectory)
      ? ["The data folder is inside or holds the Office data directory."]
      : []),
    ...(filesSpaceFolders.some(touches)
      ? ["The data folder is inside or holds a Files space."]
      : []),
  ];
}

/** Whether `inner` is `outer` or below it, by whole names. */
function isWithin(inner: string, outer: string): boolean {
  return inner === outer || inner.startsWith(outer.endsWith("/") ? outer : `${outer}/`);
}
