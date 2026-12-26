import type { ShelfToolAccess } from "@the-office/contracts";
import { pickedAppsWords } from "./row-installed-apps.ts";
import { isNothing, pickedWords } from "./row-projects.ts";

/** What a user picked for a row beside its setting: its Projects, or its Installed apps. */
export interface OwnChoice {
  readonly words: string;
  readonly icon: string;
  /** Whether the row is allowed but can't work yet, as nothing is picked for it. */
  readonly nothingPicked: boolean;
}

/** A row's own choice; none for one that is Off or takes none. */
export function ownChoiceOf({
  setting,
  projects,
  installedApps,
}: ShelfToolAccess): OwnChoice | undefined {
  if (setting === "off") return undefined;
  if (projects !== null) {
    return {
      words: pickedWords(projects),
      icon: "folder-git-2",
      nothingPicked: isNothing(projects),
    };
  }
  if (installedApps !== null) {
    return {
      words: pickedAppsWords(installedApps),
      icon: "server",
      nothingPicked: installedApps.length === 0,
    };
  }
  return undefined;
}

export function rowsWithNothingPicked(
  rows: readonly ShelfToolAccess[],
): readonly ShelfToolAccess[] {
  return rows.filter((row) => ownChoiceOf(row)?.nothingPicked);
}
