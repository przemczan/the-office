import type { FilesSpaceEntry, FilesSpaceVersion } from "@the-office/contracts";
import { Dialog, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { fileContentUrl } from "../../../api/files.ts";
import {
  HtmlPreviewWindow,
  OpenTheOriginal,
} from "../../../shell/attachments/html-preview-dialog.tsx";
import { useLiesInToolFolder } from "../../../shell/shelf-tools/use-lies-in-tool-folder.ts";
import { DOWNLOAD, versionWindowTitle, type EntryKindShown } from "../files-spaces-words.ts";
import { FileDocumentWindow } from "./file-document-window.tsx";
import { contentUrlOf, type ReadFile } from "./file-text.ts";

// A Files space's file opens as a file Attachment opens (spec 4.1, "Attachments"): a picture in the
// viewer, a text file in the document window, an HTML file in the sandboxed preview, or as text in a
// tool's own folder. The document
// window and the preview are the Attachments' own frames (shell/attachments), drawn over the file's
// content address, or over a version's in the bin; the document window adds Edit to an editable
// text file (file-document-window.tsx).

/** How a file opens in the app. */
export type FileWindowKind = "picture" | "text" | "html";

/** How a kind shown opens in the app; undefined for one that only downloads. */
export function windowKindOf(kind: EntryKindShown): FileWindowKind | undefined {
  return kind === "picture" || kind === "text" || kind === "html" ? kind : undefined;
}

type ShownEntry = Pick<
  FilesSpaceEntry,
  "filesSpaceId" | "id" | "name" | "size" | "changeTag" | "mediaType" | "text"
>;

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
 * The window a file opens in, by its kind; given a version, that version, read-only, from the bin
 * item that keeps it (spec screens/files-spaces.md, "Versions").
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
      return <TextWindow file={file} entry={entry} onClose={onClose} />;
    case "html":
      return <HtmlOrTextWindow file={file} entry={entry} onClose={onClose} />;
  }
}

interface EntryWindowProps {
  readonly file: ShownFile;
  readonly entry: ShownEntry;
  readonly onClose: () => void;
}

function TextWindow({ file, entry, onClose }: EntryWindowProps): ReactNode {
  return (
    <FileDocumentWindow
      file={{ read: file.read, entry, title: file.title, download: file.download }}
      onClose={onClose}
    />
  );
}

function HtmlOrTextWindow({ file, entry, onClose }: EntryWindowProps): ReactNode {
  const liesInToolFolder = useLiesInToolFolder(entry);
  if (liesInToolFolder === undefined) return null;
  if (liesInToolFolder) return <TextWindow file={file} entry={entry} onClose={onClose} />;
  return <HtmlWindow file={file} onClose={onClose} />;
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

function HtmlWindow({
  file,
  onClose,
}: {
  readonly file: ShownFile;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <HtmlPreviewWindow
      title={file.title}
      address={file.address}
      frameKey={`${file.address}#${file.copy}`}
      onClose={onClose}
      actions={
        <>
          <OpenTheOriginal address={file.address} />
          <DownloadLink file={file} />
        </>
      }
    />
  );
}
