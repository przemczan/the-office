import { useSyncExternalStore } from "react";
import { createDroppedFoldStore, type DroppedFold } from "./dropped-fold.ts";

/** Whether the Roadmaps list's Archived fold is open: this browser's choice, as Dropped's is. */
export const ARCHIVED_ROADMAPS_FOLD_STORAGE_KEY = "the-office.roadmaps-archived-fold";

const store = createDroppedFoldStore(ARCHIVED_ROADMAPS_FOLD_STORAGE_KEY);

/** The Archived fold at the Roadmaps list's foot: folded at first, then as the user left it. */
export function useArchivedRoadmapsFold(): DroppedFold {
  const open = useSyncExternalStore(store.subscribe, store.open);
  return { open, toggle: () => store.remember(!open) };
}
