import { Link } from "@tanstack/react-router";
import type { Initiative, TaskSummary } from "@the-office/contracts";
import { Button, Icon, PlainMark } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { blockCount } from "./board-blocks.ts";
import type { Column } from "./board-columns.ts";
import { InitiativePausedBadge } from "./initiative-pause.tsx";

export interface InitiativeBlockProps {
  readonly initiative: Pick<Initiative, "id" | "name" | "pausedAt">;
  readonly column: Column;
  /** The block's cards the column shows, in its order. */
  readonly cards: readonly TaskSummary[];
  /** An earlier block of the column holds cards of the same Initiative. */
  readonly continued?: boolean;
  /** Its Initiative's head is hovered or focused, in this column or another. */
  readonly outlined: boolean;
  /** A card of this block is dragged: where it can land. */
  readonly landing: boolean;
  /** The head was hovered or focused (the Initiative's id), or left (undefined). */
  readonly onOutline: (initiativeId: string | undefined) => void;
  /** Draws one of the cards, as the board does. */
  readonly renderCard: (card: TaskSummary) => ReactNode;
  /** Every card shows, folded or not: the column is Queued, or being reordered. */
  readonly showAll?: boolean;
  /** What dragging the block by its head does; left out, the head doesn't drag. */
  readonly drag?: { readonly onStart: () => void; readonly onEnd: () => void };
}

/** Done folds a block of more than one card; every other column, a block of more than three. */
function foldingFrom(column: Column): number {
  return column.key === "done" ? 1 : 3;
}

/**
 * An Initiative's cards in one column (docs/design/board-initiative-blocks.html): a group named by
 * the Initiative, never a region or a heading, so the column stays the board's region and its `h3`
 * the only heading.
 */
export function InitiativeBlock({
  initiative,
  column,
  cards,
  continued = false,
  outlined,
  landing,
  onOutline,
  renderCard,
  showAll = false,
  drag,
}: InitiativeBlockProps): ReactNode {
  const [unfolded, setUnfolded] = useState(false);
  const count = blockCount(cards, column);
  const foldable = !showAll && cards.length > foldingFrom(column);
  const shown = foldable && !unfolded ? cards.slice(0, 1) : cards;
  const classes = ["initiative-block", outlined && "outlined", landing && "drop-ok"]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={classes}
      role="group"
      aria-label={continued ? `${initiative.name}, continued` : initiative.name}
      data-initiative-block={initiative.id}
    >
      <div
        className="initiative-block-head"
        draggable={drag !== undefined}
        onDragStart={(event) => {
          if (!drag) return;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", initiative.name);
          drag.onStart();
        }}
        onDragEnd={drag?.onEnd}
        onMouseEnter={() => onOutline(initiative.id)}
        onMouseLeave={() => onOutline(undefined)}
        onFocus={() => onOutline(initiative.id)}
        onBlur={() => onOutline(undefined)}
      >
        <Link
          to="/work/initiatives/$initiativeId"
          params={{ initiativeId: initiative.id }}
          className="initiative-block-name"
          draggable={false}
        >
          <Icon name="flag" size={12} />
          <span>{initiative.name}</span>
        </Link>
        {continued && <span className="initiative-block-continued">continued</span>}
        <InitiativePausedBadge initiative={initiative} size="sm" />
        <PlainMark words={count.words} className="initiative-block-count">
          {count.shown}
        </PlainMark>
      </div>
      <div className="initiative-block-cards">{shown.map(renderCard)}</div>
      {foldable && (
        <Button
          variant="ghost"
          size="sm"
          fullWidth
          iconLeft={<Icon name={unfolded ? "chevron-up" : "chevron-down"} size={14} />}
          aria-expanded={unfolded}
          onClick={() => setUnfolded(!unfolded)}
        >
          {unfolded ? "Show fewer" : `Show ${cards.length - 1} more`}
        </Button>
      )}
    </div>
  );
}
