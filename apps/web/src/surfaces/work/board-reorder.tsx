import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";

/** At the top of the column being reordered: what the buttons do, and Done, which ends it. */
export function ReorderBar({ onDone }: { readonly onDone: () => void }): ReactNode {
  return (
    <div className="board-reorder-bar" role="status">
      <Icon name="arrow-up-down" size={16} />
      <span>Move a card up or down. Among another priority, it takes that priority.</span>
      <Button size="sm" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
