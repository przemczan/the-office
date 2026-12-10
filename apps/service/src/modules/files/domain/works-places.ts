import { nameKey } from "./names.js";
import { isAtOrBelow } from "./project-space.js";

/**
 * Where a Files space write lands (spec §2.17, "The work's places"): in the Thread's work's places,
 * or elsewhere, which Write files rules by its own value.
 */
export type WritePlaceKind = "works-places" | "elsewhere";

/**
 * One of the work's places as it is now: a Project space's folder or a file or folder a user linked
 * to the work, by its entry's id in the Files space that holds it now and its key in the index,
 * null while it isn't in the index (in the bin, or gone).
 */
export interface WorksPlace {
  readonly filesSpaceId: string;
  readonly entryId: string;
  readonly pathKey: string | null;
}

/** A place a call touches: an entry by its id, its key in the index, or both. */
export interface PlaceTouched {
  readonly filesSpaceId: string;
  readonly entryId?: string;
  /** Null when it has none, as for an entry not in the index. */
  readonly pathKey: string | null;
  /**
   * A Keep both: onto a name already there it lands beside it, at a numbered name, so a place at
   * that very key doesn't hold it; only a place it is below does.
   */
  readonly keepsBoth?: boolean;
}

/**
 * Whether `touched` is one of `places` or below one: the same entry, or at or below its folder's
 * key in the same Files space (strictly below for a Keep both). Nothing is in a work with no
 * places, as a chat's.
 */
export function placeOf(places: readonly WorksPlace[], touched: PlaceTouched): WritePlaceKind {
  const inside = places.some(
    (place) =>
      place.filesSpaceId === touched.filesSpaceId &&
      ((touched.entryId !== undefined && place.entryId === touched.entryId) ||
        (place.pathKey !== null &&
          touched.pathKey !== null &&
          isAtOrBelow(touched.pathKey, place.pathKey) &&
          !(touched.keepsBoth === true && touched.pathKey === place.pathKey))),
  );
  return inside ? "works-places" : "elsewhere";
}

/** The key of `name` in the folder whose key is `folderKey`; the root's key is "". */
export function childKey(folderKey: string, name: string): string {
  return folderKey === "" ? nameKey(name) : `${folderKey}/${nameKey(name)}`;
}
