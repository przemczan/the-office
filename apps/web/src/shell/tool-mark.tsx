import type { ShelfToolSummary } from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import "./tool-mark.css";

const ICON_SIZES = { tile: 20, head: 15, chip: 11 } as const;

/** A Shelf tool's mark, which stands for it everywhere: grey while it is switched off. */
export function ToolMark({
  tool: { icon, colour, state },
  size = "tile",
}: {
  readonly tool: Pick<ShelfToolSummary, "icon" | "colour"> &
    Partial<Pick<ShelfToolSummary, "state">>;
  readonly size?: keyof typeof ICON_SIZES;
}): ReactNode {
  return (
    <span
      className="tool-mark"
      data-size={size}
      data-colour={state === "switched-off" ? "grey" : colour}
      aria-hidden="true"
    >
      <Icon name={icon} size={ICON_SIZES[size]} />
    </span>
  );
}
