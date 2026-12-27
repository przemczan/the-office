import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
} from "@the-office/contracts/shelf-tool-access-list";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import type { AccessKey, ToolAccess } from "./tool-access.js";

/**
 * The people a user picked for each row that isn't Off and takes them, by the keys of their Roles
 * (spec §2.19.1, "Asking a person"); one left out has none picked. Everyone at once can't be picked.
 */
export type ToolPeople = Readonly<Partial<Record<AccessKey, readonly string[]>>>;

/** The rows a user picks people for. */
export const ROWS_WITH_PEOPLE = SHELF_TOOL_ACCESS_KEYS.filter(
  (key) => shelfToolAccessEntry(key).ownChoice === "people",
);

/** The people with one row's picked. */
export function withRowPeople(
  people: ToolPeople,
  access: ToolAccess,
  key: AccessKey,
  picked: readonly string[],
): ToolPeople {
  if (!ROWS_WITH_PEOPLE.includes(key)) {
    throw new ShelfToolRefused([`People aren't picked for "${key}".`]);
  }
  if (access[key] === undefined) {
    throw new ShelfToolRefused([`"${key}" is Off, so it has no people. Allow it first.`]);
  }
  return { ...people, [key]: [...new Set(picked)] };
}

/** Refuses to pick anyone a tool can't ask now, but for those of `before`, picked on the row already. */
export function refuseUnlessAskable(
  picked: readonly string[],
  before: readonly string[] | undefined,
  askable: ReadonlySet<string>,
): void {
  const others = picked.filter((roleKey) => !askable.has(roleKey) && !before?.includes(roleKey));
  if (others.length === 0) return;
  throw new ShelfToolRefused(others.map((roleKey) => `A tool can't ask "${roleKey}".`));
}

/** The people of the rows not Off: a row allowed again later starts with none. */
export function peopleOfAllowed(people: ToolPeople, access: ToolAccess): ToolPeople {
  return Object.fromEntries(
    ROWS_WITH_PEOPLE.flatMap((key) =>
      people[key] === undefined || access[key] === undefined ? [] : [[key, people[key]]],
    ),
  );
}
