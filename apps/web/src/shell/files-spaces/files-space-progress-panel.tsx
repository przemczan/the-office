import { Button, Icon, IconButton, ProgressBar, Sheet, usePhone } from "@the-office/ui";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  bytesOfWords,
  cancelLabel,
  CLOSE,
  CONNECTION_LOST,
  COPIED,
  FOLD,
  MOVED,
  notUploaded,
  percentWords,
  progressHead,
  progressHeadOfFolders,
  PROGRESS_PANEL,
  progressSheetTitle,
  progressStrip,
  SKIPPED,
  toFolderWords,
  TRY_AGAIN,
  tryAgainLabel,
  UNFOLD,
  UPLOADED,
  WAITING,
  type ProgressKind,
} from "./files-space-words.ts";
import {
  canCancel,
  canTryAgain,
  progressSummary,
  type ProgressRow,
  type ProgressSummary,
  type UploadQueue,
} from "./upload-queue.ts";
import "./files-space-progress.css";

// The progress panel (spec screens/files-spaces.md, "Progress panel", "Phone"): a card in the
// bottom-right corner above the toasts on every page while anything is in it; on a phone a strip
// above the Tab bar that opens a Sheet of its rows.

const KIND_ICONS: Readonly<Record<ProgressKind, string>> = {
  upload: "upload",
  move: "folder-input",
  copy: "copy",
};

const DONE_WORDS: Readonly<Record<ProgressKind, string>> = {
  upload: UPLOADED,
  move: MOVED,
  copy: COPIED,
};

/** The gap between the toasts and the card over them, as between two toasts and a little more. */
const OVER_TOASTS_GAP_PX = 10;
const CORNER_PX = 20;

export function FilesSpaceProgressPanel({ queue }: { readonly queue: UploadQueue }): ReactNode {
  const rows = useSyncExternalStore(queue.subscribe, queue.rows);
  const phone = usePhone();
  const summary = progressSummary(rows);
  if (summary === null) return null;
  return phone ? (
    <ProgressStrip queue={queue} rows={rows} summary={summary} />
  ) : (
    <ProgressCard queue={queue} rows={rows} summary={summary} />
  );
}

interface PanelProps {
  readonly queue: UploadQueue;
  readonly rows: readonly ProgressRow[];
  readonly summary: ProgressSummary;
}

function headWords(summary: ProgressSummary): string {
  return summary.folders === null
    ? progressHead(summary.kind, summary.done, summary.total)
    : progressHeadOfFolders(summary.kind, summary.folders);
}

/** The phone's strip: "Uploading 3 of 7 · 42%", or by folders as the head counts them. */
function stripWords(summary: ProgressSummary): string {
  return summary.folders === null
    ? progressStrip(summary.kind, summary.done, summary.total, summary.share)
    : progressSheetTitle(headWords(summary), summary.share);
}

function ProgressCard({ queue, rows, summary }: PanelProps): ReactNode {
  const [folded, setFolded] = useState(false);
  const toastsHeight = useToastsHeight();
  const bottom = CORNER_PX + (toastsHeight > 0 ? toastsHeight + OVER_TOASTS_GAP_PX : 0);
  return (
    <section className="files-space-progress" aria-label={PROGRESS_PANEL} style={{ bottom }}>
      <div className="files-space-progress-head">
        <Icon name={KIND_ICONS[summary.kind]} size={15} />
        <strong>{headWords(summary)}</strong>
        <span className="files-space-progress-share">{percentWords(summary.share)}</span>
        <IconButton
          icon={<Icon name={folded ? "chevron-up" : "chevron-down"} size={16} />}
          label={folded ? UNFOLD : FOLD}
          aria-expanded={!folded}
          variant="ghost"
          size="sm"
          onClick={() => setFolded(!folded)}
        />
        {!summary.running && (
          <IconButton
            icon={<Icon name="x" size={16} />}
            label={CLOSE}
            variant="ghost"
            size="sm"
            onClick={() => queue.clearEnded()}
          />
        )}
      </div>
      {folded ? (
        <div className="files-space-progress-all">
          <ProgressBar value={summary.share * 100} tone="info" size="sm" />
        </div>
      ) : (
        <ProgressRows queue={queue} rows={rows} />
      )}
    </section>
  );
}

function ProgressStrip({ queue, rows, summary }: PanelProps): ReactNode {
  const [open, setOpen] = useState(false);
  const words = stripWords(summary);
  return (
    <div className="files-space-progress-strip" role="region" aria-label={PROGRESS_PANEL}>
      <button
        type="button"
        className="files-space-progress-strip-open"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name={KIND_ICONS[summary.kind]} size={16} />
        <span className="files-space-progress-strip-words">{words}</span>
        <span className="files-space-progress-strip-meter">
          <ProgressBar value={summary.share * 100} tone="info" size="sm" />
        </span>
        <Icon name="chevron-up" size={16} />
      </button>
      {!summary.running && (
        <IconButton
          icon={<Icon name="x" size={18} />}
          label={CLOSE}
          variant="ghost"
          size="lg"
          onClick={() => {
            setOpen(false);
            queue.clearEnded();
          }}
        />
      )}
      <Sheet
        open={open}
        title={progressSheetTitle(headWords(summary), summary.share)}
        onClose={() => setOpen(false)}
      >
        <ProgressRows queue={queue} rows={rows} />
      </Sheet>
    </div>
  );
}

function ProgressRows({
  queue,
  rows,
}: {
  readonly queue: UploadQueue;
  readonly rows: readonly ProgressRow[];
}): ReactNode {
  return (
    <ul className="files-space-progress-rows">
      {rows.map((row) => (
        <li key={row.id} className="files-space-progress-row">
          <Icon name={row.entryKind === "folder" ? "folder" : "file"} size={16} />
          <div className="files-space-progress-main">
            <div className="files-space-progress-name">
              <span className="files-space-progress-file">{row.name}</span>
              <span className="files-space-progress-to">{toFolderWords(row.toFolderName)}</span>
            </div>
            <RowState row={row} />
          </div>
          <div className="files-space-progress-action">
            {canCancel(row) && (
              <IconButton
                icon={<Icon name="x" size={15} />}
                label={cancelLabel(row.name)}
                variant="ghost"
                size="sm"
                onClick={() => queue.cancel(row.id)}
              />
            )}
            {canTryAgain(row) && (
              <Button
                size="sm"
                variant="secondary"
                aria-label={tryAgainLabel(row.name)}
                onClick={() => queue.tryAgain(row.id)}
              >
                {TRY_AGAIN}
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function RowState({ row }: { readonly row: ProgressRow }): ReactNode {
  const { state, bytes } = row;
  const share = bytes.total > 0 ? (bytes.done / bytes.total) * 100 : 0;
  switch (state.kind) {
    case "waiting":
      return <div className="files-space-progress-state">{WAITING}</div>;
    case "running":
      return (
        <>
          <ProgressBar value={share} tone="info" size="sm" />
          {bytes.total > 0 && (
            <div className="files-space-progress-state">
              {bytesOfWords(bytes.done, bytes.total)}
            </div>
          )}
        </>
      );
    case "connection-lost":
      return (
        <>
          <ProgressBar value={share} tone="warning" size="sm" />
          <div className="files-space-progress-state warning">
            <Icon name="wifi-off" size={13} />
            <span>{CONNECTION_LOST}</span>
          </div>
        </>
      );
    case "done":
      return (
        <div className="files-space-progress-state success">
          <Icon name="check" size={13} />
          <span>{DONE_WORDS[row.kind]}</span>
        </div>
      );
    case "skipped":
      return <div className="files-space-progress-state">{SKIPPED}</div>;
    case "failed":
      return (
        <div className="files-space-progress-state danger">
          <Icon name="circle-alert" size={13} />
          <span>{row.kind === "upload" ? notUploaded(state.reason) : state.reason}</span>
        </div>
      );
  }
}

/** The toasts' height in the corner, 0 with none, so the card sits above them. */
function useToastsHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const toasts = document.querySelector(".toasts");
    if (!(toasts instanceof HTMLElement) || typeof ResizeObserver === "undefined") return;
    const measure = (): void => setHeight(toasts.offsetHeight);
    measure();
    const resizing = new ResizeObserver(measure);
    resizing.observe(toasts);
    return () => resizing.disconnect();
  }, []);
  return height;
}
