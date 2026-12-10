import type { Attachment } from "@the-office/contracts";
import { Dialog, Icon, type DialogStep } from "@the-office/ui";
import type { ReactNode } from "react";
import { AttachmentDownloadLink } from "./attachment-download-link.tsx";
import type { RemovableAttachment } from "./remove-attachment-step.tsx";
import { useAttachmentContentUrl } from "./use-attachment-content-url.ts";
import { NO_WINDOW_STEPS, WithWindowSteps, type WindowParts } from "./window-steps.tsx";

/**
 * An HTML file, live in a frame. The service's Content-Security-Policy keeps it sandboxed wherever
 * it opens; the frame's own `sandbox` says the same for this window.
 */
export function HtmlPreviewDialog({
  file,
  removal,
  onClose,
}: {
  /** With the work it belongs to, when Save to a Files space may save it. */
  readonly file: Pick<Attachment, "id" | "name"> & Partial<Pick<Attachment, "owner">>;
  /**
   * Offers Remove, the last action in the bar, and Save to a Files space, when opened from its
   * record's list.
   */
  readonly removal?: RemovableAttachment;
  readonly onClose: () => void;
}): ReactNode {
  const original = useAttachmentContentUrl(file.id);
  const dialog = ({ removeButton, saveButton, step }: WindowParts): ReactNode => (
    <HtmlPreviewWindow
      title={file.name}
      address={original}
      frameKey={original}
      onClose={onClose}
      {...(step && { step })}
      actions={
        <>
          <OpenTheOriginal address={original} />
          <AttachmentDownloadLink className="link-button" file={file} />
          {saveButton}
          {removeButton}
        </>
      }
    />
  );
  const { owner } = file;
  return removal ? (
    <WithWindowSteps
      file={file}
      removal={removal}
      saving={owner && { id: file.id, name: file.name, owner }}
      onRemoved={onClose}
    >
      {dialog}
    </WithWindowSteps>
  ) : (
    dialog(NO_WINDOW_STEPS)
  );
}

/** Open the original: the file at its own address, in a new tab. */
export function OpenTheOriginal({ address }: { readonly address: string }): ReactNode {
  return (
    <a className="link-button" href={address} target="_blank" rel="noopener noreferrer">
      <Icon name="external-link" size={14} />
      Open the original
    </a>
  );
}

/**
 * The sandboxed preview, whatever it reads: an Attachment's address or a Files space file's.
 * `frameKey` changes with what the address serves, so a new copy gets a new frame.
 */
export function HtmlPreviewWindow({
  title,
  address,
  frameKey,
  actions,
  step,
  onClose,
}: {
  readonly title: string;
  readonly address: string;
  readonly frameKey: string;
  readonly actions: ReactNode;
  readonly step?: DialogStep;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <Dialog
      size="extra-large"
      keepsHeight
      maximizable
      title={title}
      onClose={onClose}
      {...(step && { step })}
      actions={actions}
    >
      {/* A new frame for a new copy: moving a frame to another address adds to the page's history. */}
      <iframe
        key={frameKey}
        className="attachment-html-preview"
        src={address}
        sandbox="allow-scripts"
        title={title}
      />
    </Dialog>
  );
}
