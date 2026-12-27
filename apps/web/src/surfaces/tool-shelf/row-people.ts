import {
  shelfToolAccessEntry,
  type ShelfToolAccess,
  type ShelfToolAccessKey,
  type ShelfToolPeople,
} from "@the-office/contracts";

/** The name of the window, or step, to pick them in. */
export const PICKING_PEOPLE_TITLE = "People it may ask";

/** How many people a row names before it counts them. */
const NAMED = 3;
const BOTH = new Intl.ListFormat("en", { type: "conjunction" });

export function takesPeople(key: ShelfToolAccessKey): boolean {
  return shelfToolAccessEntry(key).ownChoice === "people";
}

/** What a row's own choice says: "Andy", "Andy and Jim" or "4 people"; `known` gives their names. */
export function pickedPeopleWords(
  picked: readonly string[],
  known: ShelfToolPeople["people"] = [],
): string {
  if (picked.length === 0) return "Nobody yet";
  const names = known.filter(({ roleKey }) => picked.includes(roleKey)).map(({ name }) => name);
  if (names.length === picked.length && names.length <= NAMED) return BOTH.format(names);
  return picked.length === 1 ? "1 person" : `${picked.length} people`;
}

/**
 * The rows with only the people who can still be asked: one let go since, or whose chat is off,
 * stays in what was picked.
 */
export function withPeopleThere(
  rows: readonly ShelfToolAccess[],
  people: ShelfToolPeople["people"],
): readonly ShelfToolAccess[] {
  const there = new Set(people.map(({ roleKey }) => roleKey));
  return rows.map((row) =>
    row.people === null ? row : { ...row, people: row.people.filter((key) => there.has(key)) },
  );
}
