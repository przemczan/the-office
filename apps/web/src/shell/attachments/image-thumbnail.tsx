import { Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import type { AttachmentChoice } from "./attachment-selection.ts";
import { IMAGE_REMOVED } from "./attachment-viewer.tsx";
import { ThumbnailButton } from "./thumbnail-button.tsx";
import { useAttachmentContentUrl } from "./use-attachment-content-url.ts";

/**
 * An image Attachment at the thumbnail size, opening the viewer on a press. A message's image
 * (`mayBeRemoved`) points at an Attachment that can be removed after it was sent: one that can't be
 * loaded says so in its place rather than showing a broken image. An Attachment listed with its
 * owner still exists, so it always stays a thumbnail to open, whatever its bytes. While the list is
 * a selection (`choice`), a press picks it, or, for another user's, it is dimmed and says who added it.
 */
export function ImageThumbnail({
  image,
  mayBeRemoved = false,
  choice,
  onView,
}: {
  readonly image: { readonly id: string; readonly name: string };
  readonly mayBeRemoved?: boolean;
  readonly choice?: AttachmentChoice;
  readonly onView: () => void;
}): ReactNode {
  const src = useAttachmentContentUrl(image.id);
  const [failed, setFailed] = useState<string>();
  if (mayBeRemoved && failed === src) {
    return (
      <span className="attachment-thumbnail attachment-thumbnail-removed" title={image.name}>
        <Icon name="image-off" size={14} />
        {IMAGE_REMOVED}
      </span>
    );
  }
  return (
    <ThumbnailButton name={image.name} {...(choice && { choice })} onView={onView}>
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={mayBeRemoved ? () => setFailed(src) : undefined}
      />
    </ThumbnailButton>
  );
}
