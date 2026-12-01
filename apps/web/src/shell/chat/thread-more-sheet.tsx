import { Icon, Sheet, SheetAction } from "@the-office/ui";
import type { ReactNode } from "react";
import { useDetails } from "../conversation/details-store.ts";

/**
 * What a Thread's head holds on a phone besides its way back and its title: the actions its wide
 * head spreads over icons. Each row is a plain button; a Sheet never holds a `role="menu"`, since an
 * open menu holds Escape back from every window.
 */
export function ThreadMoreSheet({
  open,
  title,
  newThreadBusy,
  deleteReason,
  onClose,
  onNewThread,
  onRename,
  onDelete,
}: {
  readonly open: boolean;
  /** The Thread's title. */
  readonly title: string;
  readonly newThreadBusy: boolean;
  /** Why the Thread can't be deleted now; undefined when it can. */
  readonly deleteReason: string | undefined;
  readonly onClose: () => void;
  readonly onNewThread: () => void;
  /** Absent for a Thread with no title of its own yet, which can't be renamed. */
  readonly onRename: (() => void) | undefined;
  readonly onDelete: () => void;
}): ReactNode {
  const details = useDetails();
  const doing = (action: () => void) => (): void => {
    onClose();
    action();
  };
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <SheetAction disabled={newThreadBusy} onSelect={doing(onNewThread)}>
        <Icon name="plus" size={18} />
        New thread
      </SheetAction>
      {onRename && (
        <SheetAction onSelect={doing(onRename)}>
          <Icon name="pencil" size={18} />
          Rename the Thread
        </SheetAction>
      )}
      <SheetAction pressed={details.on} onSelect={() => details.choose(!details.on)}>
        <Icon name="info" size={18} />
        Details
        <span className="thread-more-state">{details.on ? "On" : "Off"}</span>
      </SheetAction>
      <SheetAction danger disabled={deleteReason !== undefined} onSelect={doing(onDelete)}>
        <Icon name="trash-2" size={18} />
        Delete the Thread
      </SheetAction>
      {deleteReason && <p className="thread-more-reason">{deleteReason}</p>}
    </Sheet>
  );
}
