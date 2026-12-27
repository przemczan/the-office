import { Injectable } from "@nestjs/common";
import {
  FilesSpaceCopies,
  FilesSpaceNotFound,
  FilesSpaces,
  KeptFolderGone,
  KeptFolderHolders,
  KeptFolders,
  type KeptEntry,
  type KeptFolder,
  type KeptFolderMoved,
  type MadeBy,
} from "../../../files/index.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import { FILE_CALL_BYTES, type ToolFileEntry, type ToolFileRead } from "../../domain/tool-file.js";
import type { FilesSpacePlace, FolderLanding } from "../../domain/tool-folder.js";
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
} from "../../ports/tool-file-store.js";
import { forTool, forUser, reasonsOf } from "./files-refusals.js";

const NOTHING_HELD: FolderSize = { files: 0, bytes: 0, binBytes: 0 };
const FOLDER_GONE = "Its folder is gone.";

/** The tools' folders as Files keeps them. */
@Injectable()
export class FilesSpacesToolFileStore extends ToolFileStore {
  constructor(
    private readonly folders: KeptFolders,
    private readonly spaces: FilesSpaces,
    private readonly copies: FilesSpaceCopies,
    private readonly holders: KeptFolderHolders,
  ) {
    super();
  }

  knowToolFolders(ids: () => Promise<readonly string[]>): void {
    this.holders.add({ keptFolderIds: ids });
  }

  async locate(folderId: string): Promise<StoredFolder | undefined> {
    const folder = await this.folders.locate(folderId);
    return folder && storedFolder(folder);
  }

  isGone(folderId: string): Promise<boolean> {
    return forUser(() => this.folders.isGone(folderId));
  }

  isKnownGone(folderId: string): Promise<boolean> {
    return this.folders.isKnownGone(folderId);
  }

  make(place: FolderPlace, name: string, by: FolderChanger): Promise<StoredFolder> {
    const making = async () => storedFolder(await this.folders.make(place, name, madeBy(by)));
    return by.kind === "user" ? forUser(making) : forTool(() => inToolsFolder(making));
  }

  rename({ folderId, name, landing }: FolderRename, by: FolderChanger): Promise<FolderMoved> {
    return movedOrStayed(() =>
      this.folders.rename(
        { folderId, name, landing: (from, lands) => landing({ from, to: lands }) },
        madeBy(by),
      ),
    );
  }

  async size(folderId: string): Promise<FolderSize> {
    try {
      return await this.folders.size(folderId);
    } catch (error) {
      if (error instanceof KeptFolderGone) return NOTHING_HELD;
      throw error;
    }
  }

  async entry(folderId: string, path: string): Promise<ToolFileEntry | undefined> {
    const entry = await forTool(() => this.folders.entry(folderId, path), { path });
    return entry && toolEntry(entry);
  }

  list(
    folderId: string,
    path: string,
    after: string | undefined,
  ): Promise<{ readonly entries: readonly ToolFileEntry[]; readonly next: string | null } | null> {
    return forTool(
      async () => {
        const page = await this.folders.list(folderId, path, after);
        return page && { entries: page.entries.map(toolEntry), next: page.next };
      },
      { path },
    );
  }

  read(
    folderId: string,
    path: string,
    { from, to }: { readonly from: number; readonly to: number | undefined },
  ): Promise<ToolFileRead | null> {
    return forTool(() => this.folders.read(folderId, path, { from, to, limit: FILE_CALL_BYTES }), {
      path,
    });
  }

  write(
    folderId: string,
    path: string,
    content: Uint8Array,
    changeTag: string | null,
    by: FolderChanger,
  ): Promise<{ readonly changeTag: string }> {
    return forTool(() => this.folders.write(folderId, path, content, changeTag, madeBy(by)), {
      path,
    });
  }

  makeFolder(folderId: string, path: string, by: FolderChanger): Promise<void> {
    return forTool(() => this.folders.makeFolder(folderId, path, madeBy(by)), { path });
  }

  move(
    folderId: string,
    path: string,
    toPath: string,
    changeTag: string | null,
    by: FolderChanger,
  ): Promise<{ readonly changeTag: string | null }> {
    return forTool(() => this.folders.move(folderId, path, toPath, changeTag, madeBy(by)), {
      path,
      toPath,
    });
  }

  delete(
    folderId: string,
    path: string,
    changeTag: string | null,
    by: FolderChanger,
  ): Promise<boolean> {
    return forTool(() => this.folders.delete(folderId, path, changeTag, madeBy(by)), { path });
  }

  moveWhole(
    { folderId, to, landing, signal }: FolderMove,
    by: FolderChanger,
  ): Promise<FolderMoved> {
    return movedOrStayed(() =>
      this.folders.moveWhole(
        {
          folderId,
          toFilesSpaceId: to.filesSpaceId,
          toFolderId: to.folderId,
          landing: (from, lands) => landing({ from, to: lands }),
          signal,
        },
        madeBy(by),
      ),
    );
  }

  settleMove(
    folderId: string,
    { from, to }: FolderLanding,
    by: FolderChanger,
  ): Promise<FolderMoved> {
    return movedOrStayed(() => this.folders.settleMove(folderId, from, to, madeBy(by)));
  }

  async removeLeftBehind(
    { filesSpaceId, path }: FilesSpacePlace,
    by: FolderChanger,
  ): Promise<string | null> {
    const left = await forUser(() =>
      this.folders.removeLeftBehind({ filesSpaceId, path }, madeBy(by)),
    );
    return left && left.error;
  }

  refuseUnlessAnswering(filesSpaceIds: readonly string[]): Promise<void> {
    return forUser(() => this.folders.refuseUnlessAnswering(filesSpaceIds));
  }

  async filesSpaces(): Promise<readonly FilesSpaceStanding[]> {
    const spaces = await this.spaces.list();
    return spaces.map(({ id, name, unreachable, lastAnsweredAt }) => ({
      id,
      name,
      unreachable,
      lastAnsweredAt,
      isBeingCopied: this.copies.isCopying(id),
    }));
  }
}

function madeBy(by: FolderChanger): MadeBy {
  return {
    author:
      by.kind === "user"
        ? { kind: "user", user: by.user }
        : { kind: "office", tool: { id: by.id, name: by.name } },
    askedBy: null,
  };
}

function storedFolder({ filesSpaceId, folderId, path }: KeptFolder): StoredFolder {
  return { filesSpaceId, folderId, path };
}

function toolEntry({ modifiedAt, ...entry }: KeptEntry): ToolFileEntry {
  return { ...entry, changedAt: modifiedAt };
}

/** The one thing `make` doesn't find is the tools' folder, which no tool's path names. */
async function inToolsFolder<Result>(making: () => Promise<Result>): Promise<Result> {
  try {
    return await making();
  } catch (error) {
    if (!(error instanceof FilesSpaceNotFound)) throw error;
    throw new ToolCallRefused("files-not-set", "The folder chosen for tools is gone.");
  }
}

/** A move the Files spaces refuse to start leaves the folder where it is, as one that failed does. */
async function movedOrStayed(move: () => Promise<KeptFolderMoved>): Promise<FolderMoved> {
  try {
    const moved = await move();
    return moved.state === "moved"
      ? {
          state: "moved",
          filesSpaceId: moved.folder.filesSpaceId,
          leftBehind: moved.leftBehind,
        }
      : moved;
  } catch (error) {
    const why = error instanceof KeptFolderGone ? FOLDER_GONE : reasonsOf(error)?.join(" ");
    if (why === undefined) throw error;
    return { state: "stayed", why, unreachable: false, leftBehind: null };
  }
}
