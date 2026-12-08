// Windows, drawers and sheets leave with an animation (docs/spec/4.1-ui-rules.md#windows), yet most
// callers unmount them outright (`{open && <SomeDialog />}`), and React gives a removed element no
// time to animate. So as one goes, an inert copy of it takes its place, gets the `leaving` class
// whose keyframes its stylesheet defines, and removes itself once they end. The copy is made in a
// ref callback's cleanup, which React runs while the element is still on the page, so it is taken
// as the user last saw it. No copy is made under reduced motion, or where no animation starts (no
// `leaving` keyframes, or no Web Animations API, as in jsdom): the element goes at once.
import { useCallback, type RefCallback, type RefObject } from "react";

export const LEAVING_CLASS = "leaving";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** Positions that keep an element in the page's flow, so its copy is pinned where it was. */
const IN_FLOW_POSITIONS = new Set(["static", "relative", "sticky"]);

interface LeavingSnapshot {
  readonly copy: HTMLElement;
  readonly place: DOMRect | undefined;
  readonly scrolled: readonly {
    readonly index: number;
    readonly top: number;
    readonly left: number;
  }[];
  readonly fields: readonly {
    readonly index: number;
    readonly value: string;
    readonly checked: boolean;
  }[];
}

/**
 * A ref callback for the root of something that leaves animated, keeping `ref` current for the
 * component's other uses of it. Stable for a given `ref`, so React detaches it only as the element goes.
 */
export function useLeavingRef<T extends HTMLElement>(ref: RefObject<T | null>): RefCallback<T> {
  return useCallback(
    (element: T | null) => {
      ref.current = element;
      if (element === null) return;
      return () => {
        ref.current = null;
        playLeaving(element);
      };
    },
    [ref],
  );
}

/** Plays `element`'s leaving animation on a copy of it, once it has left the page. */
export function playLeaving(element: HTMLElement): void {
  if (!canAnimate(element)) return;
  const parent = element.parentNode;
  const nextSibling = element.nextSibling;
  if (parent === null) return;
  const snapshot = snapshotOf(element);
  // After React's commit, before the browser paints: an element still on the page didn't leave, as
  // under StrictMode, which detaches and attaches every ref once more as it mounts.
  queueMicrotask(() => {
    if (element.isConnected || !parent.isConnected) return;
    showLeaving(snapshot, parent, nextSibling?.parentNode === parent ? nextSibling : null);
  });
}

function canAnimate(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (view === null || typeof element.getAnimations !== "function") return false;
  return !view.matchMedia?.(REDUCED_MOTION).matches;
}

function snapshotOf(element: HTMLElement): LeavingSnapshot {
  const copy = element.cloneNode(true) as HTMLElement;
  const style = getComputedStyle(element);
  const inFlow = style.display !== "contents" && IN_FLOW_POSITIONS.has(style.position);
  const originals = descendantsAndSelf(element);
  return {
    copy,
    place: inFlow ? element.getBoundingClientRect() : undefined,
    scrolled: originals.flatMap((original, index) =>
      original.scrollTop !== 0 || original.scrollLeft !== 0
        ? [{ index, top: original.scrollTop, left: original.scrollLeft }]
        : [],
    ),
    // What a field holds is a property, which cloning doesn't carry.
    fields: originals.flatMap((original, index) =>
      isField(original) ? [{ index, value: original.value, checked: isChecked(original) }] : [],
    ),
  };
}

function showLeaving(snapshot: LeavingSnapshot, parent: Node, before: Node | null): void {
  const { copy, place } = snapshot;
  const copies = descendantsAndSelf(copy);
  // Ids stay unique on the page, for labels and lookups that use them while the copy plays.
  for (const withId of copies) withId.removeAttribute("id");
  copy.setAttribute("inert", "");
  copy.setAttribute("aria-hidden", "true");
  copy.style.pointerEvents = "none";
  parent.insertBefore(copy, before);
  if (place) pinTo(copy, place);
  for (const { index, top, left } of snapshot.scrolled) {
    const scrolled = copies[index];
    if (scrolled === undefined) continue;
    scrolled.scrollTop = top;
    scrolled.scrollLeft = left;
  }
  for (const { index, value, checked } of snapshot.fields) {
    const field = copies[index];
    if (field === undefined || !isField(field)) continue;
    field.value = value;
    if (field instanceof HTMLInputElement) field.checked = checked;
  }
  copy.classList.add(LEAVING_CLASS);
  // An endless animation inside it, such as a spinner or a live dot, never ends, and its end time
  // (Infinity) as a timeout would fire at once: only the ones that end are waited for.
  const animations = copy.getAnimations({ subtree: true }).filter(ends);
  if (animations.length === 0) {
    copy.remove();
    return;
  }
  removeWhenDone(copy, animations);
}

/** Takes an element that sat in the page's flow out of it, where it was, so the page closes up at once. */
function pinTo(copy: HTMLElement, place: DOMRect): void {
  Object.assign(copy.style, {
    position: "fixed",
    margin: "0",
    boxSizing: "border-box",
    left: `${place.left}px`,
    top: `${place.top}px`,
    width: `${place.width}px`,
    height: `${place.height}px`,
  });
  // A transformed ancestor makes `fixed` relative to itself, so the copy is moved by what it missed.
  const landed = untransformedBoxOf(copy);
  copy.style.left = `${2 * place.left - landed.left}px`;
  copy.style.top = `${2 * place.top - landed.top}px`;
}

/**
 * The element's box without its own transform. A fresh copy restarts its entry animation, such as
 * a drawer's slide in from one width aside, and that offset is the copy's own, not an ancestor's.
 */
function untransformedBoxOf(element: HTMLElement): DOMRect {
  const { animation, transform } = element.style;
  element.style.animation = "none";
  element.style.transform = "none";
  const box = element.getBoundingClientRect();
  element.style.animation = animation;
  element.style.transform = transform;
  return box;
}

function endTimeOf(animation: Animation): number {
  return Number(animation.effect?.getComputedTiming().endTime ?? 0);
}

function ends(animation: Animation): boolean {
  return Number.isFinite(endTimeOf(animation));
}

function removeWhenDone(copy: HTMLElement, animations: readonly Animation[]): void {
  const longest = Math.max(...animations.map(endTimeOf));
  // An animation that never ends, cancelled or paused with the tab hidden, still lets the copy go.
  const remove = (): void => {
    clearTimeout(fallback);
    copy.remove();
  };
  const fallback = setTimeout(remove, longest);
  void Promise.allSettled(animations.map((animation) => animation.finished)).finally(remove);
}

function descendantsAndSelf(element: Element): Element[] {
  return [element, ...element.querySelectorAll("*")];
}

/** A field whose value can be given back; a file input's can't. */
function isField(
  element: Element,
): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  if (element instanceof HTMLInputElement) return element.type !== "file";
  return element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement;
}

function isChecked(field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): boolean {
  return field instanceof HTMLInputElement && field.checked;
}
