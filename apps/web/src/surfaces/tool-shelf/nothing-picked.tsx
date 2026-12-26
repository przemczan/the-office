import type { ShelfToolAccess } from "@the-office/contracts";
import { TextButton } from "@the-office/ui";
import type { ReactNode } from "react";
import { rowsWithNothingPicked } from "./row-projects.ts";

/** "2 rows have nothing picked yet", which leads to the first; nothing while each has its Projects. */
export function NothingPicked({
  rows,
  onLead,
}: {
  readonly rows: readonly ShelfToolAccess[];
  readonly onLead: () => void;
}): ReactNode {
  const { length } = rowsWithNothingPicked(rows);
  if (length === 0) return null;
  return (
    <TextButton className="tool-nothing-picked" onClick={onLead}>
      {length === 1 ? "1 row has" : `${length} rows have`} nothing picked yet
    </TextButton>
  );
}

/** Focuses the first own choice with nothing picked, which scrolls it into view. */
export function focusFirstNothingPicked(shown: ParentNode | null): void {
  shown?.querySelector<HTMLElement>(".tool-own-choice[data-nothing-picked]")?.focus();
}
