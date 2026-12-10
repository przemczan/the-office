import { useQuery } from "@tanstack/react-query";
import {
  FILES_SPACE_EDITABLE_TEXT_BYTES,
  type FilesSpaceEntry,
  type FilesSpaceVersion,
} from "@the-office/contracts";
import { Dialog, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { fileContentUrl } from "../../../api/files.ts";
import { PlainTextFile } from "../../../shell/attachments/plain-text-file.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { FilesSpaceLoading } from "../files-space-states.tsx";
import {
  DOWNLOAD,
  PAGE_CANT_BE_READ,
  restInDownloadWords,
  versionWindowTitle,
  type EntryKindShown,
} from "../files-spaces-words.ts";
import { contentUrlOf, fileTextQuery, type ReadFile } from "./file-text.ts";

// A Files space's file opens as a file Attachment opens (spec 4.1, "Attachments"): a picture in the
// viewer, a text file in the document window, an HTML file in the sandboxed preview. Read-only here:
// Edit in the document window comes with its own Task. The Attachments' own windows read an
// Attachment's address, so these draw the same frames over the file's content address, or over a
// version's in the bin.

/** How a file opens in the app. */
export type FileWindowKind = "picture" | "text" | "html";

/** How a kind shown opens in the app; undefined for one that only downloads. */
export function windowKindOf(kind: EntryKindShown): FileWindowKind | undefined {
  return kind === "picture" || kind === "text" || kind === "html" ? kind : undefined;
}

type ShownEntry = Pick<FilesSpaceEntry, "filesSpaceId" | "id" | "name" | "size" | "changeTag">;

/** A file as a window shows it: the file itself, or one of its versions. */
interface ShownFile {
  readonly read: ReadFile;
  readonly name: string;
  readonly title: string;
  readonly address: string;
  readonly download: string;
  /** Changes when what the address serves does, so a frame never keeps an older copy. */
  readonly copy: string;
}

function shownFileOf(entry: ShownEntry, version: FilesSpaceVersion | undefined): ShownFile {
  if (version === undefined) {
    return {
      read: entry,
      name: entry.name,
      title: entry.name,
      address: fileContentUrl(entry.filesSpaceId, entry.id),
      download: fileContentUrl(entry.filesSpaceId, entry.id, { download: true }),
      copy: entry.changeTag ?? "",
    };
  }
  const read = { ...entry, size: version.size, binItemId: version.binItemId };
  // A version is served inline alone; the link's own download names it.
  const address = contentUrlOf(read);
  return {
    read,
    name: entry.name,
    title: versionWindowTitle(entry.name, version.replacedAt),
    address,
    download: address,
    copy: version.binItemId,
  };
}

/**
 * The window a file opens in, by its kind, read-only; given a version, that version, read from
 * the bin item that keeps it (spec screens/files-spaces.md, "Versions").
 */
export function FileWindow({
  kind,
  entry,
  version,
  onClose,
}: {
  readonly kind: FileWindowKind;
  readonly entry: ShownEntry;
  readonly version?: FilesSpaceVersion;
  readonly onClose: () => void;
}): ReactNode {
  const file = shownFileOf(entry, version);
  switch (kind) {
    case "picture":
      return <PictureWindow file={file} onClose={onClose} />;
    case "text":
      return <DocumentWindow file={file} onClose={onClose} />;
    case "html":
      return <HtmlPreviewWindow file={file} onClose={onClose} />;
  }
}

function DownloadLink({ file }: { readonly file: ShownFile }): ReactNode {
  return (
    <a className="link-button" href={file.download} download={file.name}>
      <Icon name="download" size={14} />
      {DOWNLOAD}
    </a>
  );
}

function PictureWindow({
  file,
  onClose,
}: {
  readonly file: ShownFile;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <Dialog
      size="extra-large"
      maximizable
      title={file.title}
      onClose={onClose}
      actions={<DownloadLink file={file} />}
    >
      <figure className="attachment-viewer">
        <img className="attachment-viewer-image" src={file.address} alt={file.name} />
      </figure>
    </Dialog>
  );
}

function DocumentWindow({
  file,
  onClose,
}: {
  readonly file: ShownFile;
  readonly onClose: () => void;
}): ReactNode {
  const text = useQuery(fileTextQuery(file.read, FILES_SPACE_EDITABLE_TEXT_BYTES));
  return (
    <Dialog
      size="large"
      keepsHeight
      title={file.title}
      onClose={onClose}
      actions={<DownloadLink file={file} />}
    >
      {text.isPending && <FilesSpaceLoading name={file.name} />}
      {text.error && <RefusalAlert title={PAGE_CANT_BE_READ} error={text.error} />}
      {text.data !== undefined && (
        <div className="files-document">
          <PlainTextFile text={text.data} />
          {file.read.size > FILES_SPACE_EDITABLE_TEXT_BYTES && (
            <p className="files-document-rest">
              {restInDownloadWords(FILES_SPACE_EDITABLE_TEXT_BYTES)}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}

function HtmlPreviewWindow({
  file,
  onClose,
}: {
  readonly file: ShownFile;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <Dialog
      size="extra-large"
      keepsHeight
      maximizable
      title={file.title}
      onClose={onClose}
      actions={<DownloadLink file={file} />}
    >
      {/* A new frame for a new copy: moving a frame to another address adds to the page's history. */}
      <iframe
        key={`${file.address}#${file.copy}`}
        className="attachment-html-preview"
        src={file.address}
        sandbox="allow-scripts"
        title={file.title}
      />
    </Dialog>
  );
}
