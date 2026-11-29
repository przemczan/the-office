import type { Attachment } from "@the-office/contracts";
import { Button, Dialog, Icon } from "@the-office/ui";
import { useEffect, useState, type ReactNode } from "react";
import { dayAndClockOf } from "../time.ts";
import { AttachmentDownloadLink } from "./attachment-download-link.tsx";
import {
  NO_REMOVAL,
  WithRemoveStep,
  type AttachmentRemoval,
  type RemoveParts,
} from "./remove-attachment-step.tsx";
import { useAttachmentAuthors } from "./use-attachment-authors.ts";
import { useAttachmentContentUrl } from "./use-attachment-content-url.ts";

/**
 * An image a message carried, which isn't an Attachment of a Task: its Attachment's id for its
 * content, and who sent it when, in the words the log shows them.
 */
export interface MessageImageShown {
  readonly kind: "message-image";
  readonly id: string;
  readonly name: string;
  readonly writer: string;
  readonly at: string;
}

/** An image the viewer steps to, with the round it came in when there are several. */
export interface ViewedImage {
  readonly image: Attachment | MessageImageShown;
  readonly roundName: string | undefined;
}

/** What a removed image shows in place of its picture. */
export const IMAGE_REMOVED = "Image removed";

/**
 * One image at full size, stepping through `images` by Previous and Next or the ← → keys; Esc
 * closes it. Opened from its record's list (`removal`), it ends with Remove: for the signed-in
 * user's own image, which then steps on to the next image or closes after the last.
 */
export function AttachmentViewer({
  images,
  index,
  onStep,
  removal,
  onClose,
}: {
  readonly images: readonly ViewedImage[];
  readonly index: number;
  readonly onStep: (index: number) => void;
  readonly removal?: AttachmentRemoval;
  readonly onClose: () => void;
}): ReactNode {
  const authors = useAttachmentAuthors();
  const viewed = images[index];
  const original = useAttachmentContentUrl(viewed?.image.id ?? "");
  // The address an image failed to load from.
  const [failed, setFailed] = useState<string>();
  const hasPrevious = index > 0;
  const hasNext = index < images.length - 1;
  useEffect(() => {
    const step = (event: KeyboardEvent): void => {
      // Alt+← is the browser's Back, not a step.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft" && hasPrevious) onStep(index - 1);
      if (event.key === "ArrowRight" && hasNext) onStep(index + 1);
    };
    window.addEventListener("keydown", step);
    return () => window.removeEventListener("keydown", step);
  }, [index, hasPrevious, hasNext, onStep]);
  if (!viewed) return null;
  const { image, roundName } = viewed;
  // Only a message's image can point at an Attachment removed since; one listed with its owner
  // exists, so a picture that won't load still offers its original and download.
  const removed = image.kind === "message-image" && failed === original;
  const by =
    image.kind === "message-image"
      ? `Sent by ${image.writer}, ${dayAndClockOf(image.at)}`
      : `Added by ${authors.whoAdded(image)}, ${dayAndClockOf(image.addedAt)}`;
  const dialog = ({ removeButton, step }: RemoveParts): ReactNode => (
    <Dialog
      size="extra-large"
      maximizable
      title={image.name}
      onClose={onClose}
      {...(step && { step })}
      actions={
        <>
          <Button
            variant="secondary"
            iconLeft={<Icon name="chevron-left" size={14} />}
            disabled={!hasPrevious}
            onClick={() => onStep(index - 1)}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            iconRight={<Icon name="chevron-right" size={14} />}
            disabled={!hasNext}
            onClick={() => onStep(index + 1)}
          >
            Next
          </Button>
          {removeButton}
          <span className="dialog-hint">← → to step, Esc to close</span>
        </>
      }
    >
      <figure className="attachment-viewer">
        {removed ? (
          <p className="attachment-viewer-removed">
            <Icon name="image-off" size={16} />
            {IMAGE_REMOVED}
          </p>
        ) : (
          <img
            className="attachment-viewer-image"
            src={original}
            alt={image.name}
            onError={() => setFailed(original)}
          />
        )}
        <figcaption className="attachment-viewer-caption">
          <span>
            {index + 1} of {images.length}
            {roundName !== undefined && ` · ${roundName}`} · {by}
          </span>
          {!removed && (
            <span className="attachment-viewer-links">
              <a href={original} target="_blank" rel="noopener noreferrer">
                <Icon name="external-link" size={14} />
                Open the original
              </a>
              <AttachmentDownloadLink file={image} />
            </span>
          )}
        </figcaption>
      </figure>
    </Dialog>
  );
  return removal && image.kind !== "message-image" ? (
    <WithRemoveStep
      attachment={image}
      removal={{
        ...removal,
        kind: image.kind,
        lockedBy: authors.isYours(image) ? undefined : authors.whoAdded(image),
      }}
    >
      {dialog}
    </WithRemoveStep>
  ) : (
    dialog(NO_REMOVAL)
  );
}
