import type { FilesSpaceEntry } from "@the-office/contracts";
import { Alert, Dialog, type DialogStep } from "@the-office/ui";
import type { ReactNode } from "react";
import { SHOWN_TEXT_LIMIT } from "../../api/work.ts";
import { MarkdownDocument } from "../markdown-text.tsx";
import { PlainTextFile } from "./plain-text-file.tsx";

/** How the document window shows a text: a document's Markdown rendered, any other text as it is. */
export type DocumentShownAs = "markdown" | "plain-text";

/** A Files space's text file shows as a document when it is Markdown, by its type or its name. */
export function shownAsOf(entry: Pick<FilesSpaceEntry, "name" | "mediaType">): DocumentShownAs {
  const essence = entry.mediaType?.split(";")[0]?.trim().toLowerCase();
  return essence === "text/markdown" || /\.(md|markdown)$/i.test(entry.name)
    ? "markdown"
    : "plain-text";
}

/** What the window reads: its text once read, whether it is the file's first part alone, or why it can't be. */
export interface DocumentText {
  readonly text: string | undefined;
  readonly cut: boolean;
  readonly error: Error | null;
}

/** Under a text cut at the shown size, unless the window words it itself. */
const CUT_WORDS = `This is the file's first ${SHOWN_TEXT_LIMIT / 1024 / 1024} MB; the rest is in the download.`;

/**
 * The document window (spec 4.1, "Attachments"), whatever it reads: a file Attachment's text or a
 * Files space file's read by range. Its first MB at most, rendered as `shownAs` says, with the bar's
 * `actions` (Download first). `editor`, given, takes the body's place, as Edit does for a Files
 * space's text file; `unsavedChanges` then says whether closing loses an edit.
 */
export function DocumentWindow({
  title,
  shown,
  shownAs,
  cutWords = CUT_WORDS,
  actions,
  step,
  editor,
  unsavedChanges,
  onClose,
}: {
  readonly title: string;
  readonly shown: DocumentText;
  readonly shownAs: DocumentShownAs;
  readonly cutWords?: string;
  readonly actions: ReactNode;
  readonly step?: DialogStep;
  readonly editor?: ReactNode;
  readonly unsavedChanges?: boolean;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <Dialog
      size="extra-large"
      maximizable
      title={title}
      onClose={onClose}
      {...(step && { step })}
      {...(unsavedChanges !== undefined && { unsavedChanges })}
      actions={actions}
    >
      {editor ?? (
        <>
          {shown.error && <Alert tone="danger" title={shown.error.message} />}
          {shown.text !== undefined &&
            (shownAs === "markdown" ? (
              <MarkdownDocument text={shown.text} />
            ) : (
              <PlainTextFile text={shown.text} />
            ))}
          {shown.text !== undefined && shown.cut && <p className="dialog-text">{cutWords}</p>}
        </>
      )}
    </Dialog>
  );
}
