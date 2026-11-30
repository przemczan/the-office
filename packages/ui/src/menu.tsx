// The design system's `Menu`, which on a phone opens its items as a `Sheet` instead of a dropdown
// (docs/spec/4.1-ui-rules.md#menus-drawn-over-the-page): the items are 48px buttons, with their
// headings as paragraphs and their dividers as rules. Never `role="menu"` in a sheet, as an open
// menu holds Escape back from every window (sheet.tsx).
import { isValidElement, useState, type JSX, type ReactNode } from "react";
import {
  Menu as DesignSystemMenu,
  type MenuItem,
  type MenuProps as DesignSystemMenuProps,
} from "../../../design-system/components/overlays/Menu.jsx";
import { usePhone } from "./phone.ts";
import { Sheet, SheetAction } from "./sheet.tsx";

export type { MenuItem };

export interface MenuProps extends DesignSystemMenuProps {
  /** Names the sheet on a phone; left out, the trigger's own name. */
  readonly title?: string;
}

/** The accessible name of a trigger such as an `IconButton`, for a sheet nothing else names. */
function triggerName(trigger: ReactNode): string {
  if (isValidElement<{ label?: unknown }>(trigger) && typeof trigger.props.label === "string") {
    return trigger.props.label;
  }
  return "Menu";
}

// The open state lives here, not in either rendering, so a menu open while the window crosses the
// phone width stays open, as a sheet or as a dropdown.
export function Menu({ title, open: held, onOpenChange, ...props }: MenuProps): JSX.Element {
  const phone = usePhone();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = held ?? ownOpen;
  const setOpen = (next: boolean): void => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  return phone ? (
    <MenuSheet title={title} {...props} open={open} setOpen={setOpen} />
  ) : (
    <DesignSystemMenu {...props} open={open} onOpenChange={setOpen} />
  );
}

function MenuSheet({
  title,
  trigger,
  items = [],
  style,
  open,
  setOpen,
}: Omit<MenuProps, "open" | "onOpenChange"> & {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
}): JSX.Element {
  return (
    <div style={{ position: "relative", display: "inline-flex", ...style }}>
      <span style={{ display: "inline-flex" }} onClick={() => setOpen(!open)}>
        {trigger}
      </span>
      <Sheet open={open} title={title ?? triggerName(trigger)} onClose={() => setOpen(false)}>
        {items.map((item, index) => (
          <MenuSheetItem key={index} item={item} close={() => setOpen(false)} />
        ))}
      </Sheet>
    </div>
  );
}

function MenuSheetItem({
  item,
  close,
}: {
  readonly item: MenuItem;
  readonly close: () => void;
}): JSX.Element {
  if (item.divider) return <hr className="sheet-divider" />;
  if (item.heading) return <p className="sheet-heading-row">{item.heading}</p>;
  return (
    <SheetAction
      danger={item.danger}
      disabled={item.disabled}
      onSelect={() => {
        close();
        item.onSelect?.();
      }}
    >
      {item.icon}
      {item.label}
    </SheetAction>
  );
}
