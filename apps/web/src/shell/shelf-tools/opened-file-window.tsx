import type { ReactNode } from "react";
import { FilesSpaceLinkWindow } from "../attachments/files-space-link-window.tsx";
import { useFocusFromTheTool } from "./use-focus-from-the-tool.ts";
import type { OpenedFile } from "./opened-file.ts";
import "./tool-windows.css";

/** A file of a tool's own folder, opened for the user, in The Office's own preview. */
export function OpenedFileWindow({
  opened: { file, kind, inert },
  onClose,
}: {
  readonly opened: OpenedFile;
  readonly onClose: () => void;
}): ReactNode {
  const focus = useFocusFromTheTool();
  return (
    <>
      <div ref={focus} tabIndex={-1} className="tool-ask" />
      <FilesSpaceLinkWindow
        file={file}
        kind={kind}
        textShownAs={inert ? "plain-text" : undefined}
        removal={undefined}
        onClose={onClose}
      />
    </>
  );
}
