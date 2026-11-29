import type { Attachment } from "@the-office/contracts";
import { Dialog, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { AttachmentDownloadLink } from "./attachment-download-link.tsx";
import {
  NO_REMOVAL,
  WithRemoveStep,
  type RemoveParts,
  type RemovableAttachment,
} from "./remove-attachment-step.tsx";
import { useAttachmentContentUrl } from "./use-attachment-content-url.ts";

/**
 * An HTML file, live in a frame. The service's Content-Security-Policy keeps it sandboxed wherever
 * it opens; the frame's own `sandbox` says the same for this window.
 */
export function HtmlPreviewDialog({
  file,
  removal,
  onClose,
}: {
  readonly file: Pick<Attachment, "id" | "name">;
  /** Offers Remove, the last action in the bar, when opened from its record's list. */
  readonly removal?: RemovableAttachment;
  readonly onClose: () => void;
}): ReactNode {
  const original = useAttachmentContentUrl(file.id);
  const dialog = ({ removeButton, step }: RemoveParts): ReactNode => (
    <Dialog
      size="extra-large"
      keepsHeight
      maximizable
      title={file.name}
      onClose={onClose}
      {...(step && { step })}
      actions={
        <>
          <a className="link-button" href={original} target="_blank" rel="noopener noreferrer">
            <Icon name="external-link" size={14} />
            Open the original
          </a>
          <AttachmentDownloadLink className="link-button" file={file} />
          {removeButton}
        </>
      }
    >
      {/* A new frame for a new copy: moving a frame to another address adds to the page's history. */}
      <iframe
        key={original}
        className="attachment-html-preview"
        src={original}
        sandbox="allow-scripts"
        title={file.name}
      />
    </Dialog>
  );
  return removal ? (
    <WithRemoveStep attachment={file} removal={removal} onRemoved={onClose}>
      {dialog}
    </WithRemoveStep>
  ) : (
    dialog(NO_REMOVAL)
  );
}
