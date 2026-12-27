import { queryOptions, useQuery } from "@tanstack/react-query";
import type { FilesSpaceEntry } from "@the-office/contracts";
import { Dialog, Icon } from "@the-office/ui";
import type { ComponentProps, ReactNode } from "react";
import { SignedOut } from "../../api/api-client.ts";
import { fileContentUrl, filesSpaceQueries } from "../../api/files.ts";
import { SHOWN_TEXT_LIMIT, type ShownText } from "../../api/work.ts";
import { entryKindShown } from "../files-spaces/files-space-words.ts";
import { filesSpaceWhereWords } from "../files-spaces/files-space-link-words.ts";
import { useLiesInToolFolder } from "../shelf-tools/use-lies-in-tool-folder.ts";
import { DocumentWindow, shownAsOf, type DocumentShownAs } from "./document-window.tsx";
import { HtmlPreviewWindow, OpenTheOriginal } from "./html-preview-dialog.tsx";
import {
  NO_REMOVAL,
  WithRemoveStep,
  type RemovableAttachment,
  type RemoveParts,
} from "./remove-attachment-step.tsx";

// A Files space link's file opens as a file Attachment of its kind opens (spec screens/task-page.md,
// "Files space links"): a picture in the viewer, a text file in the document window, an HTML file in
// its preview. The Attachment has no content of its own, so these read the file's content address.

/** How a linked file opens in a window; undefined for one that only downloads. */
export type LinkWindowKind = "picture" | "text" | "html";

export function linkWindowKindOf(entry: FilesSpaceEntry): LinkWindowKind | undefined {
  const kind = entryKindShown(entry);
  return kind === "picture" || kind === "text" || kind === "html" ? kind : undefined;
}

/** A link's file as it is now, with its Files space's name. */
export interface LinkedFile {
  readonly attachmentId: string;
  readonly filesSpaceName: string;
  readonly entry: FilesSpaceEntry;
}

/**
 * The window a link's file opens in, by its kind; opened from its record's list, it offers Remove.
 * A text shows as `textShownAs` says, by its own type when that is left out.
 */
export function FilesSpaceLinkWindow({
  file,
  kind,
  textShownAs = shownAsOf(file.entry),
  removal,
  onClose,
}: {
  readonly file: LinkedFile;
  readonly kind: LinkWindowKind;
  readonly textShownAs?: DocumentShownAs | undefined;
  readonly removal: RemovableAttachment | undefined;
  readonly onClose: () => void;
}): ReactNode {
  const attachment = { id: file.attachmentId, name: file.entry.name };
  const shownIn = (parts: RemoveParts): ReactNode => {
    switch (kind) {
      case "picture":
        return <PictureWindow file={file} parts={parts} onClose={onClose} />;
      case "text":
        return (
          <DocumentWindowOfLink file={file} shownAs={textShownAs} parts={parts} onClose={onClose} />
        );
      case "html":
        return <HtmlWindow file={file} parts={parts} onClose={onClose} />;
    }
  };
  return removal ? (
    <WithRemoveStep attachment={attachment} removal={removal} onRemoved={onClose}>
      {shownIn}
    </WithRemoveStep>
  ) : (
    shownIn(NO_REMOVAL)
  );
}

/** The window of a link to an HTML file, which shows as text while it lies in a tool's own folder. */
export function HtmlLinkWindow({
  file,
  removal,
  onClose,
}: Pick<ComponentProps<typeof FilesSpaceLinkWindow>, "file" | "removal" | "onClose">): ReactNode {
  const liesInToolFolder = useLiesInToolFolder(file.entry);
  if (liesInToolFolder === undefined) return null;
  return (
    <FilesSpaceLinkWindow
      file={file}
      kind={liesInToolFolder ? "text" : "html"}
      textShownAs="plain-text"
      removal={removal}
      onClose={onClose}
    />
  );
}

interface WindowProps {
  readonly file: LinkedFile;
  readonly parts: RemoveParts;
  readonly onClose: () => void;
}

function contentOf({ entry }: LinkedFile): string {
  return fileContentUrl(entry.filesSpaceId, entry.id);
}

/** Saves the linked file under its own name. */
export function LinkedFileDownload({
  entry,
  className,
  children,
}: {
  readonly entry: FilesSpaceEntry;
  readonly className?: string;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <a
      className={className}
      href={fileContentUrl(entry.filesSpaceId, entry.id, { download: true })}
      download={entry.name}
    >
      {children ?? (
        <>
          <Icon name="download" size={14} />
          Download
        </>
      )}
    </a>
  );
}

function PictureWindow({ file, parts, onClose }: WindowProps): ReactNode {
  const { entry } = file;
  return (
    <Dialog
      size="extra-large"
      maximizable
      title={entry.name}
      onClose={onClose}
      {...(parts.step && { step: parts.step })}
      actions={parts.removeButton}
    >
      <figure className="attachment-viewer">
        <img
          key={entry.changeTag ?? ""}
          className="attachment-viewer-image"
          src={contentOf(file)}
          alt={entry.name}
        />
        <figcaption className="attachment-viewer-caption">
          <span>{filesSpaceWhereWords(file.filesSpaceName, entry.path)}</span>
          <span className="attachment-viewer-links">
            <a href={contentOf(file)} target="_blank" rel="noopener noreferrer">
              <Icon name="external-link" size={14} />
              Open the original
            </a>
            <LinkedFileDownload entry={entry} />
          </span>
        </figcaption>
      </figure>
    </Dialog>
  );
}

function DocumentWindowOfLink({
  file,
  shownAs,
  parts,
  onClose,
}: WindowProps & { readonly shownAs: DocumentShownAs }): ReactNode {
  const { entry } = file;
  const shown = useQuery(linkedTextQuery(entry));
  return (
    <DocumentWindow
      title={entry.name}
      shown={{ text: shown.data?.text, cut: shown.data?.cut ?? false, error: shown.error }}
      shownAs={shownAs}
      onClose={onClose}
      {...(parts.step && { step: parts.step })}
      actions={
        <>
          <LinkedFileDownload className="link-button" entry={entry} />
          {parts.removeButton}
        </>
      }
    />
  );
}

function HtmlWindow({ file, parts, onClose }: WindowProps): ReactNode {
  const { entry } = file;
  return (
    <HtmlPreviewWindow
      title={entry.name}
      address={contentOf(file)}
      frameKey={entry.changeTag ?? ""}
      onClose={onClose}
      {...(parts.step && { step: parts.step })}
      actions={
        <>
          <OpenTheOriginal address={contentOf(file)} />
          <LinkedFileDownload className="link-button" entry={entry} />
          {parts.removeButton}
        </>
      }
    />
  );
}

/**
 * A linked text file's first `SHOWN_TEXT_LIMIT` bytes, as the document window shows a file
 * Attachment's; kept under the entry's key and change tag, so a changed file is read again.
 */
function linkedTextQuery(entry: FilesSpaceEntry) {
  return queryOptions({
    queryKey: [
      ...filesSpaceQueries.entry(entry.filesSpaceId, entry.id).queryKey,
      "shown-text",
      entry.changeTag,
    ],
    queryFn: ({ signal }) => readLinkedText(entry, signal),
  });
}

async function readLinkedText(entry: FilesSpaceEntry, signal: AbortSignal): Promise<ShownText> {
  // An empty file has no byte 0 for the range to start at: the service answers it 416.
  if (entry.size === 0) return { text: "", cut: false };
  const response = await fetch(fileContentUrl(entry.filesSpaceId, entry.id), {
    headers: { Range: `bytes=0-${SHOWN_TEXT_LIMIT - 1}` },
    signal,
  });
  if (response.status === 401) throw new SignedOut();
  if (!response.ok) throw new Error(`The file can't be read: ${response.statusText}.`);
  const text = await response.text();
  if (entry.size <= SHOWN_TEXT_LIMIT) return { text, cut: false };
  // A cut text ends at its last whole line, unless that line is all there is.
  const lastLineEnd = text.lastIndexOf("\n");
  return { text: lastLineEnd > 0 ? text.slice(0, lastLineEnd) : text, cut: true };
}
