import type { KeyboardEvent } from "react";

/** The place a key moves to among `count`, from `at`; undefined for a key that doesn't move. */
export function steppedTo(key: string, at: number, count: number): number | undefined {
  const last = count - 1;
  if (count === 0) return undefined;
  if (key === "ArrowLeft") return Math.max(0, at - 1);
  if (key === "ArrowRight") return Math.min(last, at + 1);
  if (key === "Home") return 0;
  if (key === "End") return last;
  return undefined;
}

/**
 * A chart is one tab stop: these props, on its root, make it one whose Left and Right go through
 * what it draws, Home and End to the first and the last.
 */
export function chartStepsProps({
  count,
  picked,
  onPick,
}: {
  readonly count: number;
  readonly picked: number;
  readonly onPick: (index: number) => void;
}): {
  readonly tabIndex: 0;
  readonly role: "group";
  readonly onKeyDown: (event: KeyboardEvent) => void;
} {
  return {
    tabIndex: 0,
    role: "group",
    onKeyDown: (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const next = steppedTo(event.key, picked, count);
      if (next === undefined) return;
      event.preventDefault();
      onPick(next);
    },
  };
}
