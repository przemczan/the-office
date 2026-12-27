import { shelfToolAccessEntry, type ShelfToolAccess } from "@the-office/contracts";

type AccessGroupKey = ReturnType<typeof shelfToolAccessEntry>["group"];

/** In the order the Access tab and a review show them. */
const GROUP_TITLES: Readonly<Record<AccessGroupKey, string>> = {
  reads: "Reads",
  "private-reads": "Private things it reads",
  creates: "Creates, changes and starts",
  asks: "People and tokens",
  files: "Files",
  tells: "Tells and opens",
  runs: "When it runs",
  sends: "Where it can send things",
};
const GROUP_KEYS = Object.keys(GROUP_TITLES) as readonly AccessGroupKey[];

export interface AccessGroupRows {
  readonly key: AccessGroupKey;
  readonly title: string;
  readonly rows: readonly ShelfToolAccess[];
}

/** The rows in their groups, a group without a row included. */
export function accessGroupsOf(rows: readonly ShelfToolAccess[]): readonly AccessGroupRows[] {
  return GROUP_KEYS.map((key) => ({
    key,
    title: GROUP_TITLES[key],
    rows: rows.filter((row) => shelfToolAccessEntry(row.key).group === key),
  }));
}

/** The settings a user may give, none past what the version asks for. */
export function settingsToGive({
  key,
  asks,
}: Pick<ShelfToolAccess, "key" | "asks">): readonly ShelfToolAccess["setting"][] {
  const { settings } = shelfToolAccessEntry(key);
  // They go from the least to the most.
  return asks === undefined ? settings : settings.slice(0, settings.indexOf(asks) + 1);
}

/** "11 allowed, 4 asked first, 1 off", without what counts none. */
export function settingCountWords(rows: readonly ShelfToolAccess[]): string {
  const count = (...settings: ShelfToolAccess["setting"][]): number =>
    rows.filter((row) => settings.includes(row.setting)).length;
  return [
    { count: count("allowed", "read-only", "read-and-write"), words: "allowed" },
    { count: count("asked"), words: "asked first" },
    { count: count("off"), words: "off" },
  ]
    .filter((each) => each.count > 0)
    .map((each) => `${each.count} ${each.words}`)
    .join(", ");
}
