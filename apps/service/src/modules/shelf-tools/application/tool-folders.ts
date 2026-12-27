import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import { ShelfToolChanged, ShelfToolFoldersChanged } from "../domain/shelf-tool-events.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import type { ShelfTool, UserMention } from "../domain/shelf-tool.js";
import { FILES_ACCESS } from "../domain/tool-access.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import { isMoving, type FolderLanding, type ToolFolder } from "../domain/tool-folder.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolFileStore, type FolderChanger, type FolderMoved } from "../ports/tool-file-store.js";
import { ToolFolderRepository } from "../ports/tool-folder-repository.js";
import { ToolsFolderSetting } from "../ports/tools-folder-setting.js";

export const TOOL_FOLDERS_SETTLE = "make and rename the tools' folders";
/** How long the changes of what the folders hold are gathered before they are told as one. */
export const SIZES_TOLD_MS = 5_000;
/** How long The Office's own stop waits for a folder being made or renamed. */
const STOPPING_MS = 5_000;
/** The lock of the choice of the tools' folder; no tool's id is this. */
const TOOLS_FOLDER = "the tools' folder";
const NOT_SET = "No folder is chosen for tools yet.";

/**
 * The tools' own folders (spec §2.19.1, "Files"): made once Files is allowed and a tools' folder is
 * there, renamed with their tools, and never made again by themselves once gone. What can't be done
 * now waits for the next occasion.
 */
@Injectable()
export class ToolFolders implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ToolFolders.name);
  private readonly locks = new KeyedLocks();
  /** Runs work outside the locks and spans of whoever published the event it is for. */
  private readonly detached = AsyncLocalStorage.snapshot();
  private readonly underWay = new Set<Promise<void>>();
  private readonly full = new Set<string>();
  private sizesTold: Wait | undefined;
  private isStopping = false;

  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly folders: ToolFolderRepository,
    private readonly store: ToolFileStore,
    private readonly setting: ToolsFolderSetting,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.store.knowToolFolders(async () =>
      (await this.folders.all()).map(({ folder }) => folder.folderId),
    );
    this.events.subscribe(ShelfToolChanged, ({ toolId }) =>
      this.inBackground(() => this.settle(toolId)),
    );
    // Its first run is the one as The Office starts.
    this.schedule.daily(TOOL_FOLDERS_SETTLE, () => this.settleAll());
  }

  async onModuleDestroy(): Promise<void> {
    this.isStopping = true;
    this.sizesTold?.cancel();
    await Promise.race([
      Promise.all(this.underWay),
      new Promise((resolve) => {
        setTimeout(resolve, STOPPING_MS).unref();
      }),
    ]);
  }

  /** The folder of a tool allowed Files, made now if it never had one; `ToolCallRefused` without one. */
  async folderFor(tool: ShelfTool): Promise<ToolFolder> {
    const folder =
      (await this.folders.find(tool.id)) ??
      (await this.holding(
        tool.id,
        async () => (await this.folders.find(tool.id)) ?? (await this.make(tool, byTool(tool))),
      ));
    if (!folder) throw new ToolCallRefused("files-not-set", NOT_SET);
    return folder;
  }

  /** Makes a new, empty folder for a tool whose own is gone, on a user's word. */
  async makeAnew(toolId: string, user: UserMention): Promise<void> {
    await this.holding(toolId, async () => {
      const tool = await this.tools.find(toolId);
      if (!tool || tool.removed) throw new ShelfToolNotFound(toolId);
      const folder = await this.folders.find(toolId);
      if (!folder || !(await this.store.isGone(folder.folderId))) {
        throw new ShelfToolRefused(["This tool's folder isn't gone."]);
      }
      if (!(await this.makeForUser(tool, user))) throw new ShelfToolRefused([NOT_SET]);
      await this.folders.clearMoveIfDone();
    });
  }

  /** Runs `work` alone on the tool's folder: nothing makes, renames or moves it meanwhile. */
  holding<Result>(toolId: string, work: () => Promise<Result>): Promise<Result> {
    return this.locks.run(toolId, work);
  }

  /** Runs `work` while no tool's folder is made in the tools' folder of before or after it. */
  choosing<Result>(work: () => Promise<Result>): Promise<Result> {
    return this.locks.run(TOOLS_FOLDER, work);
  }

  /** Keeps what a move or a rename left somewhere, to be removed later. */
  async keepLeftBehind(tool: Pick<ShelfTool, "name">, { leftBehind }: FolderMoved): Promise<void> {
    if (!leftBehind) return;
    const { filesSpaceId, path, error } = leftBehind;
    const at = this.schedule.now();
    await this.folders.keepLeftover({
      id: randomUUID(),
      toolName: tool.name,
      filesSpaceId,
      path,
      error,
      at,
    });
  }

  /** Makes and renames in the background what waited for a move a restart cut to be settled. */
  moveSettled(): void {
    this.inBackground(() => this.settleAll());
  }

  toolsFolderSet(): Promise<void> {
    this.inBackground(() => this.settleAll());
    return this.tell();
  }

  reachableAgain(): Promise<void> {
    this.inBackground(() => this.settleAll());
    return this.tell();
  }

  becameUnreachable(): Promise<void> {
    return this.tell();
  }

  /** Forgets the folders of that Files space alone; each tool's new one is made empty. */
  async filesSpaceRemoved(filesSpaceId: string): Promise<void> {
    this.full.delete(filesSpaceId);
    await this.folders.forgetFilesSpace(filesSpaceId);
    await this.folders.clearMoveIfDone();
    this.inBackground(() => this.settleAll());
    await this.tell();
  }

  /** Something left the Files space for another: a tool's folder, or one above it, may have. */
  async movedOutOf(filesSpaceId: string): Promise<void> {
    const there = (await this.folders.all()).filter(
      ({ folder }) => folder.filesSpaceId === filesSpaceId,
    );
    for (const { folder } of there) {
      const now = await this.store.locate(folder.folderId);
      if (!now || now.filesSpaceId === filesSpaceId) continue;
      await this.folders.change(folder, { filesSpaceId: now.filesSpaceId });
      await this.tell();
    }
  }

  async becameFull(filesSpaceId: string): Promise<void> {
    if (this.full.has(filesSpaceId)) return;
    this.full.add(filesSpaceId);
    await this.tell();
  }

  async tookAWrite(filesSpaceId: string): Promise<void> {
    if (this.full.delete(filesSpaceId)) await this.tell();
  }

  /** Whether its storage refused the last write as full, as far as is known since the start. */
  isFull(filesSpaceId: string): boolean {
    return this.full.has(filesSpaceId);
  }

  /** What a folder holds changed: told with the changes of the next seconds, as a tool may write a lot. */
  sizeChanged(): void {
    if (this.isStopping) return;
    this.sizesTold ??= this.schedule.once(
      "tell what the tools' folders hold",
      new Date(this.schedule.now().getTime() + SIZES_TOLD_MS),
      () => {
        this.sizesTold = undefined;
        return this.tell();
      },
    );
  }

  tell(): Promise<void> {
    return this.events.publish(new ShelfToolFoldersChanged());
  }

  /** Makes or renames the folder of each tool that needs it. */
  private async settleAll(): Promise<void> {
    for (const { id } of await this.tools.onShelf()) {
      if (this.isStopping) return;
      try {
        await this.settle(id);
        await this.lookFor(id);
      } catch (error) {
        this.waitsForNextOccasion(error);
      }
    }
  }

  private settle(toolId: string): Promise<void> {
    return this.holding(toolId, async () => {
      const tool = await this.tools.find(toolId);
      if (!tool || tool.removed) return;
      if (await this.folders.find(toolId)) await this.renameWithTool(tool);
      else if (tool.access[FILES_ACCESS]) await this.make(tool, byTool(tool));
    });
  }

  /** Whether it is gone isn't kept, so it is looked for at each start, for its Data tab to say. */
  private async lookFor(toolId: string): Promise<void> {
    const folder = await this.folders.find(toolId);
    if (folder && (await this.store.isGone(folder.folderId))) await this.tell();
  }

  /**
   * Run while no tools' folder is chosen and no move of them starts, as either would lose the landing
   * kept meanwhile. A folder whose move a restart cut waits until that is settled.
   */
  private renameWithTool(tool: ShelfTool): Promise<void> {
    return this.choosing(async () => {
      const held = await this.folders.find(tool.id);
      if (!held || isMoving(held)) return;
      const folder = held.move?.landing
        ? await this.settleRename(held, held.move.landing, tool)
        : held;
      if (!folder || folder.namedAfter === tool.name) return;
      const { state, why } = folder.move ?? { state: "moved", why: null };
      const renamed = await this.store.rename(
        {
          folderId: folder.folderId,
          name: tool.name,
          landing: (landing) => this.folders.change(folder, { move: { state, why, landing } }),
        },
        byTool(tool),
      );
      if (renamed.state === "stayed") {
        this.logger.debug(`A tool's folder keeps its name for now: ${renamed.why}`);
        // Its landing stays kept, as what lies there can't be told until its storage answers.
        if (renamed.unreachable) return;
      }
      await this.keepLeftBehind(tool, renamed);
      const move = folder.move && { ...folder.move, landing: null };
      const namedAfter = renamed.state === "moved" ? tool.name : folder.namedAfter;
      await this.folders.change(folder, { namedAfter, move });
      await this.tell();
    });
  }

  /** Ends a rename a restart cut; undefined while its storage doesn't answer, so it waits for that. */
  private async settleRename(
    folder: ToolFolder,
    landing: FolderLanding,
    tool: ShelfTool,
  ): Promise<ToolFolder | undefined> {
    const ended = await this.store.settleMove(folder.folderId, landing, byTool(tool));
    if (ended.state === "stayed" && ended.unreachable) return undefined;
    await this.keepLeftBehind(tool, ended);
    await this.folders.change(folder, { move: folder.move && { ...folder.move, landing: null } });
    await this.folders.clearMoveIfDone();
    return this.folders.find(tool.id);
  }

  /** Undefined while no tools' folder is chosen. */
  private make(tool: ShelfTool, by: FolderChanger): Promise<ToolFolder | undefined> {
    return this.choosing(async () => {
      const place = await this.setting.current();
      if (!place) return undefined;
      if (place.path === null) {
        throw new ToolCallRefused("files-not-set", "The folder chosen for tools is gone.");
      }
      const { filesSpaceId, folderId } = await this.store.make(place, tool.name, by);
      const folder = {
        toolId: tool.id,
        filesSpaceId,
        folderId,
        namedAfter: tool.name,
        move: null,
      };
      await this.folders.save(folder);
      await this.tell();
      return folder;
    });
  }

  private async makeForUser(tool: ShelfTool, user: UserMention): Promise<ToolFolder | undefined> {
    try {
      return await this.make(tool, { kind: "user", user });
    } catch (error) {
      throw error instanceof ToolCallRefused ? new ShelfToolRefused([error.message]) : error;
    }
  }

  /** Nobody waits for it, so whoever allowed a tool Files isn't held up by a slow storage. */
  private inBackground(work: () => Promise<void>): void {
    if (this.isStopping) return;
    const done = this.detached(work)
      .catch((error: unknown) => this.waitsForNextOccasion(error))
      .finally(() => this.underWay.delete(done));
    this.underWay.add(done);
  }

  private waitsForNextOccasion(error: unknown): void {
    if (this.isStopping) return;
    // What a storage refuses is shown where its folder is; anything else is a fault.
    if (error instanceof ToolCallRefused || error instanceof ShelfToolRefused) {
      this.logger.debug(`A tool's folder waits: ${error.message}`);
    } else {
      this.logger.error("A tool's folder wasn't made or renamed", error);
    }
  }
}

function byTool({ id, name }: ShelfTool): FolderChanger {
  return { kind: "tool", id, name };
}
