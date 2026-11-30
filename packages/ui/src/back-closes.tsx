// What is open over the page on a phone (a window, a step, a sheet) adds one history entry, so the
// browser's Back closes the topmost of them first. packages/ui doesn't know the router: the host
// provides the history through `BackClosesProvider`, and without one nothing is added, so tests and
// other hosts are unaffected. Each layer marks its entry by copying `history.state` and adding its
// id to `layers`, never replacing the state, as the router and the chat's drawers keep theirs there.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from "react";
import { usePhone } from "./phone.ts";

/** The history a host gives the layers over its page. */
export interface BackLayers {
  /** Adds an entry marked with `id`, on top of the current one. */
  push(id: string): void;
  /** Whether the current entry is `id`'s own, with no layer over it. */
  isTop(id: string): boolean;
  back(): void;
  /** Calls `onLeft` once when the browser leaves `id`'s entry by Back; returns a stop. */
  watch(id: string, onLeft: () => void): () => void;
  /** Clears `id`'s mark from the current entry after its parent closed it. */
  release(id: string): void;
}

const NO_LAYERS: BackLayers = {
  push: () => {},
  isTop: () => false,
  back: () => {},
  watch: () => () => {},
  release: () => {},
};

const BackClosesContext = createContext<BackLayers>(NO_LAYERS);

export function BackClosesProvider({
  layers,
  children,
}: {
  readonly layers: BackLayers;
  readonly children: ReactNode;
}): ReactNode {
  return <BackClosesContext.Provider value={layers}>{children}</BackClosesContext.Provider>;
}

const LAYERS_KEY = "officeLayers";
const DEPTH_KEY = "officeLayerDepth";

function layersOf(state: unknown): readonly string[] {
  if (typeof state !== "object" || state === null) return [];
  const marked = (state as Record<string, unknown>)[LAYERS_KEY];
  return Array.isArray(marked) ? marked.filter((id): id is string => typeof id === "string") : [];
}

/**
 * How many entries layers added over the page's own to reach the entry of `state`. A layer its
 * parent closed leaves its entry (only its mark is cleared), so going back this many, plus one,
 * leaves the page's own entry too.
 */
export function layerDepthOf(state: unknown): number {
  if (typeof state !== "object" || state === null) return 0;
  const depth = (state as Record<string, unknown>)[DEPTH_KEY];
  return typeof depth === "number" ? depth : 0;
}

function stateWithLayers(
  layers: readonly string[],
  depth = layerDepthOf(window.history.state),
): Record<string, unknown> {
  const current: unknown = window.history.state;
  const kept = typeof current === "object" && current !== null ? current : {};
  return { ...kept, [LAYERS_KEY]: layers, [DEPTH_KEY]: depth };
}

const watchers = new Map<string, () => void>();

function closeLeftLayers(): void {
  const open = layersOf(window.history.state);
  for (const [id, onLeft] of watchers) {
    if (open.includes(id)) continue;
    watchers.delete(id);
    onLeft();
  }
}

/**
 * The layers kept in the browser's history, which the shell provides. `flushPending` writes a
 * navigation the host's router has queued but not yet put in the history: a layer's own write
 * landing before it, as a window closed by the link it follows, would leave the router on the page
 * it left while the address shows the new one.
 */
export function browserHistoryLayers(flushPending: () => void = () => {}): BackLayers {
  return {
    push(id) {
      flushPending();
      const layers = [...layersOf(window.history.state), id];
      window.history.pushState(stateWithLayers(layers, layerDepthOf(window.history.state) + 1), "");
    },
    isTop(id) {
      flushPending();
      return layersOf(window.history.state).at(-1) === id;
    },
    back: () => window.history.back(),
    watch(id, onLeft) {
      if (watchers.size === 0) window.addEventListener("popstate", closeLeftLayers);
      watchers.set(id, onLeft);
      return () => {
        watchers.delete(id);
        if (watchers.size === 0) window.removeEventListener("popstate", closeLeftLayers);
      };
    },
    release(id) {
      flushPending();
      const layers = layersOf(window.history.state);
      if (!layers.includes(id)) return;
      window.history.replaceState(stateWithLayers(layers.filter((layer) => layer !== id)), "");
    },
  };
}

/**
 * While `open` on a phone, adds one history entry, and Back closes the layer by calling `onClose`.
 * Returns what × , Close, Escape and a press outside call: it goes back when the layer's entry is
 * the current one, which ends in `onClose`, and closes directly otherwise. A close the parent makes,
 * such as a Submit or a link to another page, never goes back: it only clears the layer's mark, so a
 * navigation it made keeps the page it went to. A replace navigation closes nothing.
 */
export function useBackCloses(open: boolean, onClose: () => void): () => void {
  const layers = useContext(BackClosesContext);
  const phone = usePhone();
  const id = useId();
  const active = open && phone;
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });
  useEffect(() => {
    if (!active) return;
    layers.push(id);
    const stopWatching = layers.watch(id, () => latestClose.current());
    return () => {
      stopWatching();
      layers.release(id);
    };
  }, [active, layers, id]);
  return useCallback(() => {
    if (active && layers.isTop(id)) layers.back();
    else latestClose.current();
  }, [active, layers, id]);
}
