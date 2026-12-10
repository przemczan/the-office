import { useQuery } from "@tanstack/react-query";
import { isHtmlFile, isPlainTextFile, type Attachment } from "@the-office/contracts";
import { Alert, Dialog, Icon, IconButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { attachmentQueries, SHOWN_TEXT_LIMIT } from "../../api/work.ts";
import { filesSpaceLinkKind } from "../files-spaces/files-space-link-words.ts";
import { MarkdownDocument } from "../markdown-text.tsx";
import { AttachmentDownloadLink } from "./attachment-download-link.tsx";
import type { AttachmentChoice } from "./attachment-selection.ts";
import { copiedFromWords, filesSpaceLinkIcon } from "./files-space-link-attachment-words.ts";
import { FilesSpaceLinkChipContent } from "./files-space-link-chip.tsx";
import { FilesSpaceLinkWindow, linkWindowKindOf } from "./files-space-link-window.tsx";
import { HtmlPreviewDialog } from "./html-preview-dialog.tsx";
import { PlainTextFile } from "./plain-text-file.tsx";
import {
  AddedByTip,
  type AttachmentRemoval,
  type RemovableAttachment,
} from "./remove-attachment-step.tsx";
import { useAttachmentAuthors } from "./use-attachment-authors.ts";
import { useAttachmentContentUrl } from "./use-attachment-content-url.ts";
import { NO_WINDOW_STEPS, WithWindowSteps, type WindowParts } from "./window-steps.tsx";

const KIND_ICONS: Readonly<Record<Attachment["kind"], string>> = {
  link: "link",
  document: "file-text",
  image: "image",
  file: "file",
  "files-space-link": "link",
};

/** The chip's icon: a link's by what it is to, a plain text file's as a document's. */
function chipIcon(attachment: Attachment): string {
  if (attachment.kind === "files-space-link") return filesSpaceLinkIcon(attachment.link);
  return isPlainTextFile(attachment) ? KIND_ICONS.document : KIND_ICONS[attachment.kind];
}

/**
 * Attachments as chips that open them: a link at its address, an image in a new tab, a document
 * here as its Markdown, any other text file here as plain text, an HTML file here in its preview,
 * any other file as a download; a Files space link as its file opens, or its folder in Files spaces.
 * While the list is a selection (`choose`), a press picks a chip, or,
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
      ...(attachment.kind === "files-space-link" && {
        linksTo: filesSpaceLinkKind(attachment.link),
      }),
    };
  return (
    <div className="attachment-chips">
      {attachments.map((attachment) => {
        const choice = choose?.(attachment);
        return choice ? (
          <ChoiceChip key={attachment.id} attachment={attachment} choice={choice} />
        ) : (
          <span
            key={attachment.id}
            className={`attachment-chip${twoLines(attachment) ? " attachment-chip-two-lines" : ""}`}
          >
            {attachment.kind === "files-space-link" ? (
              <FilesSpaceLinkChipContent
                attachment={attachment}
                onOpenHere={() => setOpened(attachment)}
              />
            ) : (
              <AttachmentOpener attachment={attachment} onOpenHere={() => setOpened(attachment)} />
            )}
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

/** A Files space link, and a copy with where it came from, show a second line. */
function twoLines(attachment: Attachment): boolean {
  return attachment.kind === "files-space-link" || copiedFrom(attachment) !== undefined;
}

function copiedFrom(attachment: Attachment): string | undefined {
  if (attachment.kind !== "document" && attachment.kind !== "image" && attachment.kind !== "file") {
    return undefined;
  }
  return attachment.copiedFrom && copiedFromWords(attachment.copiedFrom);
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
      <Icon name={chipIcon(attachment)} size={14} />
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
  const from = copiedFrom(attachment);
  const label = (
    <>
      <Icon name={chipIcon(attachment)} size={14} />
      {from === undefined ? (
        attachment.name
      ) : (
        <span className="attachment-chip-lines">
          <span className="attachment-chip-name">{attachment.name}</span>
          <span className="attachment-chip-caption">{from}</span>
        </span>
      )}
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
  if (attachment.kind === "files-space-link") {
    const { link } = attachment;
    const kind = link.state === "there" ? linkWindowKindOf(link.entry) : undefined;
    if (link.state !== "there" || kind === undefined) return null;
    return (
      <FilesSpaceLinkWindow
        file={{
          attachmentId: attachment.id,
          filesSpaceName: link.filesSpaceName,
          entry: link.entry,
        }}
        kind={kind}
        removal={removal}
        onClose={onClose}
      />
    );
  }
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
  /** With the work it belongs to, when Save to a Files space may save it. */
  readonly document: Pick<Attachment, "id" | "name"> & Partial<Pick<Attachment, "owner">>;
  readonly shownAs: "markdown" | "plain-text";
  /**
   * Offers Remove, the last action in the bar, and Save to a Files space, when opened from its
   * record's list.
   */
  readonly removal?: RemovableAttachment;
  readonly onClose: () => void;
}): ReactNode {
  const shown = useQuery(attachmentQueries.text(document.id));
  const dialog = ({ removeButton, saveButton, step }: WindowParts): ReactNode => (
    <Dialog
      size="extra-large"
      maximizable
      title={document.name}
      onClose={onClose}
      {...(step && { step })}
      actions={
        <>
          <AttachmentDownloadLink className="link-button" file={document} />
          {saveButton}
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
  const { owner } = document;
  return removal ? (
    <WithWindowSteps
      file={document}
      removal={removal}
      saving={owner && { id: document.id, name: document.name, owner }}
      onRemoved={onClose}
    >
      {dialog}
    </WithWindowSteps>
  ) : (
    dialog(NO_WINDOW_STEPS)
  );
}
