import { useSyncExternalStore } from "react";

/** Whether the rail is expanded is this browser's choice, never sent to the service. */
export const RAIL_EXPANDED_STORAGE_KEY = "the-office.rail-expanded";

/**
 * Whether the expanded rail lists a surface's sections is this browser's choice too, one per
 * surface. Work keeps the key it had when it was the only surface with sections.
 */
export const RAIL_SECTIONS_STORAGE_KEY = "the-office.rail-sections";

export function railSectionsStorageKey(surfaceLabel: string): string {
  return surfaceLabel === "Work"
    ? RAIL_SECTIONS_STORAGE_KEY
    : `${RAIL_SECTIONS_STORAGE_KEY}.${surfaceLabel.toLowerCase()}`;
}

/** One yes-or-no choice, in the shape React's `useSyncExternalStore` reads. */
interface FlagStore {
  value(): boolean;
  choose(value: boolean): void;
  subscribe(onChange: () => void): () => void;
}

/**
 * Keeps the choice in local storage, or for this page alone where storage is blocked. A kept value
 * that isn't a yes or a no is read as `fallback`.
 */
function createFlagStore(storageKey: string, fallback: boolean): FlagStore {
  const stored = (): boolean => {
    try {
      const kept = localStorage.getItem(storageKey);
      return kept === "true" ? true : kept === "false" ? false : fallback;
    } catch {
      return fallback;
    }
  };
  let current = stored();
  const listeners = new Set<() => void>();

  const update = (next: boolean): void => {
    current = next;
    for (const listener of listeners) listener();
  };
  // Another tab made the choice.
  const onStorage = (event: StorageEvent): void => {
    if (event.key !== null && event.key !== storageKey) return;
    update(stored());
  };

  return {
    value: () => current,
    choose: (next) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Storage is blocked: the choice lasts until the page is closed.
      }
      update(next);
    },
    subscribe: (onChange) => {
      if (listeners.size === 0) window.addEventListener("storage", onStorage);
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0) window.removeEventListener("storage", onStorage);
      };
    },
  };
}

/** Whether the rail shows its labels, in the shape React's `useSyncExternalStore` reads. */
export interface RailStore {
  /** True when the rail shows each item's label beside its icon. */
  expanded(): boolean;
  choose(expanded: boolean): void;
  subscribe(onChange: () => void): () => void;
}

/** Keeps the choice in local storage, or for this page alone where storage is blocked. */
export function createRailStore(): RailStore {
  const flag = createFlagStore(RAIL_EXPANDED_STORAGE_KEY, false);
  return { expanded: flag.value, choose: flag.choose, subscribe: flag.subscribe };
}

/** Whether the expanded rail lists a surface's sections, in the same shape. */
export interface RailSectionsStore {
  /** True when the expanded rail lists the sections under their surface. */
  shown(): boolean;
  choose(shown: boolean): void;
  subscribe(onChange: () => void): () => void;
}

/** Keeps the choice in local storage; the sections are shown until it is made. */
export function createRailSectionsStore(storageKey: string): RailSectionsStore {
  const flag = createFlagStore(storageKey, true);
  return { shown: flag.value, choose: flag.choose, subscribe: flag.subscribe };
}

const store = createRailStore();
const sectionsStores = new Map<string, RailSectionsStore>();

function sectionsStoreOf(surfaceLabel: string): RailSectionsStore {
  const storageKey = railSectionsStorageKey(surfaceLabel);
  let kept = sectionsStores.get(storageKey);
  if (kept === undefined) {
    kept = createRailSectionsStore(storageKey);
    sectionsStores.set(storageKey, kept);
  }
  return kept;
}

export interface RailExpansion {
  readonly expanded: boolean;
  readonly toggle: () => void;
}

/** The rail's state as this browser keeps it: icon-only until the user expands it. */
export function useRailExpansion(): RailExpansion {
  const expanded = useSyncExternalStore(store.subscribe, store.expanded);
  return { expanded, toggle: () => store.choose(!expanded) };
}

export interface RailSectionsFold {
  readonly shown: boolean;
  readonly toggle: () => void;
}

/** Whether the expanded rail lists a surface's sections, as this browser keeps it: shown at first. */
export function useRailSectionsFold(surfaceLabel: string): RailSectionsFold {
  const sectionsStore = sectionsStoreOf(surfaceLabel);
  const shown = useSyncExternalStore(sectionsStore.subscribe, sectionsStore.shown);
  return { shown, toggle: () => sectionsStore.choose(!shown) };
}
