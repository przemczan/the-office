import { useQuery } from "@tanstack/react-query";
import { isHtmlFile, isPlainTextFile, type Attachment } from "@the-office/contracts";
import { Alert, Dialog, Icon, IconButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { attachmentQueries, SHOWN_TEXT_LIMIT } from "../../api/work.ts";
import { MarkdownDocument } from "../markdown-text.tsx";
import { AttachmentDownloadLink } from "./attachment-download-link.tsx";
import type { AttachmentChoice } from "./attachment-selection.ts";
import { HtmlPreviewDialog } from "./html-preview-dialog.tsx";
import { PlainTextFile } from "./plain-text-file.tsx";
import {
  AddedByTip,
  type AttachmentRemoval,
  NO_REMOVAL,
  WithRemoveStep,
  type RemovableAttachment,
  type RemoveParts,
} from "./remove-attachment-step.tsx";
import { useAttachmentAuthors } from "./use-attachment-authors.ts";
import { useAttachmentContentUrl } from "./use-attachment-content-url.ts";

const KIND_ICONS: Readonly<Record<Attachment["kind"], string>> = {
  link: "link",
  document: "file-text",
  image: "image",
  file: "file",
  "files-space-link": "link",
};

/**
 * Attachments as chips that open them: a link at its address, an image in a new tab, a document
 * here as its Markdown, any other text file here as plain text, an HTML file here in its preview,
 * any other file as a download. While the list is a selection (`choose`), a press picks a chip, or,
 * for another user's, it is dimmed and says who added it. Opened from its record's list
 * (`removal`), a document or an HTML file offers Remove.
 */
export function AttachmentChips({
  attachments,
  onRemove,
  choose,
  removal,
}: {
  readonly attachments: readonly Attachment[];
  /** Offers a remove button on each chip when given. */
  readonly onRemove?: (attachment: Attachment) => void;
  readonly choose?: (attachment: Attachment) => AttachmentChoice;
  readonly removal?: AttachmentRemoval;
}): ReactNode {
  const [opened, setOpened] = useState<Attachment>();
  const authors = useAttachmentAuthors();
  if (attachments.length === 0) return null;
  const removable = (attachment: Attachment): RemovableAttachment | undefined =>
    removal && {
      ...removal,
      kind: attachment.kind,
      lockedBy: authors.isYours(attachment) ? undefined : authors.whoAdded(attachment),
    };
  return (
    <div className="attachment-chips">
      {attachments.map((attachment) => {
        const choice = choose?.(attachment);
        return choice ? (
          <ChoiceChip key={attachment.id} attachment={attachment} choice={choice} />
        ) : (
          <span key={attachment.id} className="attachment-chip">
            <AttachmentOpener attachment={attachment} onOpenHere={() => setOpened(attachment)} />
            {onRemove && (
              <IconButton
                size="xs"
                icon={<Icon name="x" size={12} />}
                label={`Remove ${attachment.name}`}
                onClick={() => onRemove(attachment)}
              />
            )}
          </span>
        );
      })}
      {opened && (
        <OpenedHere
          attachment={opened}
          removal={removable(opened)}
          onClose={() => setOpened(undefined)}
        />
      )}
    </div>
  );
}

/** A chip while selecting: a box and the name, which a press picks. */
function ChoiceChip({
  attachment,
  choice,
}: {
  readonly attachment: Attachment;
  readonly choice: AttachmentChoice;
}): ReactNode {
  const label = (
    <>
      <Icon
        name={isPlainTextFile(attachment) ? KIND_ICONS.document : KIND_ICONS[attachment.kind]}
        size={14}
      />
      {attachment.name}
    </>
  );
  if (choice.lockedBy !== undefined) {
    return (
      <AddedByTip by={choice.lockedBy}>
        <span
          className="attachment-chip attachment-pick locked"
          role="checkbox"
          aria-checked={false}
          aria-disabled
        >
          <span className="attachment-pick-box" />
          <span className="attachment-open">{label}</span>
          <span className="attachment-chip-by">· {choice.lockedBy}</span>
        </span>
      </AddedByTip>
    );
  }
  return (
    <button
      type="button"
      className={`attachment-chip attachment-pick${choice.picked ? " picked" : ""}`}
      role="checkbox"
      aria-checked={choice.picked}
      onClick={(event) => choice.onPick(event.shiftKey)}
    >
      <span className="attachment-pick-box">
        {choice.picked && <Icon name="check" size={12} strokeWidth={3} />}
      </span>
      <span className="attachment-open">{label}</span>
    </button>
  );
}

function AttachmentOpener({
  attachment,
  onOpenHere,
}: {
  readonly attachment: Attachment;
  readonly onOpenHere: () => void;
}): ReactNode {
  const contentUrl = useAttachmentContentUrl(attachment.id);
  const label = (
    <>
      <Icon
        name={isPlainTextFile(attachment) ? KIND_ICONS.document : KIND_ICONS[attachment.kind]}
        size={14}
      />
      {attachment.name}
    </>
  );
  if (attachment.kind === "document" || isPlainTextFile(attachment) || isHtmlFile(attachment)) {
    return (
      <button type="button" className="attachment-open" onClick={onOpenHere}>
        {label}
      </button>
    );
  }
  if (attachment.kind === "file") {
    return (
      <AttachmentDownloadLink className="attachment-open" file={attachment}>
        {label}
      </AttachmentDownloadLink>
    );
  }
  const href = attachment.kind === "link" ? attachment.url : contentUrl;
  return (
    <a className="attachment-open" href={href} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}

function OpenedHere({
  attachment,
  removal,
  onClose,
}: {
  readonly attachment: Attachment;
  readonly removal: RemovableAttachment | undefined;
  readonly onClose: () => void;
}): ReactNode {
  return isHtmlFile(attachment) ? (
    <HtmlPreviewDialog file={attachment} {...(removal && { removal })} onClose={onClose} />
  ) : (
    <DocumentDialog
      document={attachment}
      shownAs={isPlainTextFile(attachment) ? "plain-text" : "markdown"}
      {...(removal && { removal })}
      onClose={onClose}
    />
  );
}

/**
 * A text file as a whole: a document's Markdown rendered, any other text file as plain text with
 * its line numbers; its first MB at most, with Download for the file itself.
 */
export function DocumentDialog({
  document,
  shownAs,
  removal,
  onClose,
}: {
  readonly document: Pick<Attachment, "id" | "name">;
  readonly shownAs: "markdown" | "plain-text";
  /** Offers Remove, the last action in the bar, when opened from its record's list. */
  readonly removal?: RemovableAttachment;
  readonly onClose: () => void;
}): ReactNode {
  const shown = useQuery(attachmentQueries.text(document.id));
  const dialog = ({ removeButton, step }: RemoveParts): ReactNode => (
    <Dialog
      size="extra-large"
      maximizable
      title={document.name}
      onClose={onClose}
      {...(step && { step })}
      actions={
        <>
          <AttachmentDownloadLink className="link-button" file={document} />
          {removeButton}
        </>
      }
    >
      {shown.error && <Alert tone="danger" title={shown.error.message} />}
      {shown.data !== undefined &&
        (shownAs === "markdown" ? (
          <MarkdownDocument text={shown.data.text} />
        ) : (
          <PlainTextFile text={shown.data.text} />
        ))}
      {shown.data?.cut && (
        <p className="dialog-text">
          This is the file's first {SHOWN_TEXT_LIMIT / 1024 / 1024} MB; the rest is in the download.
        </p>
      )}
    </Dialog>
  );
  return removal ? (
    <WithRemoveStep attachment={document} removal={removal} onRemoved={onClose}>
      {dialog}
    </WithRemoveStep>
  ) : (
    dialog(NO_REMOVAL)
  );
}
