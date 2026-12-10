import {
  FILES_SPACE_UNFINISHED_UPLOAD_HOURS,
  filesSpacePathRefusals,
  type CompleteFilesSpaceUpload,
  type FilesSpaceCount,
  type FilesSpaceUpload,
  type FilesSpaceWriteRefusal,
  type FilesSpaceWritten,
  type NewFilesSpaceUpload,
} from "@the-office/contracts";
import { ApiError, RefusedAs } from "../../api/api-client.ts";
import type {
  Clash,
  ClashAnswer,
  FileToUpload,
  TrackedTransfer,
  TransferToTrack,
  UploadTarget,
} from "./files-space-progress-context.ts";
import {
  answerLost,
  breaksNameRule,
  filesSpaceFull,
  overSizeLimit,
  type ClashChoice,
  type ProgressKind,
} from "./files-space-words.ts";

// The Files space progress's queue (spec screens/files-spaces.md, "Uploading", "A name already
// there", "Progress panel"; spec §2.17, "Writing in parts"): uploads go one after another, each in
// the parts the service's upload names, resumed after `partsReceived` once the connection is back
// or when the same file is picked again within the time unfinished uploads are kept. Moves and copies
// are rows the page tracks. Plain TypeScript with the service's calls given, so tests drive it.

/** The service's calls an upload makes (`api/files.ts`), and where an existing folder is found. */
export interface UploadApi {
  beginUpload(filesSpaceId: string, upload: NewFilesSpaceUpload): Promise<FilesSpaceUpload>;
  sendUploadPart(
    filesSpaceId: string,
    uploadId: string,
    part: number,
    bytes: Blob,
    signal?: AbortSignal,
  ): Promise<FilesSpaceUpload>;
  readUpload(filesSpaceId: string, uploadId: string): Promise<FilesSpaceUpload>;
  completeUpload(
    filesSpaceId: string,
    uploadId: string,
    complete?: CompleteFilesSpaceUpload,
  ): Promise<FilesSpaceWritten>;
  abortUpload(filesSpaceId: string, uploadId: string): Promise<void>;
  makeFolder(
    filesSpaceId: string,
    folderId: string | null,
    name: string,
    onClash: "ask",
  ): Promise<FilesSpaceWritten>;
  /** The id of the folder named `name` in `parentId` (null for the root), null when none is. */
  findFolder(filesSpaceId: string, parentId: string | null, name: string): Promise<string | null>;
  /** The size of the file named `name` in `parentId` (null for the root), null when none is. */
  findFile(filesSpaceId: string, parentId: string | null, name: string): Promise<number | null>;
}

/** An unfinished upload this browser began, kept so picking the file again goes on from it. */
export interface UnfinishedUpload {
  readonly uploadId: string;
  /** When it began, in ms since the epoch. */
  readonly savedAt: number;
}

export interface UnfinishedUploads {
  get(key: string): UnfinishedUpload | undefined;
  set(key: string, upload: UnfinishedUpload): void;
  delete(key: string): void;
}

export interface UploadQueueOptions {
  readonly api: UploadApi;
  /** The Upload size limit as read now. */
  readonly uploadSizeLimit: () => number;
  /** Asks about a clash; `signal` aborts as the row is cancelled, closing the window. */
  readonly askClash: (clash: Clash, signal: AbortSignal) => Promise<ClashAnswer>;
  readonly unfinishedUploads: UnfinishedUploads;
  /** Resolves once it is worth trying again after the connection was lost. */
  readonly waitToRetry: () => Promise<void>;
  readonly newId: () => string;
  readonly now?: () => number;
}

export type ProgressRowState =
  | { readonly kind: "waiting" }
  | { readonly kind: "running" }
  | { readonly kind: "connection-lost" }
  | { readonly kind: "done" }
  | { readonly kind: "skipped" }
  /** Refused or failed; `final` when trying again would be refused again (size limit, name rule). */
  | { readonly kind: "failed"; readonly reason: string; readonly final: boolean };

/** A row of the progress panel: a file of an upload, or a move or copy. */
export interface ProgressRow {
  readonly id: string;
  readonly kind: ProgressKind;
  readonly entryKind: "file" | "folder";
  readonly name: string;
  readonly toFolderName: string;
  readonly state: ProgressRowState;
  readonly bytes: FilesSpaceCount;
  /** A move's or copy's files as its events count them; null for an upload or before any event. */
  readonly files: FilesSpaceCount | null;
}

/** What the panel's head says: the kind running first, its files done of all, and the share done. */
export interface ProgressSummary {
  readonly kind: ProgressKind;
  readonly done: number;
  readonly total: number;
  /** Folders chosen for a move or copy whose files aren't counted yet; null once they are. */
  readonly folders: number | null;
  readonly share: number;
  readonly running: boolean;
}

const ACTIVE: ReadonlySet<ProgressRowState["kind"]> = new Set([
  "waiting",
  "running",
  "connection-lost",
]);

export function isActive(row: ProgressRow): boolean {
  return ACTIVE.has(row.state.kind);
}

/** Try again shows on a failed upload unless the size limit or the name rule refused it. */
export function canTryAgain(row: ProgressRow): boolean {
  return row.kind === "upload" && row.state.kind === "failed" && !row.state.final;
}

/** Cancel shows on an upload still to finish; a move or copy runs in the service to its end. */
export function canCancel(row: ProgressRow): boolean {
  return row.kind === "upload" && isActive(row);
}

export function progressSummary(rows: readonly ProgressRow[]): ProgressSummary | null {
  const lead = rows.find(isActive) ?? rows[0];
  if (lead === undefined) return null;
  const counted = rows.filter((row) => row.kind === lead.kind);
  const running = rows.some(isActive);
  const uncounted = lead.kind !== "upload" && counted.every((row) => row.files === null);
  const folders = uncounted && counted.every((row) => row.entryKind === "folder");
  let done = 0;
  let total = 0;
  let bytesDone = 0;
  let bytesTotal = 0;
  for (const row of counted) {
    const settled = !isActive(row);
    const files = row.files ?? { done: settled ? 1 : 0, total: 1 };
    done += settled ? files.total : files.done;
    total += files.total;
    bytesDone += settled ? row.bytes.total : row.bytes.done;
    bytesTotal += row.bytes.total;
  }
  const share = bytesTotal > 0 ? bytesDone / bytesTotal : total > 0 ? done / total : 1;
  return {
    kind: lead.kind,
    done,
    total,
    folders: folders ? counted.length : null,
    share: Math.min(1, share),
    running,
  };
}

/**
 * Why a file is refused before anything is sent: over the Upload size limit, or a name of its
 * path breaking the name rule; undefined when it may go.
 */
export function refusalBeforeSending(
  upload: FileToUpload,
  target: UploadTarget,
  uploadSizeLimit: number,
): string | undefined {
  if (upload.file.size > uploadSizeLimit) return overSizeLimit(uploadSizeLimit);
  // Below the root a stand-in folder above keeps the root's own rule (`.office`) off the path.
  const path = target.folderId === null ? upload.relativePath : `_/${upload.relativePath}`;
  const refusals = filesSpacePathRefusals(path);
  return refusals.length > 0 ? breaksNameRule(refusals.join(" ")) : undefined;
}

/** The key an unfinished upload is kept under: the same file picked again for the same folder. */
export function unfinishedUploadKey(upload: FileToUpload, target: UploadTarget): string {
  return [
    target.filesSpaceId,
    target.folderId ?? "root",
    upload.relativePath,
    upload.file.size,
    upload.file.lastModified,
  ].join("|");
}

const UNFINISHED_UPLOAD_MS = FILES_SPACE_UNFINISHED_UPLOAD_HOURS * 60 * 60 * 1000;

/** Unfinished uploads kept in this browser's storage, older ones than the service keeps dropped. */
export function storedUnfinishedUploads(
  storage: Pick<Storage, "getItem" | "setItem">,
  storageKey: string,
  now: () => number = Date.now,
): UnfinishedUploads {
  const read = (): Record<string, UnfinishedUpload> => {
    try {
      const parsed: unknown = JSON.parse(storage.getItem(storageKey) ?? "{}");
      if (typeof parsed !== "object" || parsed === null) return {};
      const kept: Record<string, UnfinishedUpload> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (isUnfinishedUpload(value) && now() - value.savedAt < UNFINISHED_UPLOAD_MS) {
          kept[key] = value;
        }
      }
      return kept;
    } catch {
      return {};
    }
  };
  const write = (uploads: Record<string, UnfinishedUpload>): void => {
    try {
      storage.setItem(storageKey, JSON.stringify(uploads));
    } catch {
      // A full or blocked storage only loses the resume.
    }
  };
  return {
    get: (key) => read()[key],
    set: (key, upload) => write({ ...read(), [key]: upload }),
    delete: (key) => {
      const uploads = read();
      if (!(key in uploads)) return;
      delete uploads[key];
      write(uploads);
    },
  };
}

function isUnfinishedUpload(value: unknown): value is UnfinishedUpload {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as UnfinishedUpload).uploadId === "string" &&
    typeof (value as UnfinishedUpload).savedAt === "number"
  );
}

/** Whether a failure is the connection's, so the upload goes on by itself once it is back. */
export function isConnectionLost(error: unknown): boolean {
  if (error instanceof ApiError)
    return error.status === 502 || error.status === 503 || error.status === 504;
  return error instanceof TypeError;
}

function writeRefusalOf(error: unknown): FilesSpaceWriteRefusal | undefined {
  return error instanceof RefusedAs ? (error.refusal as FilesSpaceWriteRefusal) : undefined;
}

function isNameAlreadyThere(error: unknown): boolean {
  return writeRefusalOf(error)?.kind === "name-already-there";
}

/** The clash window was closed: what is still to go in its batch is cancelled. */
class ClashClosed extends Error {}

/** The row was cancelled while a call was out. */
class Cancelled extends Error {}

interface Batch {
  readonly target: UploadTarget;
  /** Each folder of the upload by its path inside it, to its id once made or found. */
  readonly folders: Map<string, Promise<string | null>>;
  forTheRest: ClashChoice | undefined;
  readonly jobs: UploadJob[];
}

interface UploadJob {
  readonly id: string;
  readonly batch: Batch;
  readonly upload: FileToUpload;
  readonly name: string;
  readonly key: string;
  uploadId: string | undefined;
  onClash: ClashChoice | undefined;
  /** Complete was sent for `uploadId`, so a lost answer may hide that the file was written. */
  completeSent: boolean;
  controller: AbortController;
  cancelled: boolean;
}

export class UploadQueue {
  private rowList: readonly ProgressRow[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly jobs = new Map<string, UploadJob>();
  private readonly waiting: UploadJob[] = [];
  private pumping = false;
  private idle: Promise<void> = Promise.resolve();
  private readonly now: () => number;

  constructor(private readonly options: UploadQueueOptions) {
    this.now = options.now ?? Date.now;
  }

  /** The rows as they are now; a new array on every change. */
  rows = (): readonly ProgressRow[] => this.rowList;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Resolves once every queued upload has ended (for tests). */
  settled(): Promise<void> {
    return this.idle;
  }

  upload(files: readonly FileToUpload[], target: UploadTarget): void {
    const batch: Batch = { target, folders: new Map(), forTheRest: undefined, jobs: [] };
    const limit = this.options.uploadSizeLimit();
    const added: ProgressRow[] = [];
    for (const upload of files) {
      const id = this.options.newId();
      const name = upload.relativePath.split("/").at(-1) ?? upload.file.name;
      const refusal = refusalBeforeSending(upload, target, limit);
      added.push({
        id,
        kind: "upload",
        entryKind: "file",
        name,
        toFolderName: folderNameOf(upload, target),
        state:
          refusal === undefined
            ? { kind: "waiting" }
            : { kind: "failed", reason: refusal, final: true },
        bytes: { done: 0, total: upload.file.size },
        files: null,
      });
      if (refusal !== undefined) continue;
      const job: UploadJob = {
        id,
        batch,
        upload,
        name,
        key: unfinishedUploadKey(upload, target),
        uploadId: undefined,
        onClash: undefined,
        completeSent: false,
        controller: new AbortController(),
        cancelled: false,
      };
      batch.jobs.push(job);
      this.jobs.set(id, job);
      this.waiting.push(job);
    }
    this.setRows([...this.rowList, ...added]);
    this.pump();
  }

  trackTransfer(transfer: TransferToTrack): TrackedTransfer {
    const transferId = this.options.newId();
    this.setRows([
      ...this.rowList,
      {
        id: transferId,
        kind: transfer.kind,
        entryKind: transfer.entryKind,
        name: transfer.name,
        toFolderName: transfer.toFolderName,
        state: { kind: "running" },
        bytes: { done: 0, total: 0 },
        files: null,
      },
    ]);
    return {
      transferId,
      finish: (outcome) =>
        this.update(transferId, (row) => ({
          ...row,
          state: { kind: outcome === "done" ? "done" : "skipped" },
        })),
      fail: (reason) =>
        this.update(transferId, (row) => ({
          ...row,
          state: { kind: "failed", reason, final: true },
        })),
    };
  }

  /** A move's or copy's progress as its event counts it. */
  transferProgress(transferId: string, files: FilesSpaceCount, bytes: FilesSpaceCount): void {
    this.update(transferId, (row) => (isActive(row) ? { ...row, files, bytes } : row));
  }

  cancel(rowId: string): void {
    const job = this.jobs.get(rowId);
    const row = this.row(rowId);
    if (job === undefined || row === undefined || !isActive(row)) return;
    this.cancelJob(job);
  }

  tryAgain(rowId: string): void {
    const job = this.jobs.get(rowId);
    const row = this.row(rowId);
    if (job === undefined || row === undefined || !canTryAgain(row)) return;
    job.cancelled = false;
    job.controller = new AbortController();
    this.setState(rowId, { kind: "waiting" });
    this.waiting.push(job);
    this.pump();
  }

  /** Clears the rows that ended, as the panel's Close does once nothing runs. */
  clearEnded(): void {
    const kept = this.rowList.filter(isActive);
    for (const row of this.rowList) if (!isActive(row)) this.jobs.delete(row.id);
    this.setRows(kept);
  }

  /** Cancelled, the row leaves the panel. */
  private cancelJob(job: UploadJob): void {
    job.cancelled = true;
    job.controller.abort();
    this.jobs.delete(job.id);
    this.setRows(this.rowList.filter((row) => row.id !== job.id));
    this.forget(job);
  }

  private forget(job: UploadJob): void {
    this.options.unfinishedUploads.delete(job.key);
    const uploadId = job.uploadId;
    job.uploadId = undefined;
    if (uploadId !== undefined) {
      this.options.api.abortUpload(job.batch.target.filesSpaceId, uploadId).catch(() => undefined);
    }
  }

  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    this.idle = (async () => {
      try {
        for (let job = this.waiting.shift(); job !== undefined; job = this.waiting.shift()) {
          if (job.cancelled || this.row(job.id)?.state.kind !== "waiting") continue;
          // One after another: the next begins once this one ended.
          await this.run(job);
        }
      } finally {
        this.pumping = false;
      }
    })();
  }

  private async run(job: UploadJob): Promise<void> {
    this.setState(job.id, { kind: "running" });
    try {
      for (;;) {
        try {
          await this.attempt(job);
          return;
        } catch (error) {
          if (job.cancelled || !isConnectionLost(error)) throw error;
          this.setState(job.id, { kind: "connection-lost" });
          await this.options.waitToRetry();
          if (job.cancelled) return;
          this.setState(job.id, { kind: "running" });
        }
      }
    } catch (error) {
      if (job.cancelled) {
        this.forget(job);
        return;
      }
      if (error instanceof ClashClosed) {
        this.forget(job);
        for (const other of job.batch.jobs) {
          if (other === job || this.row(other.id)?.state.kind === "waiting") this.cancelJob(other);
        }
        return;
      }
      const refusal = writeRefusalOf(error);
      const reason =
        refusal?.kind === "full"
          ? filesSpaceFull(job.batch.target.filesSpaceName)
          : error instanceof Error
            ? error.message
            : String(error);
      // A 422 is a rule refusing the upload as it is, which trying again would meet again.
      const final = error instanceof ApiError && error.status === 422;
      this.setState(job.id, { kind: "failed", reason, final });
    }
  }

  private async attempt(job: UploadJob): Promise<void> {
    const { api } = this.options;
    const filesSpaceId = job.batch.target.filesSpaceId;
    const folderId = await this.folderOf(job);
    this.checkCancelled(job);
    job.uploadId ??= this.options.unfinishedUploads.get(job.key)?.uploadId;
    let upload: FilesSpaceUpload | undefined;
    if (job.uploadId !== undefined) {
      try {
        upload = await api.readUpload(filesSpaceId, job.uploadId);
      } catch (error) {
        if (isConnectionLost(error)) throw error;
        this.options.unfinishedUploads.delete(job.key);
        job.uploadId = undefined;
        // Gone after Complete was sent: written, most likely, so beginning again would clash
        // with the file itself.
        if (job.completeSent) {
          await this.settleLostAnswer(job, folderId);
          return;
        }
        // Gone, as past its time: begun again from the first part.
      }
    }
    if (upload === undefined) {
      const begun = await this.begun(job, folderId);
      if (begun === null) {
        this.setState(job.id, { kind: "skipped" });
        return;
      }
      upload = begun;
      job.uploadId = upload.id;
      job.completeSent = false;
      this.options.unfinishedUploads.set(job.key, { uploadId: upload.id, savedAt: this.now() });
    }
    this.checkCancelled(job);
    await this.sendParts(job, upload);
    const written = await this.completed(job, upload);
    this.checkCancelled(job);
    this.options.unfinishedUploads.delete(job.key);
    job.uploadId = undefined;
    this.update(job.id, (row) => ({
      ...row,
      state: { kind: written.entry === null ? "skipped" : "done" },
      bytes: { done: row.bytes.total, total: row.bytes.total },
    }));
  }

  /** The upload begun, or null when it is skipped onto a name already there. */
  private async begun(job: UploadJob, folderId: string | null): Promise<FilesSpaceUpload | null> {
    const { api } = this.options;
    const { batch } = job;
    const filesSpaceId = batch.target.filesSpaceId;
    // Replace and Keep both act only on a clash, so the rest's answer goes with the begin; Skip
    // would skip a free name too, so it waits for the clash.
    if (batch.forTheRest !== "skip") job.onClash ??= batch.forTheRest;
    if (job.onClash === "skip") return null;
    const upload = { folderId, name: job.name, size: job.upload.file.size };
    try {
      return await api.beginUpload(filesSpaceId, { ...upload, onClash: job.onClash ?? "ask" });
    } catch (error) {
      if (!isNameAlreadyThere(error) || job.onClash !== undefined) throw error;
      const choice = batch.forTheRest ?? (await this.choose(job));
      job.onClash = choice;
      if (choice === "skip") return null;
      return api.beginUpload(filesSpaceId, { ...upload, onClash: choice });
    }
  }

  /**
   * After Complete's answer was lost and its upload is gone: done when the file is in its folder
   * under its name with its size, else failed for good, as trying again would clash with it.
   */
  private async settleLostAnswer(job: UploadJob, folderId: string | null): Promise<void> {
    // Keep both wrote it under another name, which the lost answer held.
    const size =
      job.onClash === "keep-both"
        ? null
        : await this.options.api.findFile(job.batch.target.filesSpaceId, folderId, job.name);
    this.checkCancelled(job);
    if (size === job.upload.file.size) {
      this.update(job.id, (row) => ({
        ...row,
        state: { kind: "done" },
        bytes: { done: row.bytes.total, total: row.bytes.total },
      }));
      return;
    }
    const reason = answerLost(folderNameOf(job.upload, job.batch.target));
    this.setState(job.id, { kind: "failed", reason, final: true });
  }

  private async sendParts(job: UploadJob, upload: FilesSpaceUpload): Promise<void> {
    const { file } = job.upload;
    const sentOf = (parts: number): number => Math.min(file.size, parts * upload.partSize);
    this.setBytes(job.id, sentOf(upload.partsReceived));
    for (let part = upload.partsReceived + 1; part <= upload.partCount; part++) {
      this.checkCancelled(job);
      const start = (part - 1) * upload.partSize;
      const bytes = file.slice(start, Math.min(start + upload.partSize, file.size));
      const answer = await this.options.api.sendUploadPart(
        job.batch.target.filesSpaceId,
        upload.id,
        part,
        bytes,
        job.controller.signal,
      );
      this.setBytes(job.id, sentOf(answer.partsReceived));
    }
    this.checkCancelled(job);
  }

  private async completed(job: UploadJob, upload: FilesSpaceUpload): Promise<FilesSpaceWritten> {
    const { api } = this.options;
    const filesSpaceId = job.batch.target.filesSpaceId;
    job.completeSent = true;
    try {
      return await api.completeUpload(
        filesSpaceId,
        upload.id,
        job.onClash === undefined ? {} : { onClash: job.onClash },
      );
    } catch (error) {
      // A name taken meanwhile, as the begin's answer didn't hold it.
      if (!isNameAlreadyThere(error) || job.onClash !== undefined) throw error;
      const choice = job.batch.forTheRest ?? (await this.choose(job));
      job.onClash = choice;
      return api.completeUpload(filesSpaceId, upload.id, { onClash: choice });
    }
  }

  private async choose(job: UploadJob): Promise<ClashChoice> {
    const moreCount = job.batch.jobs.filter(
      (other) => other !== job && this.row(other.id)?.state.kind === "waiting",
    ).length;
    const answer = await this.options.askClash(
      {
        name: job.name,
        entryKind: "file",
        folderName: folderNameOf(job.upload, job.batch.target),
        write: "upload",
        moreCount,
      },
      job.controller.signal,
    );
    this.checkCancelled(job);
    if (answer === null) throw new ClashClosed();
    job.onClash = answer.choice;
    if (answer.forTheRest) job.batch.forTheRest = answer.choice;
    return answer.choice;
  }

  /** The folder the file goes in, its upload's folders made first, or found when already there. */
  private async folderOf(job: UploadJob): Promise<string | null> {
    const { target, folders } = job.batch;
    const names = job.upload.relativePath.split("/").slice(0, -1);
    let parent = target.folderId;
    for (let index = 0; index < names.length; index++) {
      const path = names.slice(0, index + 1).join("/");
      let folder = folders.get(path);
      if (folder === undefined) {
        folder = this.madeOrFound(target.filesSpaceId, parent, names[index] ?? "");
        folders.set(path, folder);
        // A failure is tried again on the next try, not remembered.
        folder.catch(() => folders.delete(path));
      }
      parent = await folder;
    }
    return parent;
  }

  private async madeOrFound(
    filesSpaceId: string,
    parent: string | null,
    name: string,
  ): Promise<string | null> {
    const { api } = this.options;
    try {
      const written = await api.makeFolder(filesSpaceId, parent, name, "ask");
      if (written.entry !== null) return written.entry.id;
    } catch (error) {
      if (!isNameAlreadyThere(error)) throw error;
      const found = await api.findFolder(filesSpaceId, parent, name);
      if (found === null) throw error;
      return found;
    }
    const found = await api.findFolder(filesSpaceId, parent, name);
    if (found === null) throw new Error(`${name} can't be made.`);
    return found;
  }

  private checkCancelled(job: UploadJob): void {
    if (job.cancelled) throw new Cancelled();
  }

  private row(rowId: string): ProgressRow | undefined {
    return this.rowList.find((row) => row.id === rowId);
  }

  private setState(rowId: string, state: ProgressRowState): void {
    this.update(rowId, (row) => ({ ...row, state }));
  }

  private setBytes(rowId: string, done: number): void {
    this.update(rowId, (row) => ({ ...row, bytes: { done, total: row.bytes.total } }));
  }

  private update(rowId: string, change: (row: ProgressRow) => ProgressRow): void {
    let changed = false;
    const rows = this.rowList.map((row) => {
      if (row.id !== rowId) return row;
      const next = change(row);
      changed ||= next !== row;
      return next;
    });
    if (changed) this.setRows(rows);
  }

  private setRows(rows: readonly ProgressRow[]): void {
    this.rowList = rows;
    for (const listener of this.listeners) listener();
  }
}

/** The folder a file lands in: the last folder of its path, or the target's own. */
function folderNameOf(upload: FileToUpload, target: UploadTarget): string {
  return upload.relativePath.split("/").slice(0, -1).at(-1) ?? target.folderName;
}
