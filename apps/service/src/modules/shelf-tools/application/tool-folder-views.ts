import { Injectable } from "@nestjs/common";
import type { ShelfTool } from "../domain/shelf-tool.js";
import { FILES_ACCESS } from "../domain/tool-access.js";
import {
  isMoveOpen,
  isUnderWay,
  type FolderLeftover,
  type FolderMoveState,
  type ToolFolder,
} from "../domain/tool-folder.js";
import {
  ToolFileStore,
  type FilesSpaceStanding,
  type FolderPlace,
  type FolderSize,
} from "../ports/tool-file-store.js";
import { ToolFolderRepository, type FolderOfTool } from "../ports/tool-folder-repository.js";
import { ToolsFolderSetting } from "../ports/tools-folder-setting.js";
import { ShelfTools } from "./shelf-tools.js";
import { ToolFolders } from "./tool-folders.js";

/** What keeps a tool from its files, or from changing them. */
export type FilesTrouble =
  | { readonly kind: "not-set" }
  | { readonly kind: "gone" }
  | { readonly kind: "being-moved" }
  | { readonly kind: "unreachable" | "being-copied" | "full"; readonly space: FilesSpaceStanding };

/** A tool's folder with how much it holds; the path is null once it is gone. */
export interface ShownFolder extends FolderPlace, FolderSize {
  readonly filesSpaceName: string;
  readonly path: string | null;
  readonly asOf: Date | null;
}

export interface FolderInList {
  readonly tool: ShelfTool;
  readonly folder: ShownFolder;
  readonly trouble: FilesTrouble | null;
  readonly move: { readonly state: FolderMoveState; readonly why: string | null } | null;
}

export interface ToolsFolderOverview {
  readonly place:
    | (FolderPlace & {
        readonly path: string | null;
        readonly space: FilesSpaceStanding | undefined;
      })
    | null;
  readonly tools: readonly FolderInList[];
  readonly move: {
    readonly state: "moving" | "ended";
    readonly moved: number;
    readonly total: number;
  } | null;
  readonly leftovers: readonly (FolderLeftover & { readonly filesSpaceName: string })[];
}

type Spaces = ReadonlyMap<string, FilesSpaceStanding>;

/** The tools' folders as Settings and the Data tab show them (spec §2.19.1, "Files"). */
@Injectable()
export class ToolFolderViews {
  constructor(
    private readonly shelf: ShelfTools,
    private readonly toolFolders: ToolFolders,
    private readonly folders: ToolFolderRepository,
    private readonly store: ToolFileStore,
    private readonly setting: ToolsFolderSetting,
  ) {}

  async overview(): Promise<ToolsFolderOverview> {
    const [place, all, leftovers, spaces] = await Promise.all([
      this.setting.current(),
      this.folders.all(),
      this.folders.leftovers(),
      this.spaces(),
    ]);
    const moves = all.map(({ folder }) => folder);
    const isOpen = isMoveOpen(moves);
    const inMove = moves.flatMap(({ move }) => move ?? []);
    return {
      place: place ? { ...place, space: spaces.get(place.filesSpaceId) } : null,
      tools: await Promise.all(all.map((each) => this.inList(each, spaces, isOpen))),
      move: isOpen
        ? {
            state: isUnderWay(moves) ? "moving" : "ended",
            moved: inMove.filter(({ state }) => state === "moved").length,
            total: inMove.length,
          }
        : null,
      leftovers: leftovers.map((left) => ({
        ...left,
        filesSpaceName: spaces.get(left.filesSpaceId)?.name ?? "",
      })),
    };
  }

  /** The Files card of a tool on the shelf. */
  async ofTool(
    toolId: string,
  ): Promise<{ readonly folder: ShownFolder | null; readonly trouble: FilesTrouble | null }> {
    const tool = await this.shelf.get(toolId);
    const [folder, spaces] = await Promise.all([this.folders.find(toolId), this.spaces()]);
    if (folder) return this.shown(folder, spaces);
    return {
      folder: null,
      trouble: tool.access[FILES_ACCESS] ? await this.troubleWithoutFolder(spaces) : null,
    };
  }

  /** The tools' folder and each tool's own, where they are now, for a list of a Files space. */
  async marks(): Promise<{
    readonly toolsFolder: FolderPlace | null;
    readonly tools: readonly (FolderPlace & { readonly toolId: string; readonly name: string })[];
  }> {
    const [place, all] = await Promise.all([this.setting.current(), this.folders.all()]);
    return {
      toolsFolder: place ? { filesSpaceId: place.filesSpaceId, folderId: place.folderId } : null,
      tools: all.map(({ tool, folder: { filesSpaceId, folderId } }) => ({
        toolId: tool.id,
        name: tool.name,
        filesSpaceId,
        folderId,
      })),
    };
  }

  private async inList(
    { tool, folder }: FolderOfTool,
    spaces: Spaces,
    isMoveShown: boolean,
  ): Promise<FolderInList> {
    const { move } = folder;
    return {
      tool,
      ...(await this.shown(folder, spaces)),
      move: isMoveShown && move ? { state: move.state, why: move.why } : null,
    };
  }

  private async shown(
    { filesSpaceId: keptIn, folderId, move }: ToolFolder,
    spaces: Spaces,
  ): Promise<{ readonly folder: ShownFolder; readonly trouble: FilesTrouble | null }> {
    const at = (await this.store.isKnownGone(folderId))
      ? undefined
      : await this.store.locate(folderId);
    const filesSpaceId = at?.filesSpaceId ?? keptIn;
    const space = spaces.get(filesSpaceId);
    const size = at ? await this.store.size(folderId) : { files: 0, bytes: 0, binBytes: 0 };
    return {
      folder: {
        ...size,
        filesSpaceId,
        filesSpaceName: space?.name ?? "",
        folderId,
        path: at?.path ?? null,
        asOf: space?.lastAnsweredAt ?? null,
      },
      trouble: at ? this.troubleIn(space, move?.state === "moving") : { kind: "gone" },
    };
  }

  private async troubleWithoutFolder(spaces: Spaces): Promise<FilesTrouble | null> {
    const place = await this.setting.current();
    if (!place || place.path === null) return { kind: "not-set" };
    return this.troubleIn(spaces.get(place.filesSpaceId), false);
  }

  private troubleIn(space: FilesSpaceStanding | undefined, isMoving: boolean): FilesTrouble | null {
    if (space?.unreachable) return { kind: "unreachable", space };
    if (isMoving) return { kind: "being-moved" };
    if (space?.isBeingCopied) return { kind: "being-copied", space };
    return space && this.toolFolders.isFull(space.id) ? { kind: "full", space } : null;
  }

  private async spaces(): Promise<Spaces> {
    return new Map((await this.store.filesSpaces()).map((space) => [space.id, space]));
  }
}
