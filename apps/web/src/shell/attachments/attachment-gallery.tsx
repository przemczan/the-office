import { isRecording, type Attachment } from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { AttachmentChips } from "./attachment-chips.tsx";
import { roundName, type AttachmentRound } from "./attachment-rounds.ts";
import type { AttachmentChoice, AttachmentPicking } from "./attachment-selection.ts";
import { AttachmentViewer, type ViewedImage } from "./attachment-viewer.tsx";
import { ImageThumbnail } from "./image-thumbnail.tsx";
import { isPictureOrRecording } from "./pictures-and-recordings.ts";
import { RecordingThumbnail } from "./recording-thumbnail.tsx";
import type { AttachmentRemoval } from "./remove-attachment-step.tsx";
import { useAttachmentAuthors } from "./use-attachment-authors.ts";

/**
 * Attachments by round: each round's images and recordings as thumbnails that open the viewer, then
 * its other Attachments as chips. With several rounds, the newest is open at the top and the earlier
 * ones folded under their headings; with one, no heading. The viewer steps through every image and
 * recording shown, oldest first. Nothing when there are no Attachments.
 *
 * Given `selection`, the gallery is a selection instead: a press picks an Attachment the signed-in
 * user added, and another's is dimmed, saying who added it. Given `removal`, it is a record's own
 * list, so what opens from it offers Remove.
 */
export function AttachmentGallery({
  rounds,
  selection,
  removal,
}: {
  readonly rounds: readonly AttachmentRound[];
  readonly selection?: AttachmentPicking;
  readonly removal?: AttachmentRemoval;
}): ReactNode {
  const authors = useAttachmentAuthors();
  const choose =
    selection &&
    ((attachment: Attachment): AttachmentChoice => ({
      picked: selection.picked.has(attachment.id),
      lockedBy: authors.isYours(attachment) ? undefined : authors.whoAdded(attachment),
      onPick: (shift) => selection.onPick(attachment.id, shift),
    }));
  const shown = rounds.filter(({ attachments }) => attachments.length > 0);
  const headed = shown.length > 1;
  const images: ViewedImage[] = shown.flatMap((round) =>
    round.attachments
      .filter(isPictureOrRecording)
      .map((image) => ({ image, roundName: headed ? roundName(round) : undefined })),
  );
  const [viewing, setViewing] = useState<number>();
  const view = (image: Attachment): void =>
    setViewing(images.findIndex((viewed) => viewed.image.id === image.id));
  // The image viewed was the last one and is removed: the viewer is done.
  const gone = viewing !== undefined && viewing >= images.length;
  if (gone) setViewing(undefined);
  if (shown.length === 0) return null;
  return (
    <div className="attachment-gallery">
      {headed ? (
        shown
          .toReversed()
          .map((round, index) => (
            <RoundSection
              key={roundName(round)}
              round={round}
              newest={index === 0}
              choose={choose}
              removal={removal}
              onView={view}
            />
          ))
      ) : (
        <RoundContent
          attachments={shown[0]?.attachments ?? []}
          choose={choose}
          removal={removal}
          onView={view}
        />
      )}
      {viewing !== undefined && !gone && (
        <AttachmentViewer
          images={images}
          index={viewing}
          onStep={setViewing}
          {...(removal && { removal })}
          onClose={() => setViewing(undefined)}
        />
      )}
    </div>
  );
}

function RoundSection({
  round,
  newest,
  choose,
  removal,
  onView,
}: {
  readonly round: AttachmentRound;
  readonly newest: boolean;
  readonly choose: ((attachment: Attachment) => AttachmentChoice) | undefined;
  readonly removal: AttachmentRemoval | undefined;
  readonly onView: (image: Attachment) => void;
}): ReactNode {
  const name = roundName(round);
  const sentBackWith = round.kind === "round" ? round.sentBackWith : null;
  // A folded round says how many it has picked, so nothing is removed unseen.
  const picked = round.attachments.filter((attachment) => choose?.(attachment).picked).length;
  return (
    <details className="attachment-round" open={newest} aria-label={name}>
      <summary className="attachment-round-heading" title={sentBackWith ?? undefined}>
        <span className="attachment-round-chevron">
          <Icon name="chevron-right" size={14} />
        </span>
        <span className="attachment-round-name">{name}</span>
        {sentBackWith !== null && (
          <span className="attachment-round-feedback">Sent back: {sentBackWith}</span>
        )}
        {picked > 0 && <span className="attachment-round-picked">{picked} picked</span>}
      </summary>
      <RoundContent
        attachments={round.attachments}
        choose={choose}
        removal={removal}
        onView={onView}
      />
    </details>
  );
}

function RoundContent({
  attachments,
  choose,
  removal,
  onView,
}: {
  readonly attachments: readonly Attachment[];
  readonly choose: ((attachment: Attachment) => AttachmentChoice) | undefined;
  readonly removal: AttachmentRemoval | undefined;
  readonly onView: (image: Attachment) => void;
}): ReactNode {
  const images = attachments.filter(isPictureOrRecording);
  return (
    <div className="attachment-round-content">
      {images.length > 0 && (
        <div className="attachment-thumbnails">
          {images.map((image) => {
            const pressed = {
              ...(choose && { choice: choose(image) }),
              onView: () => onView(image),
            };
            return isRecording(image) ? (
              <RecordingThumbnail key={image.id} recording={image} {...pressed} />
            ) : (
              <ImageThumbnail key={image.id} image={image} {...pressed} />
            );
          })}
        </div>
      )}
      <AttachmentChips
        attachments={attachments.filter((attachment) => !isPictureOrRecording(attachment))}
        {...(choose && { choose })}
        {...(removal && { removal })}
      />
    </div>
  );
}
