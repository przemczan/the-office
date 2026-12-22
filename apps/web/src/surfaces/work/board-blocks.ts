import type { TaskSummary } from "@the-office/contracts";
import { isQueued, type Column } from "./board-columns.ts";
import { groupKeyOf, NO_INITIATIVE } from "./board-groups.ts";

/** A column's item: an Initiative's block with its cards, or a card with no Initiative. */
export type ColumnItem =
  | {
      readonly kind: "block";
      /** Unique in its column, and kept while the block's cards come and go. */
      readonly key: string;
      readonly initiativeId: string;
      readonly cards: readonly TaskSummary[];
      /** In Queued: an earlier block holds cards of the same Initiative. */
      readonly continued: boolean;
    }
  | { readonly kind: "loose"; readonly card: TaskSummary };

export const BLOCK_REFUSAL =
  "A card moves only within its own block: the board doesn't change a Task's Initiative.";
export const LOOSE_REFUSAL =
  "A card with no Initiative moves only among the cards outside the blocks: the board doesn't change a Task's Initiative.";

/**
 * A column's cards, in the order they show (`cardsIn`), gathered by Initiative: each Initiative's
 * cards make one block, placed where its first card falls, its cards in the column's order; a card
 * with no Initiative stays loose in its place. `blockOf` names a card's block, `NO_INITIATIVE` for
 * none.
 */
export function columnBlocks(
  cards: readonly TaskSummary[],
  blockOf: (card: TaskSummary) => string = groupKeyOf,
): ColumnItem[] {
  const items: ColumnItem[] = [];
  const blocks = new Map<string, TaskSummary[]>();
  for (const card of cards) {
    const initiativeId = blockOf(card);
    if (initiativeId === NO_INITIATIVE) {
      items.push({ kind: "loose", card });
      continue;
    }
    const gathered = blocks.get(initiativeId);
    if (gathered) {
      gathered.push(card);
      continue;
    }
    const blockCards = [card];
    blocks.set(initiativeId, blockCards);
    items.push({
      kind: "block",
      key: initiativeId,
      initiativeId,
      cards: blockCards,
      continued: false,
    });
  }
  return items;
}

/**
 * Queued's cards, in the queue's order, which the blocks never change: only neighbouring cards of
 * one Initiative share a block, and each of its later blocks is `continued`.
 */
export function queuedBlocks(
  cards: readonly TaskSummary[],
  blockOf: (card: TaskSummary) => string = groupKeyOf,
): ColumnItem[] {
  const items: ColumnItem[] = [];
  const blocksMade = new Map<string, number>();
  let open: { readonly initiativeId: string; readonly cards: TaskSummary[] } | undefined;
  for (const card of cards) {
    const initiativeId = blockOf(card);
    if (initiativeId === NO_INITIATIVE) {
      open = undefined;
      items.push({ kind: "loose", card });
      continue;
    }
    if (open?.initiativeId === initiativeId) {
      open.cards.push(card);
      continue;
    }
    const nth = (blocksMade.get(initiativeId) ?? 0) + 1;
    blocksMade.set(initiativeId, nth);
    open = { initiativeId, cards: [card] };
    items.push({
      kind: "block",
      key: `${initiativeId}:${nth}`,
      initiativeId,
      cards: open.cards,
      continued: nth > 1,
    });
  }
  return items;
}

/** The cards a card dropped in the block `key` lands among: its cards, or the loose ones. */
export function cardsOfBlock(items: readonly ColumnItem[], key: string): TaskSummary[] {
  return items.flatMap((item) => {
    if (item.kind === "loose") return key === NO_INITIATIVE ? [item.card] : [];
    return item.initiativeId === key ? item.cards : [];
  });
}

/** Why a card of the block `from` can't be dropped in the block `over`; undefined when it can. */
export function blockDropRefusal(from: string, over: string): string | undefined {
  if (from === over) return undefined;
  return from === NO_INITIATIVE ? LOOSE_REFUSAL : BLOCK_REFUSAL;
}

/**
 * A block head's count: how many cards it holds, with its words. In Queued an Initiative can have
 * several blocks, so the words speak of the block, not of the column.
 */
export function blockCount(
  cards: readonly TaskSummary[],
  column: Column,
): { readonly shown: string; readonly words: string } {
  const where = isQueued(column) ? "this block" : column.label;
  return { shown: String(cards.length), words: `${cards.length} of its Tasks in ${where}` };
}
