import type { TaskPlacement, TaskSummary } from "@the-office/contracts";

/**
 * Where a card dropped just before `beforeId`, or at the column's end, lands; undefined when it
 * stays where it is. `cards` are the column's cards on show: the neighbours are the ones the user
 * dropped between, never a Task the filters hide, which may have moved on since this list was read.
 */
export function placementAmong(
  cards: readonly TaskSummary[],
  task: TaskSummary,
  beforeId: string | undefined,
): TaskPlacement | undefined {
  if (beforeId === task.id) return undefined;
  const others = cards.filter(({ id }) => id !== task.id);
  const at = beforeId === undefined ? others.length : others.findIndex(({ id }) => id === beforeId);
  if (at < 0) return undefined;
  const above = others[at - 1]?.id ?? null;
  const previous = cards[cards.findIndex(({ id }) => id === task.id) - 1]?.id ?? null;
  return above === previous ? undefined : { above, below: others[at]?.id ?? null };
}

/**
 * Whether a card dropped on `hoveredId` lands after it: the card is dragged down, so it takes the
 * hovered card's place, as a card dragged up does by landing before it.
 */
export function landsAfter(
  cards: readonly TaskSummary[],
  task: TaskSummary,
  hoveredId: string,
): boolean {
  const from = cards.findIndex(({ id }) => id === task.id);
  return from >= 0 && cards.findIndex(({ id }) => id === hoveredId) > from;
}

/** The card a drop on `hoveredId` lands before; undefined for the end of `cards`. */
export function landingBeforeHovered(
  cards: readonly TaskSummary[],
  task: TaskSummary,
  hoveredId: string,
): string | undefined {
  if (!landsAfter(cards, task, hoveredId)) return hoveredId;
  return cards[cards.findIndex(({ id }) => id === hoveredId) + 1]?.id;
}

/**
 * Where `task` lands one step up or down among `cards`, the cards it moves among, in their order;
 * undefined at either end, or when the card isn't among them.
 */
export function placementByStep(
  cards: readonly TaskSummary[],
  task: TaskSummary,
  step: "up" | "down",
): TaskPlacement | undefined {
  const at = cards.findIndex(({ id }) => id === task.id);
  if (at < 0) return undefined;
  if (step === "up") return at === 0 ? undefined : placementAmong(cards, task, cards[at - 1]?.id);
  // Just before the card two below it: the one below it is passed, and none means the end.
  return at === cards.length - 1 ? undefined : placementAmong(cards, task, cards[at + 2]?.id);
}
