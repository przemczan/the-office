import { shelfToolAccessEntry, type ShelfToolAccess } from "@the-office/contracts";

type AccessGroupKey = ReturnType<typeof shelfToolAccessEntry>["group"];

/** In the order the Access tab and a review show them. */
const GROUP_TITLES: Readonly<Record<AccessGroupKey, string>> = {
  reads: "Reads",
  creates: "Creates, changes and starts",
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

/** "11 allowed, 4 asked first, 1 off", without what counts none. */
export function settingCountWords(rows: readonly ShelfToolAccess[]): string {
  const count = (setting: ShelfToolAccess["setting"]): number =>
    rows.filter((row) => row.setting === setting).length;
  return [
    { count: count("allowed"), words: "allowed" },
    { count: count("asked"), words: "asked first" },
    { count: count("off"), words: "off" },
  ]
    .filter((each) => each.count > 0)
    .map((each) => `${each.count} ${each.words}`)
    .join(", ");
}
