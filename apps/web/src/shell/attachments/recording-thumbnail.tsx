import { Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import type { AttachmentChoice } from "./attachment-selection.ts";
import { recordingLength } from "./pictures-and-recordings.ts";
import { ThumbnailButton } from "./thumbnail-button.tsx";
import { useAttachmentContentUrl } from "./use-attachment-content-url.ts";

/**
 * A recording at the thumbnail size: its first frame under a play mark, with its length once the
 * browser has read it. A press opens the viewer, or picks it while the list is a selection.
 */
export function RecordingThumbnail({
  recording,
  choice,
  onView,
}: {
  readonly recording: { readonly id: string; readonly name: string };
  readonly choice?: AttachmentChoice;
  readonly onView: () => void;
}): ReactNode {
  const src = useAttachmentContentUrl(recording.id);
  const [length, setLength] = useState<string>();
  return (
    <ThumbnailButton
      name={`${recording.name}, a recording${length === undefined ? "" : ` of ${length}`}`}
      {...(choice && { choice })}
      onView={onView}
    >
      {/* Safari draws a frame only once it has sought to a time. */}
      <video
        src={`${src}#t=0.001`}
        preload="metadata"
        muted
        playsInline
        tabIndex={-1}
        aria-hidden
        onLoadedMetadata={(event) => setLength(recordingLength(event.currentTarget.duration))}
      />
      <span className="attachment-thumbnail-play">
        <Icon name="play" size={14} />
      </span>
      {length !== undefined && choice?.lockedBy === undefined && (
        <span className="attachment-thumbnail-length">{length}</span>
      )}
    </ThumbnailButton>
  );
}
