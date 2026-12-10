import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { CredentialMask, type CredentialShown } from "../domain/credential-mask.js";
import {
  COPY_CANCELLED_ERROR,
  COPY_CUT_BY_RESTART_ERROR,
  type CopyPlace,
  type FilesSpaceCopyRecord,
} from "../domain/files-space-copy.js";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceCopyEnded,
  FilesSpaceCopyProgressed,
  FilesSpaceCopyStarted,
  FilesSpaceStorageChanged,
  type MadeBy,
} from "../domain/files-space-events.js";
import type { CredentialField, EntryKind } from "../domain/files-space-records.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { OFFICE_BIN_FOLDER, isInOfficeFolder } from "../domain/office-folder.js";
import type { StorageCredential, StorageCredentials } from "../domain/storage-credential.js";
import { StorageFailure } from "../domain/storage-failure.js";
import {
  FilesSpaceCopyRepository,
  type ChangeTagCopied,
} from "../ports/files-space-copy-repository.js";
import { FilesSpaceIndexRepository } from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { StorageAdapters } from "../ports/storage-adapters.js";
import { copyAcross, StorageFailuresAs, type CopyProgress } from "./copy-across.js";
import { FilesSpaceCopyGate } from "./files-space-copy-gate.js";
import { FilesSpaceCredentialMasks } from "./files-space-credential-masks.js";
import { listWhole } from "./files-space-index.js";
import { FilesSpaceLocalRoots } from "./files-space-local-roots.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { FilesSpaceUploads } from "./files-space-uploads.js";
import { childPath, parentPath } from "./files-space-writes.js";

/** How often, at most, a copy's progress goes out (spec §2.17 Defaults, "Changing storage"). */
export const COPY_PROGRESS_EVERY_MS = 1000;

/** A file or folder to copy, by its path from the root; a file of the index with its entry's id. */
interface ItemToCopy {
  readonly path: string;
  readonly kind: EntryKind;
  readonly size: number;
  readonly entryId: string | null;
}

/** A copy running in this process, which Cancel asks to stop. */
interface CopyRunning {
  readonly copyId: string;
  cancelled: boolean;
  ended: Promise<void>;
}

/** A failure of the new place's storage, kept apart so the old place isn't marked Unreachable. */
class NewPlaceFailure extends Error {
  constructor(readonly failure: StorageFailure) {
    super(failure.storageMessage);
    this.name = "NewPlaceFailure";
  }
}

/** Cancel, as the copy sees it between two parts. */
class CopyCancelled extends Error {
  constructor() {
    super(COPY_CANCELLED_ERROR);
    this.name = "CopyCancelled";
  }
}

/**
 * Copying a Files space to its new storage (spec §2.17, "The copy"), in this process rather than as
 * Busy work: the Files space is read-only meanwhile (`FilesSpaceCopyGate`), its unfinished uploads
 * aborted; every file and folder below the root, the bin's included, is read from the old place,
 * written to the new one and checked by its size; then it switches, in one transaction. A failure,
 * Cancel or The Office stopping leaves it on its old place, writable, and removes what was copied.
 */
@Injectable()
export class FilesSpaceCopies {
  private readonly logger = new Logger(FilesSpaceCopies.name);
  private readonly runningHere = new Map<string, CopyRunning>();

  constructor(
    private readonly copies: FilesSpaceCopyRepository,
    private readonly repository: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly storages: FilesSpaceStorages,
    private readonly adapters: StorageAdapters,
    private readonly gate: FilesSpaceCopyGate,
    private readonly uploads: FilesSpaceUploads,
    private readonly credentialMasks: FilesSpaceCredentialMasks,
    private readonly localRoots: FilesSpaceLocalRoots,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  /**
   * As The Office starts, a copy still marked running was cut by a stop: it fails, its partial copy
   * removed, and its Files space stays on its old place. Called by The Office's start-up rather
   * than as the module starts, so a test app never fails another one's copy.
   */
  async failCutByRestart(): Promise<void> {
    for (const copy of await this.copies.running()) {
      if (this.runningHere.has(copy.filesSpaceId)) continue;
      try {
        await this.removeAll(copy, await this.repository.credentials(copy.filesSpaceId, "new"));
      } catch (error) {
        this.logger.warn(
          `The partial copy of Files space ${copy.filesSpaceId} couldn't be removed: ${String(this.credentialMasks.mask(String(error)))}`,
        );
      }
      await this.ended(copy, "failed", COPY_CUT_BY_RESTART_ERROR);
    }
  }

  /** The newest copy of each of these Files spaces, running or ended, by Files space id. */
  newest(filesSpaceIds: readonly string[]): Promise<ReadonlyMap<string, FilesSpaceCopyRecord>> {
    return this.copies.newest(filesSpaceIds);
  }

  /** Whether the Files space is being copied now. */
  isCopying(filesSpaceId: string): boolean {
    return this.gate.isCopying(filesSpaceId);
  }

  /**
   * Starts copying a Files space to a new place that passed the connection check: makes it
   * read-only once the writes under way have finished, aborts its unfinished uploads, keeps the
   * copy with the new place's credentials, and runs it in the background.
   */
  async start(
    filesSpace: FilesSpace,
    to: CopyPlace,
    credentials: StorageCredentials,
    madeBy: MadeBy,
  ): Promise<void> {
    await this.gate.beginCopy(filesSpace.id, filesSpace.name, 0);
    const copy = {
      id: randomUUID(),
      filesSpaceId: filesSpace.id,
      to,
      startedBy: madeBy.author,
      startedAt: this.schedule.now(),
    };
    try {
      await this.uploads.abortAll(filesSpace.id);
      await this.copies.start(copy, credentials);
    } catch (error) {
      this.gate.endCopy(filesSpace.id);
      throw error;
    }
    await this.credentialMasks.refresh();
    await this.localRoots.refresh();
    await this.events.publish(new FilesSpaceCopyStarted(filesSpace.id, copy.id, madeBy));
    const running: CopyRunning = { copyId: copy.id, cancelled: false, ended: Promise.resolve() };
    const record: FilesSpaceCopyRecord = {
      ...copy,
      state: "copying",
      files: { done: 0, total: 0 },
      bytes: { done: 0, total: 0 },
      error: null,
      endedAt: null,
    };
    running.ended = this.run(filesSpace, record, credentials, running, madeBy)
      .catch((error: unknown) => {
        // The masks were refreshed without the new place's credentials as the copy ended.
        const newPlaceMasked = maskOf(filesSpace.name, [credentials]).mask(String(error));
        this.logger.error(
          `The copy of Files space ${filesSpace.id} didn't end cleanly: ${this.credentialMasks.mask(newPlaceMasked)}`,
        );
      })
      .finally(() => {
        this.gate.endCopy(filesSpace.id);
        this.runningHere.delete(filesSpace.id);
      });
    this.runningHere.set(filesSpace.id, running);
  }

  /**
   * Cancel: the copy stops, its partial copy is removed and the Files space stays on its old
   * place; answers once it has ended. Refused when the Files space isn't being copied.
   */
  async cancel(filesSpace: FilesSpace): Promise<void> {
    const running = this.runningHere.get(filesSpace.id);
    if (running === undefined) {
      throw new FilesSpaceRefused([`${filesSpace.name} isn't being copied.`]);
    }
    running.cancelled = true;
    await running.ended;
  }

  /** Answers once the Files space's copy running now has ended, however; at once when none runs. */
  async whenEnded(filesSpaceId: string): Promise<void> {
    await this.runningHere.get(filesSpaceId)?.ended;
  }

  private async run(
    filesSpace: FilesSpace,
    copy: FilesSpaceCopyRecord,
    credentials: StorageCredentials,
    running: { readonly cancelled: boolean },
    madeBy: MadeBy,
  ): Promise<void> {
    const made: string[] = [];
    try {
      const changeTags = await this.copied(filesSpace, copy, credentials, running, made);
      if (running.cancelled) throw new CopyCancelled();
      await this.switchTo(filesSpace, copy, changeTags, madeBy);
    } catch (thrown) {
      await this.notSwitched(filesSpace, copy, credentials, made, thrown);
      return;
    }
    // Past the switch the new place holds the Files space's files: nothing here may remove them.
    await this.switched(filesSpace, copy, madeBy);
  }

  /** A failure or Cancel before the switch: the partial copy removed, the error kept, masked. */
  private async notSwitched(
    filesSpace: FilesSpace,
    copy: FilesSpaceCopyRecord,
    credentials: StorageCredentials,
    made: readonly string[],
    thrown: unknown,
  ): Promise<void> {
    const cancelled = thrown instanceof CopyCancelled;
    const mask = maskOf(filesSpace.name, [
      await this.repository.credentials(filesSpace.id, "current"),
      credentials,
    ]);
    const error = cancelled ? COPY_CANCELLED_ERROR : mask.mask(errorWords(thrown));
    await this.removeMade(copy, credentials, made);
    await this.ended(copy, cancelled ? "cancelled" : "failed", error);
  }

  /**
   * Copies every file and folder, recording each path it made whose folder was there before, so a
   * failure removes them; answers the new change tags of the index's files.
   */
  private async copied(
    filesSpace: FilesSpace,
    copy: FilesSpaceCopyRecord,
    credentials: StorageCredentials,
    running: { readonly cancelled: boolean },
    made: string[],
  ): Promise<ChangeTagCopied[]> {
    return this.adapters.withStorageApart(
      { filesSpaceId: filesSpace.id, ...copy.to },
      credentials,
      (opened) => {
        const target = new StorageFailuresAs(opened, (failure) => new NewPlaceFailure(failure));
        return this.storages.withStorage(filesSpace, async (source) => {
          const items = await this.itemsToCopy(filesSpace, source);
          const progress = new Progress(this, copy, items, running);
          await progress.send(true);
          const madeFolders = new Set<string>();
          const changeTags: ChangeTagCopied[] = [];
          for (const item of items) {
            if (running.cancelled) throw new CopyCancelled();
            const parent = parentPath(item.path);
            const ownParent = parent !== "" && madeFolders.has(parent);
            if (item.kind === "folder") {
              if ((await target.stat(item.path))?.kind === "folder") continue;
              await target.makeFolder(item.path);
              madeFolders.add(item.path);
              if (!ownParent) made.push(item.path);
              continue;
            }
            const size = (await source.stat(item.path))?.size ?? item.size;
            progress.resized(item.size, size);
            if (!ownParent) made.push(item.path);
            const written = await copyAcross(source, item.path, target, item.path, size, progress);
            if (item.entryId !== null) {
              changeTags.push({
                entryId: item.entryId,
                changeTag: written.changeTag,
                modifiedAt: written.modifiedAt,
              });
            }
          }
          await progress.send(true);
          return changeTags;
        });
      },
    );
  }

  /**
   * What the copy takes: the index's files and folders, each folder before what it holds, then the
   * bin under `.office/bin/`; `.office/uploads/` stays behind, as its uploads were aborted.
   */
  private async itemsToCopy(
    filesSpace: FilesSpace,
    source: FilesSpaceStorage,
  ): Promise<ItemToCopy[]> {
    const items: ItemToCopy[] = [];
    const root = await this.index.root(filesSpace.id);
    const folders = root === undefined ? [] : [root.id];
    for (let folderId = folders.shift(); folderId !== undefined; folderId = folders.shift()) {
      for (const child of await this.index.children(filesSpace.id, folderId)) {
        if (isInOfficeFolder(child.path)) continue;
        items.push({ path: child.path, kind: child.kind, size: child.size, entryId: child.id });
        if (child.kind === "folder") folders.push(child.id);
      }
    }
    if ((await source.stat(OFFICE_BIN_FOLDER))?.kind !== "folder") return items;
    items.push({ path: OFFICE_BIN_FOLDER, kind: "folder", size: 0, entryId: null });
    const binFolders = [OFFICE_BIN_FOLDER];
    for (let folder = binFolders.shift(); folder !== undefined; folder = binFolders.shift()) {
      for (const listing of await listWhole(source, folder)) {
        const path = childPath(folder, listing.name);
        items.push({ path, kind: listing.kind, size: listing.size, entryId: null });
        if (listing.kind === "folder") binFolders.push(path);
      }
    }
    return items;
  }

  /** The switch, once every file is checked: one transaction, after which the new place is in use. */
  private async switchTo(
    filesSpace: FilesSpace,
    copy: FilesSpaceCopyRecord,
    changeTags: readonly ChangeTagCopied[],
    madeBy: MadeBy,
  ): Promise<void> {
    const at = this.schedule.now();
    await this.copies.switchTo(
      copy,
      changeTags,
      {
        filesSpaceId: filesSpace.id,
        change: "storage-changed",
        entryId: null,
        path: null,
        toPath: null,
        detail: { toStorageKind: copy.to.settings.kind, copied: true },
        madeBy,
        at,
      },
      at,
    );
  }

  /** Once switched: the old place's storage closed, writable again, and the change told. */
  private async switched(
    filesSpace: FilesSpace,
    copy: FilesSpaceCopyRecord,
    madeBy: MadeBy,
  ): Promise<void> {
    this.adapters.close(filesSpace.id);
    this.gate.endCopy(filesSpace.id);
    await this.credentialMasks.refresh();
    await this.events.publish(
      new FilesSpaceStorageChanged(filesSpace.id, filesSpace.name, copy.to.settings.kind, madeBy),
    );
  }

  /** Removes what the copy made on the new place, newest first; a path that won't go is logged. */
  private async removeMade(
    copy: FilesSpaceCopyRecord,
    credentials: StorageCredentials,
    made: readonly string[],
  ): Promise<void> {
    if (made.length === 0) return;
    try {
      await this.adapters.withStorageApart(
        { filesSpaceId: copy.filesSpaceId, ...copy.to },
        credentials,
        async (target) => {
          for (const path of made.toReversed()) {
            await target.delete(path).catch((error: unknown) => {
              if (!(error instanceof StorageFailure) || error.kind !== "not-found") throw error;
            });
          }
        },
      );
    } catch (error) {
      this.logger.warn(
        `The partial copy of Files space ${copy.filesSpaceId} wasn't removed whole: ${this.credentialMasks.mask(String(error))}`,
      );
    }
  }

  /**
   * Removes a copy cut by a stop, whose paths made weren't kept: everything on the new place but
   * the `.office/` folder, and the bin's items in it, as the new place held nothing else when the
   * copy started.
   */
  private async removeAll(
    copy: FilesSpaceCopyRecord,
    credentials: StorageCredentials,
  ): Promise<void> {
    await this.adapters.withStorageApart(
      { filesSpaceId: copy.filesSpaceId, ...copy.to },
      credentials,
      async (target) => {
        const paths = (await listWhole(target, ""))
          .filter((listing) => !isInOfficeFolder(listing.name))
          .map((listing) => listing.name);
        if ((await target.stat(OFFICE_BIN_FOLDER))?.kind === "folder")
          paths.push(OFFICE_BIN_FOLDER);
        for (const path of paths) await target.delete(path);
      },
    );
  }

  /** Ends a copy that didn't switch: writable again, with its error, the new credentials forgotten. */
  private async ended(
    copy: FilesSpaceCopyRecord,
    end: "failed" | "cancelled",
    error: string,
  ): Promise<void> {
    await this.copies.end(copy.id, { state: end, error, at: this.schedule.now() });
    this.gate.endCopy(copy.filesSpaceId);
    await this.credentialMasks.refresh();
    await this.localRoots.refresh();
    await this.events.publish(new FilesSpaceCopyEnded(copy.filesSpaceId, copy.id, end, error));
  }

  /** The files copied of the whole, which a write refused meanwhile names at once. */
  filesCopied(
    copy: FilesSpaceCopyRecord,
    files: { readonly done: number; readonly total: number },
  ): void {
    this.gate.progressed(copy.filesSpaceId, files.done, files.total);
  }

  /** Keeps and sends how far a copy has gone. */
  async progressed(
    copy: FilesSpaceCopyRecord,
    files: { readonly done: number; readonly total: number },
    bytes: { readonly done: number; readonly total: number },
  ): Promise<void> {
    await this.copies.progressed(copy.id, files, bytes);
    await this.events.publish(
      new FilesSpaceCopyProgressed(copy.filesSpaceId, copy.id, files, bytes),
    );
  }

  /** Now, by The Office's clock. */
  now(): Date {
    return this.schedule.now();
  }
}

/**
 * How far a copy has gone: the refusal's count kept at once, the record and its event at most
 * about once a second.
 */
class Progress implements CopyProgress {
  private readonly files: { done: number; readonly total: number };
  private readonly bytes: { done: number; total: number };
  private lastSent: number | undefined;

  constructor(
    private readonly copies: FilesSpaceCopies,
    private readonly copy: FilesSpaceCopyRecord,
    items: readonly ItemToCopy[],
    private readonly running: { readonly cancelled: boolean },
  ) {
    const files = items.filter(({ kind }) => kind === "file");
    this.files = { done: 0, total: files.length };
    this.bytes = { done: 0, total: files.reduce((sum, { size }) => sum + size, 0) };
  }

  /** A file's size read now differs from the one listed: the whole follows it. */
  resized(listed: number, now: number): void {
    this.bytes.total += now - listed;
  }

  async bytesDone(count: number): Promise<void> {
    if (this.running.cancelled) throw new CopyCancelled();
    this.bytes.done += Math.max(count, 0);
    await this.send(false);
  }

  async fileDone(): Promise<void> {
    this.files.done += 1;
    await this.send(false);
  }

  async send(always: boolean): Promise<void> {
    this.copies.filesCopied(this.copy, this.files);
    const now = this.copies.now().getTime();
    if (!always && this.lastSent !== undefined && now - this.lastSent < COPY_PROGRESS_EVERY_MS) {
      return;
    }
    this.lastSent = now;
    await this.copies.progressed(this.copy, { ...this.files }, { ...this.bytes });
  }
}

/** Hides the credentials of both places, as an error may name either. */
function maskOf(filesSpaceName: string, places: readonly StorageCredentials[]): CredentialMask {
  return CredentialMask.ofEvery(
    places.flatMap((credentials) =>
      (Object.entries(credentials) as [CredentialField, StorageCredential | undefined][]).flatMap(
        ([field, credential]): CredentialShown[] =>
          credential === undefined ? [] : [{ filesSpaceName, field, credential }],
      ),
    ),
  );
}

/** The words a failed copy ends with: the storage's own message, or the error's. */
function errorWords(error: unknown): string {
  if (error instanceof StorageFailure) return error.storageMessage;
  if (error instanceof FilesSpaceRefused) return error.reasons.join(" ");
  return error instanceof Error ? error.message : String(error);
}
