import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import type { AttachmentChoice } from "./attachment-selection.ts";
import { AddedByTip } from "./remove-attachment-step.tsx";

/**
 * What a thumbnail of `name` is pressed by, around its picture: it opens the viewer, or, while the
 * list is a selection (`choice`), picks it; another user's is dimmed and says who added it.
 */
export function ThumbnailButton({
  name,
  choice,
  onView,
  children,
}: {
  readonly name: string;
  readonly choice?: AttachmentChoice;
  readonly onView: () => void;
  readonly children: ReactNode;
}): ReactNode {
  if (choice?.lockedBy !== undefined) {
    return (
      <AddedByTip by={choice.lockedBy}>
        <span
          className="attachment-thumbnail attachment-pick locked"
          role="checkbox"
          aria-checked={false}
          aria-disabled
          aria-label={`${name}, added by ${choice.lockedBy}`}
        >
          {children}
          <span className="attachment-thumbnail-by">
            <Icon name="user" size={11} />
            {choice.lockedBy}
          </span>
        </span>
      </AddedByTip>
    );
  }
  if (choice) {
    return (
      <button
        type="button"
        className={`attachment-thumbnail attachment-pick${choice.picked ? " picked" : ""}`}
        role="checkbox"
        aria-checked={choice.picked}
        aria-label={name}
        onClick={(event) => choice.onPick(event.shiftKey)}
      >
        {children}
        <span className="attachment-pick-box">
          {choice.picked && <Icon name="check" size={12} strokeWidth={3} />}
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      className="attachment-thumbnail"
      aria-label={`View ${name}`}
      onClick={onView}
    >
      {children}
    </button>
  );
}
