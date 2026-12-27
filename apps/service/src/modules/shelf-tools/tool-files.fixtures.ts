import type { Provider } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PostgresToolFileChangesRepository } from "./adapters/postgres/postgres-tool-file-changes-repository.js";
import { PostgresToolFolderRepository } from "./adapters/postgres/postgres-tool-folder-repository.js";
import { FileChanges } from "./application/file-changes.js";
import { FolderWriteGate } from "./application/folder-write-gate.js";
import { ToolFileCalls } from "./application/tool-file-calls.js";
import { ToolFolders } from "./application/tool-folders.js";
import { ShelfToolRefused } from "./domain/shelf-tool-refused.js";
import type { UserMention } from "./domain/shelf-tool.js";
import { ToolCallRefused } from "./domain/tool-call.js";
import type { ToolFileEntry, ToolFileRead } from "./domain/tool-file.js";
import type { FilesSpacePlace, FolderLanding } from "./domain/tool-folder.js";
import { ToolFileChangesRepository } from "./ports/tool-file-changes-repository.js";
import {
  ToolFileStore,
  type FilesSpaceStanding,
  type FolderChanger,
  type FolderMove,
  type FolderMoved,
  type FolderPlace,
  type FolderRename,
  type FolderSize,
  type StoredFolder,
} from "./ports/tool-file-store.js";
import { ToolFolderRepository } from "./ports/tool-folder-repository.js";
import { ToolsFolderSetting } from "./ports/tools-folder-setting.js";

export const NAS = "50000000-0000-4000-8000-000000000001";
export const CLOUD = "50000000-0000-4000-8000-000000000002";
/** A folder "tools" of each Files space, to choose as the tools' folder. */
export const NAS_TOOLS: FolderPlace = {
  filesSpaceId: NAS,
  folderId: "60000000-0000-4000-8000-000000000001",
};
export const CLOUD_TOOLS: FolderPlace = {
  filesSpaceId: CLOUD,
  folderId: "60000000-0000-4000-8000-000000000002",
};

interface KeptFile {
  readonly entryId: string;
  readonly kind: "file" | "folder";
  readonly content: Uint8Array;
  readonly changeTag: string | null;
}

interface KeptInMemory {
  place: FilesSpacePlace;
  readonly files: Map<string, KeptFile>;
}

/** The Files spaces NAS and Cloud, in memory: what goes wrong in them is what the test sets. */
export class FilesInMemory extends ToolFileStore {
  readonly spaces = new Map<string, FilesSpaceStanding>(
    [
      { id: NAS, name: "NAS" },
      { id: CLOUD, name: "Cloud" },
    ].map((space) => [
      space.id,
      { ...space, unreachable: null, lastAnsweredAt: null, isBeingCopied: false },
    ]),
  );
  readonly folders = new Map<string, KeptInMemory>();
  /** The folders deleted outside The Office, by their ids. */
  readonly gone = new Set<string>();
  /** Who made each change, with what it was. */
  readonly changes: { readonly what: string; readonly by: FolderChanger }[] = [];
  /** Awaited before each move of a whole folder, by the name it moves. */
  beforeMove: (path: string, move: FolderMove) => Promise<FolderMoved | undefined> = () =>
    Promise.resolve(undefined);
  /** Awaited before each rename, once its landing is told. */
  beforeRename: () => Promise<FolderMoved | undefined> = () => Promise.resolve(undefined);
  /** Awaited before each write. */
  beforeWrite: () => Promise<void> = () => Promise.resolve();
  settled: FolderMoved | undefined;
  toolsFolderIds: () => Promise<readonly string[]> = () => Promise.resolve([]);
  leftBehindError: string | null = null;

  knowToolFolders(ids: () => Promise<readonly string[]>): void {
    this.toolsFolderIds = ids;
  }

  fail(filesSpaceId: string, error: string | null): void {
    const space = this.spaces.get(filesSpaceId)!;
    const unreachable = error === null ? null : { error, since: new Date() };
    this.spaces.set(filesSpaceId, { ...space, unreachable });
  }

  names(): string[] {
    return [...this.folders.values()].map(({ place }) => place.path).toSorted();
  }

  locate(folderId: string): Promise<StoredFolder | undefined> {
    const kept = this.folders.get(folderId);
    return Promise.resolve(kept && { folderId, ...kept.place });
  }

  async isGone(folderId: string): Promise<boolean> {
    const kept = this.folders.get(folderId);
    if (kept) await this.refuseUnlessAnswering([kept.place.filesSpaceId]);
    return this.isKnownGone(folderId);
  }

  isKnownGone(folderId: string): Promise<boolean> {
    return Promise.resolve(this.gone.has(folderId) || !this.folders.has(folderId));
  }

  async make({ filesSpaceId }: FolderPlace, name: string, by: FolderChanger) {
    await Promise.resolve();
    this.refuseUnreachable(filesSpaceId);
    const folderId = randomUUID();
    const place = { filesSpaceId, path: this.freePath(filesSpaceId, name) };
    this.folders.set(folderId, { place, files: new Map() });
    this.changes.push({ what: `make ${place.path}`, by });
    return { folderId, ...place };
  }

  async rename({ folderId, name, landing }: FolderRename, by: FolderChanger): Promise<FolderMoved> {
    const kept = this.kept(folderId);
    const { filesSpaceId } = kept.place;
    if (kept.place.path === `tools/${name}`) {
      return { state: "moved", filesSpaceId, leftBehind: null };
    }
    const to = { filesSpaceId, path: this.freePath(filesSpaceId, name) };
    await landing({ from: kept.place, to });
    const ended = await this.beforeRename();
    if (ended) return ended;
    kept.place = to;
    this.changes.push({ what: `rename ${to.path}`, by });
    return { state: "moved", filesSpaceId, leftBehind: null };
  }

  size(folderId: string): Promise<FolderSize> {
    const files = [...(this.folders.get(folderId)?.files.values() ?? [])].filter(
      ({ kind }) => kind === "file",
    );
    const bytes = files.reduce((sum, { content }) => sum + content.length, 0);
    return Promise.resolve({ files: files.length, bytes, binBytes: 0 });
  }

  async entry(folderId: string, path: string): Promise<ToolFileEntry | undefined> {
    await Promise.resolve();
    if (path.includes("..")) throw new ToolCallRefused("wrong-call", "A path has no ..");
    const file = this.kept(folderId).files.get(path);
    return file && entryOf(path, file);
  }

  async list(folderId: string, folder: string) {
    await Promise.resolve();
    const { files } = this.kept(folderId);
    if (folder !== "" && files.get(folder)?.kind !== "folder") return null;
    const entries = [...files].map(([path, file]) => entryOf(path, file));
    return { entries, next: null };
  }

  async read(folderId: string, path: string, range: { from: number; to: number | undefined }) {
    await Promise.resolve();
    const file = this.kept(folderId).files.get(path);
    if (file?.kind !== "file" || file.changeTag === null) return null;
    return {
      bytes: file.content.slice(range.from, range.to),
      size: file.content.length,
      changeTag: file.changeTag,
    } satisfies ToolFileRead;
  }

  async write(
    folderId: string,
    path: string,
    content: Uint8Array,
    changeTag: string | null,
    by: FolderChanger,
  ) {
    await this.beforeWrite();
    const { files } = this.kept(folderId);
    if ((files.get(path)?.changeTag ?? null) !== changeTag) throw changed(path);
    const written = { entryId: randomUUID(), kind: "file", content, changeTag: randomUUID() };
    files.set(path, written as KeptFile);
    this.changes.push({ what: `write ${path}`, by });
    return { changeTag: written.changeTag };
  }

  async makeFolder(folderId: string, path: string): Promise<void> {
    await Promise.resolve();
    this.kept(folderId).files.set(path, {
      entryId: randomUUID(),
      kind: "folder",
      content: new Uint8Array(),
      changeTag: null,
    });
  }

  async move(folderId: string, path: string, toPath: string, changeTag: string | null) {
    await Promise.resolve();
    const { files } = this.kept(folderId);
    const file = files.get(path);
    if (!file || file.changeTag !== changeTag) throw changed(path);
    files.delete(path);
    files.set(toPath, file);
    return { changeTag: file.changeTag };
  }

  async delete(folderId: string, path: string, changeTag: string | null): Promise<boolean> {
    await Promise.resolve();
    const { files } = this.kept(folderId);
    const file = files.get(path);
    if (file && file.changeTag !== changeTag) throw changed(path);
    return files.delete(path);
  }

  async moveWhole(move: FolderMove): Promise<FolderMoved> {
    const kept = this.kept(move.folderId);
    const name = kept.place.path.split("/").at(-1)!;
    const { filesSpaceId } = move.to;
    const to = { filesSpaceId, path: this.freePath(filesSpaceId, name) };
    await move.landing({ from: kept.place, to });
    const ended = await this.beforeMove(name, move);
    if (ended) return ended;
    kept.place = to;
    return { state: "moved", filesSpaceId, leftBehind: null };
  }

  settleMove(folderId: string, { to }: FolderLanding): Promise<FolderMoved> {
    if (this.settled) return Promise.resolve(this.settled);
    this.kept(folderId).place = to;
    return Promise.resolve({
      state: "moved",
      filesSpaceId: to.filesSpaceId,
      leftBehind: null,
    });
  }

  removeLeftBehind(): Promise<string | null> {
    return Promise.resolve(this.leftBehindError);
  }

  async refuseUnlessAnswering(filesSpaceIds: readonly string[]): Promise<void> {
    await Promise.resolve();
    for (const id of filesSpaceIds) {
      const { name, unreachable } = this.spaces.get(id)!;
      if (unreachable) throw new ShelfToolRefused([`${name}: ${unreachable.error}`]);
    }
  }

  filesSpaces(): Promise<readonly FilesSpaceStanding[]> {
    return Promise.resolve([...this.spaces.values()]);
  }

  private kept(folderId: string): KeptInMemory {
    const kept = this.folders.get(folderId);
    if (!kept || this.gone.has(folderId))
      throw new ToolCallRefused("files-gone", "This tool's folder is gone.");
    this.refuseUnreachable(kept.place.filesSpaceId);
    return kept;
  }

  private refuseUnreachable(filesSpaceId: string): void {
    const { name, unreachable } = this.spaces.get(filesSpaceId)!;
    if (unreachable) throw new ToolCallRefused("files-unreachable", `${name} can't be reached.`);
  }

  private freePath(filesSpaceId: string, name: string): string {
    const taken = [...this.folders.values()]
      .filter(({ place }) => place.filesSpaceId === filesSpaceId)
      .map(({ place }) => place.path);
    for (let number = 1; ; number++) {
      const path = `tools/${name}${number === 1 ? "" : ` (${number})`}`;
      if (!taken.includes(path)) return path;
    }
  }
}

/** The tools' folder, chosen by the test: "tools" of whichever Files space. */
export class ChosenToolsFolder extends ToolsFolderSetting {
  place: FolderPlace | undefined;
  /** Why the next choices are refused. */
  refusal: string | undefined;

  current() {
    return Promise.resolve(this.place && { ...this.place, path: "tools" });
  }

  async check(): Promise<void> {
    await Promise.resolve();
    if (this.refusal !== undefined) throw new ShelfToolRefused([this.refusal]);
  }

  async set(choice: FolderPlace, _by: UserMention): Promise<void> {
    await Promise.resolve();
    this.place = choice;
  }
}

/** What a tool's files calls need, over the test's database and `files`. */
export function toolFilesProviders(
  files: ToolFileStore = new FilesInMemory(),
  setting: ToolsFolderSetting = new ChosenToolsFolder(),
): Provider[] {
  return [
    { provide: ToolFolderRepository, useClass: PostgresToolFolderRepository },
    { provide: ToolFileChangesRepository, useClass: PostgresToolFileChangesRepository },
    { provide: ToolFileStore, useValue: files },
    { provide: ToolsFolderSetting, useValue: setting },
    FileChanges,
    FolderWriteGate,
    ToolFileCalls,
    ToolFolders,
  ];
}

function entryOf(path: string, { entryId, kind, content, changeTag }: KeptFile): ToolFileEntry {
  const name = path.split("/").at(-1)!;
  return { entryId, path, name, kind, size: content.length, changedAt: null, changeTag };
}

function changed(path: string): ToolCallRefused {
  return new ToolCallRefused("changed-since", `${path} changed since it was read.`);
}
