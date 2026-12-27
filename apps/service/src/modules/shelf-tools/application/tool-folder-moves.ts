import { AsyncLocalStorage } from "node:async_hooks";
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import type { UserMention } from "../domain/shelf-tool.js";
import { isMoving, isUnderWay, type FilesSpacePlace } from "../domain/tool-folder.js";
import {
  ToolFileStore,
  type FolderChanger,
  type FolderMoved,
  type FolderPlace,
  type StoredFolder,
} from "../ports/tool-file-store.js";
import { ToolFolderRepository, type FolderOfTool } from "../ports/tool-folder-repository.js";
import { ToolsFolderSetting } from "../ports/tools-folder-setting.js";
import { FolderWriteGate } from "./folder-write-gate.js";
import { ToolFolders } from "./tool-folders.js";

const CANCELLED = "Cancelled.";
const RESTARTED = "The Office restarted.";
const GONE = "Its folder is gone.";
const BROKE_OFF = "The Office couldn't move it.";
/** How long The Office's own stop waits for the copy under way to end. */
const STOPPING_MS = 5_000;
const CHOICE = "choice";

/** Where the folders go: the tools' folder, with its path as it was when the move started. */
type Destination = FolderPlace & { readonly path: string | null };

interface RunningMove {
  readonly stop: AbortController;
  readonly over: Promise<void>;
}

/**
 * Choosing another tools' folder (spec §2.19.1): every tool's folder is moved there, one after
 * another, in the background. One that can't be moved is left where it was, whole, with why.
 */
@Injectable()
export class ToolFolderMoves implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ToolFolderMoves.name);
  private readonly locks = new KeyedLocks();
  private readonly detached = AsyncLocalStorage.snapshot();
  private running: RunningMove | undefined;
  private interruptedEnded: Promise<void> | undefined;

  constructor(
    private readonly toolFolders: ToolFolders,
    private readonly folders: ToolFolderRepository,
    private readonly store: ToolFileStore,
    private readonly setting: ToolsFolderSetting,
    private readonly gate: FolderWriteGate,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.once("end the tool folders' move a restart cut", this.schedule.now(), () =>
      this.endInterrupted(),
    );
  }

  async onModuleDestroy(): Promise<void> {
    this.running?.stop.abort(RESTARTED);
    await Promise.race([
      this.running?.over,
      new Promise((resolve) => {
        setTimeout(resolve, STOPPING_MS).unref();
      }),
    ]);
  }

  /** Sets the tools' folder and starts moving every tool's folder into it; the same one does nothing. */
  choose(choice: FolderPlace, user: UserMention): Promise<void> {
    return this.locks.run(CHOICE, async () => {
      const now = await this.setting.current();
      if (now?.filesSpaceId === choice.filesSpaceId && now.folderId === choice.folderId) return;
      await this.refuseWhileMoving();
      const all = await this.folders.all();
      await this.refuseToolsOwnFolder(choice, all);
      await this.refuseUnlessPossible(choice, all);
      await this.toolFolders.choosing(() => this.setAndStartMove(choice, user));
      await this.start();
    });
  }

  /**
   * The move is kept first: were The Office stopped between the two, its folders are left for Move
   * the rest, rather than forgotten beside a tools' folder that is set.
   */
  private async setAndStartMove(choice: FolderPlace, user: UserMention): Promise<void> {
    const all = await this.folders.all();
    await this.folders.startMove(all.map(({ tool }) => tool.id));
    try {
      await this.setting.set(choice, user);
    } catch (error) {
      for (const { folder } of all) await this.folders.change(folder, { move: folder.move });
      throw error;
    }
  }

  /** Moves the folders the last move left into the tools' folder, from wherever each is. */
  moveTheRest(): Promise<void> {
    return this.locks.run(CHOICE, async () => {
      await this.refuseWhileMoving();
      const left = (await this.folders.all()).filter(({ folder }) => folder.move?.state === "left");
      if (left.length === 0) return;
      const place = await this.setting.current();
      if (!place) throw new ShelfToolRefused(["No folder is chosen for tools yet."]);
      await this.refuseUnlessPossible(place, left);
      await this.toolFolders.choosing(() =>
        this.folders.startMove(left.map(({ tool }) => tool.id)),
      );
      await this.start();
    });
  }

  /** Ends the move after the file being copied; the folders not moved yet stay where they are. */
  cancel(): void {
    this.running?.stop.abort(CANCELLED);
  }

  /**
   * Tries again to remove what a move left; one no longer listed is gone already. Once a tool's own
   * folder lies there, moved in after what was left was removed by hand, nothing is left to remove.
   */
  removeLeftover(id: string, user: UserMention): Promise<void> {
    return this.locks.run(CHOICE, async () => {
      const leftover = (await this.folders.leftovers()).find((each) => each.id === id);
      if (!leftover) return;
      await this.refuseWhileMoving();
      const error = (await this.holdsToolFolder(leftover))
        ? null
        : await this.store.removeLeftBehind(leftover, { kind: "user", user });
      if (error === null) await this.folders.deleteLeftover(id);
      else await this.folders.keepLeftover({ ...leftover, error });
      await this.toolFolders.tell();
    });
  }

  private async holdsToolFolder(place: FilesSpacePlace): Promise<boolean> {
    const all = await this.folders.all();
    const own = await Promise.all(all.map(({ folder }) => this.store.locate(folder.folderId)));
    return own.some((at) => at !== undefined && isAtOrBelow(at, place));
  }

  /** A tool reaches all of its own folder, so the others' are never put into it. */
  private async refuseToolsOwnFolder(to: FolderPlace, all: readonly FolderOfTool[]): Promise<void> {
    const chosen = await this.store.locate(to.folderId);
    if (!chosen) return;
    for (const { tool, folder } of all) {
      const own = await this.store.locate(folder.folderId);
      if (!own || !isAtOrBelow(chosen, own)) continue;
      throw new ShelfToolRefused([
        `${chosen.path} is in the folder of ${tool.name}. Choose one outside the tools' own.`,
      ]);
    }
  }

  private async refuseWhileMoving(): Promise<void> {
    await this.endInterrupted();
    if (this.running) {
      throw new ShelfToolRefused([
        "The tools' folders are being moved. Wait until that ends, or cancel it first.",
      ]);
    }
  }

  /** Every storage involved must answer before anything changes; a gone folder involves none. */
  private async refuseUnlessPossible(
    to: FolderPlace,
    toMove: readonly FolderOfTool[],
  ): Promise<void> {
    const from = await Promise.all(toMove.map(({ folder }) => this.store.locate(folder.folderId)));
    await this.store.refuseUnlessAnswering([
      ...new Set([to.filesSpaceId, ...from.flatMap((at) => at?.filesSpaceId ?? [])]),
    ]);
    await this.setting.check(to);
  }

  private async start(): Promise<void> {
    const to = await this.setting.current();
    if (!to || !isUnderWay((await this.folders.all()).map(({ folder }) => folder))) {
      return this.toolFolders.tell();
    }
    const stop = new AbortController();
    const over = this.detached(() => this.moveAll(to, stop.signal));
    this.running = { stop, over };
    await this.toolFolders.tell();
  }

  private async moveAll(to: Destination, signal: AbortSignal): Promise<void> {
    let whyRestStays = BROKE_OFF;
    try {
      whyRestStays = await this.moveEach(to, signal);
    } catch (error) {
      this.logger.error("The move of the tools' folders broke off", error);
    }
    try {
      await this.leaveTheRest(whyRestStays);
    } catch (error) {
      this.logger.error("The end of the tools' folders' move wasn't kept", error);
    }
    // Before it is told, so what the user does on it isn't refused as during the move.
    this.running = undefined;
    await this.toolFolders.tell();
  }

  private leaveTheRest(why: string): Promise<void> {
    return this.toolFolders.choosing(async () => {
      await this.folders.leaveWaiting(why);
      await this.folders.clearMoveIfDone();
    });
  }

  /** Moves one after another until none waits or something ends it; why any still waiting stay. */
  private async moveEach(to: Destination, signal: AbortSignal): Promise<string> {
    for (;;) {
      if (signal.aborted) return String(signal.reason);
      const next = (await this.folders.all()).find(
        ({ folder }) => folder.move?.state === "waiting",
      );
      if (!next) return BROKE_OFF;
      const ended = await this.moveOne(next, to, signal);
      if (ended?.state === "stayed" && ended.unreachable) return ended.why;
    }
  }

  private moveOne(
    { tool, folder }: FolderOfTool,
    to: Destination,
    signal: AbortSignal,
  ): Promise<FolderMoved | undefined> {
    return this.alone(tool.id, async () => {
      const from = await this.store.locate(folder.folderId);
      if (!from || (await this.store.isKnownGone(folder.folderId))) {
        await this.folders.change(folder, { move: { state: "left", why: GONE, landing: null } });
        await this.toolFolders.tell();
        return undefined;
      }
      if (isIn(from, to)) {
        await this.folders.change(folder, { move: { state: "moved", why: null, landing: null } });
        await this.toolFolders.tell();
        return undefined;
      }
      await this.folders.change(folder, { move: { state: "moving", why: null, landing: null } });
      await this.toolFolders.tell();
      const ended = await this.movedOrBrokenOff(() =>
        this.store.moveWhole(
          {
            folderId: folder.folderId,
            to,
            landing: (landing) =>
              this.folders.change(folder, { move: { state: "moving", why: null, landing } }),
            signal,
          },
          byTool(tool),
        ),
      );
      await this.keepEnd({ tool, folder }, ended, signal.aborted ? String(signal.reason) : null);
      return ended;
    });
  }

  private async keepEnd(
    { tool, folder }: FolderOfTool,
    ended: FolderMoved,
    endedBecause: string | null,
  ): Promise<void> {
    await this.toolFolders.keepLeftBehind(tool, ended);
    await this.folders.change(
      folder,
      ended.state === "moved"
        ? {
            filesSpaceId: ended.filesSpaceId,
            move: { state: "moved", why: null, landing: null },
          }
        : { move: { state: "left", why: endedBecause ?? ended.why, landing: null } },
    );
    await this.toolFolders.tell();
  }

  private async movedOrBrokenOff(move: () => Promise<FolderMoved>): Promise<FolderMoved> {
    try {
      return await move();
    } catch (error) {
      this.logger.error("A tool's folder wasn't moved", error);
      return { state: "stayed", why: BROKE_OFF, unreachable: false, leftBehind: null };
    }
  }

  /** Ends a move an earlier start of The Office was in, once, before any new one starts. */
  private endInterrupted(): Promise<void> {
    this.interruptedEnded ??= this.settleInterrupted().catch((error: unknown) => {
      this.interruptedEnded = undefined;
      throw error;
    });
    return this.interruptedEnded;
  }

  private async settleInterrupted(): Promise<void> {
    const all = await this.folders.all();
    if (!isUnderWay(all.map(({ folder }) => folder))) return;
    for (const cut of all.filter(({ folder }) => isMoving(folder))) {
      await this.alone(cut.tool.id, () => this.settleOne(cut));
    }
    await this.leaveTheRest(RESTARTED);
    this.toolFolders.moveSettled();
    await this.toolFolders.tell();
  }

  private async settleOne({ tool, folder }: FolderOfTool): Promise<void> {
    const landing = folder.move?.landing;
    const ended: FolderMoved = landing
      ? await this.movedOrBrokenOff(() =>
          this.store.settleMove(folder.folderId, landing, byTool(tool)),
        )
      : { state: "stayed", why: RESTARTED, unreachable: false, leftBehind: null };
    await this.keepEnd({ tool, folder }, ended, RESTARTED);
  }

  /** Runs `work` on the tool's folder while the tool only reads it. */
  private alone<Result>(toolId: string, work: () => Promise<Result>): Promise<Result> {
    return this.toolFolders.holding(toolId, () => this.gate.withoutWrites(toolId, work));
  }
}

/** Whether the folder is right in the tools' folder already, so nothing of it is moved. */
function isIn(folder: StoredFolder, to: Destination): boolean {
  const above = folder.path.slice(0, Math.max(folder.path.lastIndexOf("/"), 0));
  return folder.filesSpaceId === to.filesSpaceId && above === to.path;
}

function isAtOrBelow(place: FilesSpacePlace, folder: FilesSpacePlace): boolean {
  return (
    place.filesSpaceId === folder.filesSpaceId &&
    (place.path === folder.path || place.path.startsWith(`${folder.path}/`))
  );
}

function byTool({ id, name }: FolderOfTool["tool"]): FolderChanger {
  return { kind: "tool", id, name };
}
