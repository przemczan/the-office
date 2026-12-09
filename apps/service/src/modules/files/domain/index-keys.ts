import { nameKey } from "./names.js";

// The index's keys (spec §2.17, "The index" and "Names"): `path_key` is unique per Files space, so
// two names one folder holds that differ only by case, written outside The Office, can't both take
// their path's key.

/**
 * What sets a clashing name's key apart from its folder's plain key for that name: a control
 * character, which no name The Office writes holds.
 */
export const CLASH_KEY_SEPARATOR = "\u0001";

/** A child of a folder as its key is chosen: its name, and the key the index holds it under now. */
export interface ChildToKey {
  readonly name: string;
  /** Undefined for a name the index doesn't hold yet. */
  readonly heldKey: string | undefined;
}

/** A child's key, and whether another name in its folder differs from it only by case. */
export interface ChildKey {
  readonly key: string;
  readonly clash: boolean;
}

/** The plain key of a name in the folder keyed `parentKey`, as `pathKey` makes it. */
export function plainChildKey(parentKey: string, name: string): string {
  return parentKey === "" ? nameKey(name) : `${parentKey}/${nameKey(name)}`;
}

/**
 * Each child's key, in the order given. A name alone under its name key takes the plain key, so a
 * path's key finds it. Of names that differ only by case, one keeps the plain key (the one the
 * index holds under it already, else the first by code point) and each other takes the plain key,
 * the separator and its exact name; their children's keys start with their own. All of them are
 * marked as clashing.
 */
export function childKeys(parentKey: string, children: readonly ChildToKey[]): ChildKey[] {
  const byNameKey = new Map<string, ChildToKey[]>();
  for (const child of children) {
    const plain = plainChildKey(parentKey, child.name);
    byNameKey.set(plain, [...(byNameKey.get(plain) ?? []), child]);
  }
  const plainHolders = new Map<string, ChildToKey>();
  for (const [plain, group] of byNameKey) {
    const holder =
      group.find((child) => child.heldKey === plain) ??
      group.toSorted((one, other) => byCodePoint(one.name, other.name))[0];
    if (holder !== undefined) plainHolders.set(plain, holder);
  }
  return children.map((child) => {
    const plain = plainChildKey(parentKey, child.name);
    const clash = (byNameKey.get(plain)?.length ?? 0) > 1;
    const key =
      plainHolders.get(plain) === child ? plain : `${plain}${CLASH_KEY_SEPARATOR}${child.name}`;
    return { key, clash };
  });
}

function byCodePoint(one: string, other: string): number {
  if (one === other) return 0;
  return one < other ? -1 : 1;
}
