import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SHELF_TOOL_DATA_MAX_BYTES,
  type ShelfTool,
  type ShelfToolData,
  type ShelfToolDataCopy,
} from "@the-office/contracts";
import { Alert, Button, Card, Dialog, EmptyState, Icon, ProgressBar } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import type { DownloadedFile } from "../../api/api-client.ts";
import {
  bringBackShelfToolDataCopy,
  clearShelfToolData,
  downloadShelfToolValues,
  SHELF_TOOLS,
  shelfToolQueries,
} from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";
import { dayOf, momentWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { FilesCard } from "./files-card.tsx";
import { useOpenTool } from "./open-tool-context.ts";
import { takenBeforeWords, valuesWords } from "./saved-data-words.ts";

/** How much of its limit the saved data takes before its bar turns amber. */
const NEARLY_FULL = 0.8;

/**
 * The Data tab: how much the tool saved and the copies kept, to download, clear or bring back, and
 * between them the files it keeps.
 */
export function DataTab(): ReactNode {
  const tool = useOpenTool();
  const { data, error } = useQuery(shelfToolQueries.data(tool.id));
  return (
    <div className="tool-tab-body">
      {error && !data && <RefusalAlert title="The saved data can't be read" error={error} />}
      {data && <SavedData tool={tool} data={data} />}
      <FilesCard tool={tool} />
      {data && <Copies tool={tool} copies={data.copies} />}
    </div>
  );
}

function SavedData({
  tool,
  data,
}: {
  readonly tool: ShelfTool;
  readonly data: ShelfToolData;
}): ReactNode {
  const [clearing, setClearing] = useState(false);
  const downloading = useDownload(tool.id, null);
  return (
    <Card
      title="Saved data"
      actions={
        data.values > 0 && (
          <span className="tool-row-actions">
            <Button
              size="sm"
              variant="secondary"
              iconLeft={<Icon name="download" size={14} />}
              loading={downloading.isPending}
              onClick={() => downloading.mutate()}
            >
              Download
            </Button>
            <Button size="sm" variant="danger" onClick={() => setClearing(true)}>
              Clear
            </Button>
          </span>
        )
      }
    >
      <div className="tool-card-parts">
        {downloading.error && (
          <RefusalAlert title="The data wasn't downloaded" error={downloading.error} />
        )}
        {data.values === 0 ? (
          <EmptyState
            compact
            icon="database"
            title="Nothing saved"
            description="What the tool saves is the same on every device and for every user."
          />
        ) : (
          <ProgressBar
            value={data.bytes}
            max={SHELF_TOOL_DATA_MAX_BYTES}
            tone={data.bytes >= NEARLY_FULL * SHELF_TOOL_DATA_MAX_BYTES ? "warning" : "accent"}
            label={`${fileSizeWords(data.bytes)} of ${fileSizeWords(SHELF_TOOL_DATA_MAX_BYTES)}`}
            valueLabel={[
              valuesWords(data.values),
              ...(data.changedAt === null ? [] : [`last changed ${momentWords(data.changedAt)}`]),
            ].join(", ")}
          />
        )}
        <Alert title="Not a place for passwords or keys">
          What is typed into a tool is plain data, readable in The Office's backups. A tool's code
          can also write it to its log, which Agents read.
        </Alert>
      </div>
      {clearing && <ClearDialog tool={tool} data={data} onClose={() => setClearing(false)} />}
    </Card>
  );
}

function ClearDialog({
  tool,
  data,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly data: ShelfToolData;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const clearing = useMutation({
    mutationFn: () => clearShelfToolData(tool.id),
    onSuccess: async () => {
      onClose();
      showToast("Cleared. A copy is kept for 30 days.");
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <Dialog
      size="small"
      title={`Clear what ${tool.name} saved?`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={clearing.isPending} onClick={() => clearing.mutate()}>
          Clear
        </Button>
      }
    >
      <div className="dialog-stack">
        {clearing.error && <RefusalAlert title="The data wasn't cleared" error={clearing.error} />}
        <p className="dialog-text">
          {tool.name} starts empty again for everyone: {valuesWords(data.values)},{" "}
          {fileSizeWords(data.bytes)}. A copy is kept for 30 days, on this tab.
        </p>
      </div>
    </Dialog>
  );
}

function Copies({
  tool,
  copies,
}: {
  readonly tool: ShelfTool;
  readonly copies: readonly ShelfToolDataCopy[];
}): ReactNode {
  return (
    <Card
      title="Copies"
      subtitle={copies.length === 0 ? undefined : `${copies.length} kept`}
      padding="none"
      footer="Taken before the data changes shape, before going back past such a change, before a copy is brought back and before Clear. The newest 5 are kept, each for 30 days."
    >
      {copies.length === 0 ? (
        <EmptyState compact icon="copy" title="No copies" />
      ) : (
        <ul className="tool-rows" aria-label="Copies">
          {copies.map((copy) => (
            <CopyRow key={copy.id} tool={tool} copy={copy} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function CopyRow({
  tool,
  copy,
}: {
  readonly tool: ShelfTool;
  readonly copy: ShelfToolDataCopy;
}): ReactNode {
  const [bringingBack, setBringingBack] = useState(false);
  const downloading = useDownload(tool.id, copy.id);
  const inUse = tool.versions.find(({ number }) => number === tool.versionInUse);
  const tooNew = inUse !== undefined && copy.dataFormat > inUse.dataFormat;
  return (
    <li className="tool-row">
      <span className="tool-row-words">
        <b>Before {takenBeforeWords(copy.before)}</b>
        <small>
          {momentWords(copy.takenAt)} · {valuesWords(copy.values)}, {fileSizeWords(copy.bytes)} ·
          kept until {dayOf(copy.keptUntil)}
        </small>
        {tooNew && (
          <small className="tool-row-why">
            Version {tool.versionInUse} can't read it: a later version saved it in another shape.
          </small>
        )}
        {downloading.error && (
          <RefusalAlert title="The copy wasn't downloaded" error={downloading.error} />
        )}
      </span>
      <span className="tool-row-actions">
        <Button
          size="sm"
          variant="secondary"
          loading={downloading.isPending}
          onClick={() => downloading.mutate()}
        >
          Download
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={tooNew}
          onClick={() => setBringingBack(true)}
        >
          Bring back
        </Button>
      </span>
      {bringingBack && (
        <BringBackDialog tool={tool} copy={copy} onClose={() => setBringingBack(false)} />
      )}
    </li>
  );
}

function BringBackDialog({
  tool,
  copy,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly copy: ShelfToolDataCopy;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const bringingBack = useMutation({
    mutationFn: () => bringBackShelfToolDataCopy(tool.id, copy.id),
    onSuccess: async () => {
      onClose();
      showToast("The copy is in use. The data from before is kept as a copy.");
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <Dialog
      size="small"
      title="Bring this copy back?"
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          loading={bringingBack.isPending}
          onClick={() => bringingBack.mutate()}
        >
          Bring back
        </Button>
      }
    >
      <div className="dialog-stack">
        {bringingBack.error && (
          <RefusalAlert title="The copy wasn't brought back" error={bringingBack.error} />
        )}
        <p className="dialog-text">
          {tool.name} goes on for everyone with the copy from before {takenBeforeWords(copy.before)}
          , taken {momentWords(copy.takenAt)}. The data as it is now is kept as a copy for 30 days.
        </p>
      </div>
    </Dialog>
  );
}

/** Downloads the saved values, or a copy's: read first, so a refusal shows instead of a file. */
function useDownload(toolId: string, copyId: string | null) {
  return useMutation({
    mutationFn: () => downloadShelfToolValues(toolId, copyId),
    onSuccess: saveFile,
  });
}

function saveFile({ name, content }: DownloadedFile): void {
  const address = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.click();
  URL.revokeObjectURL(address);
}
