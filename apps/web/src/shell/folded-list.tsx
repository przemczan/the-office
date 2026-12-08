import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import "./folded-list.css";

/** How many items a folded list shows before its fold. */
export const FOLDED_LIST_SHOWN = 20;

/** The fold's summary: "and 5 more". */
export function foldedMoreWords(count: number): string {
  return `and ${count} more`;
}

interface FoldedListProps<Item> {
  readonly items: readonly Item[];
  /** Each item as its `<li>`'s content. */
  readonly render: (item: Item, index: number) => ReactNode;
  /** Each item's key; its index when left out. */
  readonly keyOf?: (item: Item, index: number) => string;
  /** The class of both lists, the shown one and the folded one. */
  readonly className?: string;
  readonly "aria-label"?: string;
}

/**
 * A list showing its first 20 items, then "and <n> more", which opens the rest. Any list that can
 * grow long without a bound (a held call's list, a discard's paths) is drawn by it.
 */
export function FoldedList<Item>({
  items,
  render,
  keyOf = (_item, index) => String(index),
  className,
  "aria-label": label,
}: FoldedListProps<Item>): ReactNode {
  const itemsOf = (from: number, to?: number): ReactNode[] =>
    items.slice(from, to).map((item, offset) => {
      const index = from + offset;
      return <li key={keyOf(item, index)}>{render(item, index)}</li>;
    });
  const more = items.length - FOLDED_LIST_SHOWN;
  return (
    <>
      <ul className={className} aria-label={label}>
        {itemsOf(0, FOLDED_LIST_SHOWN)}
      </ul>
      {more > 0 && (
        <details className="folded-list-more">
          <summary>
            <Icon name="chevron-right" size={12} />
            {foldedMoreWords(more)}
          </summary>
          <ul className={className}>{itemsOf(FOLDED_LIST_SHOWN)}</ul>
        </details>
      )}
    </>
  );
}
