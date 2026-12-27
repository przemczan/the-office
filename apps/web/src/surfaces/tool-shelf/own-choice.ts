import type { ShelfToolAccess, ShelfToolPeople } from "@the-office/contracts";
import { pickedAppsWords } from "./row-installed-apps.ts";
import { pickedPeopleWords } from "./row-people.ts";
import { isNothing, pickedWords } from "./row-projects.ts";

/** What a user picked for a row beside its setting: its Projects, its Installed apps or its people. */
export interface OwnChoice {
  readonly words: string;
  readonly icon: string;
  /** Whether the row is allowed but can't work yet, as nothing is picked for it. */
  readonly nothingPicked: boolean;
}

/** A row's own choice; none for one that is Off or takes none. `known` names the people picked. */
export function ownChoiceOf(
  { setting, projects, installedApps, people }: ShelfToolAccess,
  known?: ShelfToolPeople["people"],
): OwnChoice | undefined {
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
  if (people !== null) {
    return {
      words: pickedPeopleWords(people, known),
      icon: "users",
      nothingPicked: people.length === 0,
    };
  }
  return undefined;
}

export function rowsWithNothingPicked(
  rows: readonly ShelfToolAccess[],
): readonly ShelfToolAccess[] {
  return rows.filter((row) => ownChoiceOf(row)?.nothingPicked);
}
