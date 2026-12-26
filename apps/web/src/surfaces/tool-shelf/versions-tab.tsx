import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  USE_SHELF_TOOL_VERSION_ACTION,
  type ShelfTool,
  type ShelfToolVersion,
} from "@the-office/contracts";
import { Badge, Button, Card, Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import { SHELF_TOOLS } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";
import { momentWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { FilesDialog } from "./files-dialog.tsx";
import { useOpenTool } from "./open-tool-context.ts";

/** The Versions tab: every kept version, newest first, each to read or to use. */
export function VersionsTab(): ReactNode {
  const tool = useOpenTool();
  return (
    <div className="tool-versions">
      <Card title="Versions" subtitle={`${tool.versions.length} kept`} padding="none">
        <ul className="tool-rows" aria-label="Versions">
          {tool.versions.map((version) => (
            <VersionRow key={version.number} tool={tool} version={version} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function VersionRow({
  tool,
  version,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
}): ReactNode {
  const [open, setOpen] = useState<"files" | "use">();
  const inUse = version.number === tool.versionInUse;
  const files = version.files === 1 ? "1 file" : `${version.files} files`;
  return (
    <li className="tool-row" data-in-use={inUse || undefined}>
      <span className="tool-version-number">{version.number}</span>
      <span className="tool-row-words">
        <b>{version.changed}</b>
        <small>
          By {version.madeBy}, {momentWords(version.madeAt)} · {files},{" "}
          {fileSizeWords(version.bytes)}
        </small>
      </span>
      <span className="tool-row-actions">
        <Button size="sm" variant="secondary" onClick={() => setOpen("files")}>
          Files
        </Button>
        {inUse ? (
          <Badge tone="success">In use</Badge>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setOpen("use")}>
            Use this version
          </Button>
        )}
      </span>
      {open === "files" && (
        <FilesDialog toolId={tool.id} version={version.number} onClose={() => setOpen(undefined)} />
      )}
      {open === "use" && (
        <UseVersionDialog tool={tool} version={version.number} onClose={() => setOpen(undefined)} />
      )}
    </li>
  );
}

function UseVersionDialog({
  tool,
  version,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly version: number;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const using = useMutation({
    mutationFn: () => callOfficeAction(USE_SHELF_TOOL_VERSION_ACTION, { toolId: tool.id, version }),
    onSuccess: async () => {
      onClose();
      showToast(`${tool.name} opens as version ${version} now.`);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <Dialog
      size="small"
      title={`Use version ${version}?`}
      onClose={onClose}
      actions={
        <Button variant="primary" loading={using.isPending} onClick={() => using.mutate()}>
          Use version {version}
        </Button>
      }
    >
      <div className="dialog-stack">
        {using.error && (
          <RefusalAlert title={`Version ${version} isn't in use`} error={using.error} />
        )}
        <p className="dialog-text">
          {tool.name} opens as version {version} for everyone. The other versions stay in the list,
          and the next change is made from this one.
        </p>
      </div>
    </Dialog>
  );
}
