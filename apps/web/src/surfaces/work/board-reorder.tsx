import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";

/** At the top of the column being reordered: what the buttons do, and Done, which ends it. */
export function ReorderBar({
  inQueue,
  onDone,
}: {
  /** The column is Queued, whose order is the queue's and has no priorities. */
  readonly inQueue: boolean;
  readonly onDone: () => void;
}): ReactNode {
  return (
    <div className="board-reorder-bar" role="status">
      <Icon name="arrow-up-down" size={16} />
      <span>
        {inQueue
          ? "Move a card up or down in the queue. It moves together with its blockers."
          : "Move a card up or down. Among another priority, it takes that priority."}
      </span>
      <Button size="sm" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
