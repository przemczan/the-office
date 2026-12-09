import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  COPY_IN_FILES_SPACE_ACTION,
  DELETE_IN_FILES_SPACE_ACTION,
  FILES_SPACE_OFFICE_ACTIONS,
  MAKE_FILES_SPACE_FOLDER_ACTION,
  MOVE_IN_FILES_SPACE_ACTION,
  RENAME_FILES_SPACE_ACTION,
  RESCAN_FILES_SPACE_ACTION,
  RESTORE_FROM_BIN_ACTION,
  SET_FILES_SPACE_SETTINGS_ACTION,
  WRITE_FILES_SPACE_FILE_ACTION,
  type FilesSpace as FilesSpaceResponse,
  type FilesSpaceBinItem,
  type FilesSpaceId,
  type FilesSpaceSettings,
  type FilesSpaceWritten,
  type OfficeAction,
} from "@the-office/contracts";
import type { z } from "zod";
import type { SignedInUser } from "../../../../platform/http/signed-in-requests.js";
import {
  officeActionDraft,
  officeActionTool,
  OfficeToolRegistry,
  type OfficeToolResult,
  type OfficeToolUser,
} from "../../../engine/index.js";
import { FilesSpaceBin } from "../../application/files-space-bin.js";
import { FilesSpaceFiles } from "../../application/files-space-files.js";
import { FilesSpaceIndex } from "../../application/files-space-index.js";
import { FilesSpaceOfficeSettings } from "../../application/files-space-office-settings.js";
import { FilesSpaceTransfers } from "../../application/files-space-transfers.js";
import { FilesSpaces } from "../../application/files-spaces.js";
import type { BinItem } from "../../domain/bin-item.js";
import type { FilesSpace } from "../../domain/files-space.js";
import type { MadeBy } from "../../domain/files-space-events.js";
import type { AskedBy } from "../../domain/files-space-records.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../../domain/files-space-refused.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import type { IndexedEntry } from "../../ports/files-space-index-repository.js";
import { SessionPeople } from "../../ports/session-people.js";
import { toBinItemResponse } from "../http/files-space-bin-responses.js";
import { toEntryResponse, toFilesSpaceResponse } from "../http/files-space-responses.js";

/**
 * One of the Files space's Office actions as Files carries it out: `handle` for the user's request,
 * an Agent's call and a Proposal applied alike, in the name `madeBy` reads, its result answered to
 * the web by `response` and worded to the Agent by `words`.
 */
interface FilesSpaceActionHandler<Action extends OfficeAction, Result> {
  readonly action: Action;
  handle(input: z.output<Action["input"]>, madeBy: () => Promise<MadeBy>): Promise<Result>;
  response(result: Result): z.input<Action["answer"]>;
  words(result: Result): string;
}

type AnyFilesSpaceActionHandler = FilesSpaceActionHandler<OfficeAction, unknown>;

function handler<Action extends OfficeAction, Result>(
  each: FilesSpaceActionHandler<Action, Result>,
): AnyFilesSpaceActionHandler {
  return each as unknown as AnyFilesSpaceActionHandler;
}

/** A user's own change, or a Proposal a user applied. */
function byTheUser({ userId, name }: SignedInUser): MadeBy {
  return { author: { kind: "user", user: { userId, name } }, askedBy: null };
}

/**
 * The Files space's Office actions (the Office action convention): the one handler of each action
 * declared in FILES_SPACE_OFFICE_ACTIONS, which its route (`FilesSpaceOfficeActionsController`)
 * and its Office tool, registered here, both call. An Agent's call records the person with the
 * user who asked them, the user who allowed a held call, and the work it was made for. Throws at
 * start for a declared action with no handler.
 */
@Injectable()
export class FilesSpaceOfficeActions implements OnModuleInit {
  private readonly handlers: ReadonlyMap<string, AnyFilesSpaceActionHandler>;

  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly settings: FilesSpaceOfficeSettings,
    private readonly index: FilesSpaceIndex,
    private readonly sessionPeople: SessionPeople,
    private readonly filesSpaces: FilesSpaces,
    private readonly files: FilesSpaceFiles,
    private readonly transfers: FilesSpaceTransfers,
    private readonly bin: FilesSpaceBin,
  ) {
    this.handlers = new Map(
      [
        this.setFilesSpaceSettings(),
        this.rescanFilesSpace(),
        this.makeFilesSpaceFolder(),
        this.writeFilesSpaceFile(),
        this.moveInFilesSpace(),
        this.copyInFilesSpace(),
        this.deleteInFilesSpace(),
        this.restoreFromBin(),
        this.renameFilesSpace(),
      ].map((each) => [each.action.name, each]),
    );
    const unhandled = FILES_SPACE_OFFICE_ACTIONS.filter(({ name }) => !this.handlers.has(name));
    if (unhandled.length > 0) {
      throw new Error(`No handler carries out ${unhandled.map(({ name }) => name).join(", ")}.`);
    }
  }

  onModuleInit(): void {
    for (const each of this.handlers.values()) {
      const draft =
        each.action === SET_FILES_SPACE_SETTINGS_ACTION
          ? {
              draft: async (input: never) => {
                const { uploadSizeLimit, binPeriodDays } = await this.settings.read();
                const now = { uploadSizeLimit, binPeriodDays };
                return officeActionDraft(each.action, input, {
                  title: "Files space settings",
                  decidedBy: { ...now },
                  values: { ...now },
                });
              },
              applyFor: (input: never, { user }: { readonly user: OfficeToolUser }) =>
                answered(async () =>
                  each.words(await each.handle(input, () => Promise.resolve(byTheUser(user)))),
                ),
            }
          : undefined;
      this.registry.register(
        officeActionTool(
          each.action,
          (input: never, { sessionId, allowedBy }) =>
            answered(async () =>
              each.words(
                await each.handle(input, () => this.personInSession(sessionId, allowedBy)),
              ),
            ),
          draft,
        ),
      );
    }
  }

  /** The route's answer to the action, carried out for the signed-in user. */
  async answer(action: OfficeAction, input: unknown, signedIn: SignedInUser): Promise<unknown> {
    const each = this.handlers.get(action.name);
    if (!each) throw new Error(`Files carries out no Office action ${action.name}.`);
    return each.response(
      await each.handle(input as never, () => Promise.resolve(byTheUser(signedIn))),
    );
  }

  private setFilesSpaceSettings(): AnyFilesSpaceActionHandler {
    return handler({
      action: SET_FILES_SPACE_SETTINGS_ACTION,
      handle: async (given: FilesSpaceSettings, madeBy) => this.settings.set(given, await madeBy()),
      response: ({ uploadSizeLimit, binPeriodDays }): FilesSpaceSettings => ({
        uploadSizeLimit,
        binPeriodDays,
      }),
      words: ({ uploadSizeLimit, binPeriodDays }) =>
        `The Upload size limit is ${uploadSizeLimit} bytes and the Bin period ${binPeriodDays} days from now on.`,
    });
  }

  private rescanFilesSpace(): AnyFilesSpaceActionHandler {
    return handler({
      action: RESCAN_FILES_SPACE_ACTION,
      handle: async ({ id }: FilesSpaceId, madeBy) => this.index.rescan(id, await madeBy()),
      response: (filesSpace: FilesSpace): FilesSpaceResponse => toFilesSpaceResponse(filesSpace),
      words: ({ name }: FilesSpace) =>
        `${name} was read again whole from its storage; its index shows files written outside The Office.`,
    });
  }

  private makeFilesSpaceFolder(): AnyFilesSpaceActionHandler {
    return handler({
      action: MAKE_FILES_SPACE_FOLDER_ACTION,
      handle: async ({ id, folderId, name, onClash }, madeBy) =>
        this.files.makeFolder({ filesSpaceId: id, folderId, name, onClash }, await madeBy()),
      response: written,
      words: (entry) =>
        entry === null
          ? "Skipped: the folder already holds that name."
          : `Made the folder ${entry.path} (id ${entry.id}).`,
    });
  }

  private writeFilesSpaceFile(): AnyFilesSpaceActionHandler {
    return handler({
      action: WRITE_FILES_SPACE_FILE_ACTION,
      handle: async ({ id, folderId, name, content, changeTag, onClash }, madeBy) =>
        this.files.writeFile(
          { filesSpaceId: id, folderId, name, content, onClash, ...(changeTag && { changeTag }) },
          await madeBy(),
        ),
      response: written,
      words: (entry) =>
        entry === null
          ? "Skipped: the folder already holds that name."
          : `Wrote ${entry.path} (id ${entry.id}, change tag ${entry.changeTag ?? "none"}).`,
    });
  }

  private moveInFilesSpace(): AnyFilesSpaceActionHandler {
    return handler({
      action: MOVE_IN_FILES_SPACE_ACTION,
      handle: async ({ id, changeTag, ...given }, madeBy) =>
        this.transfers.move(
          { filesSpaceId: id, ...given, ...(changeTag && { changeTag }) },
          await madeBy(),
        ),
      response: written,
      words: (entry) =>
        entry === null
          ? "Skipped: the folder it goes to already holds that name."
          : `Moved to ${entry.path}; it keeps its id ${entry.id}.`,
    });
  }

  private copyInFilesSpace(): AnyFilesSpaceActionHandler {
    return handler({
      action: COPY_IN_FILES_SPACE_ACTION,
      handle: async ({ id, ...given }, madeBy) =>
        this.transfers.copy({ filesSpaceId: id, ...given }, await madeBy()),
      response: written,
      words: (entry) =>
        entry === null
          ? "Skipped: the folder it goes to already holds that name."
          : `Copied to ${entry.path} (id ${entry.id}).`,
    });
  }

  private deleteInFilesSpace(): AnyFilesSpaceActionHandler {
    return handler({
      action: DELETE_IN_FILES_SPACE_ACTION,
      handle: async ({ id, entryId, changeTag }, madeBy) =>
        this.bin.delete(
          { filesSpaceId: id, entryId, ...(changeTag && { changeTag }) },
          await madeBy(),
        ),
      response: (item: BinItem): FilesSpaceBinItem => toBinItemResponse(item),
      words: ({ id, wasAt, deleteForGoodAt }: BinItem) =>
        `Deleted ${wasAt} into the bin (bin item ${id}); it is deleted for good on ${deleteForGoodAt.toISOString()} unless restored.`,
    });
  }

  private restoreFromBin(): AnyFilesSpaceActionHandler {
    return handler({
      action: RESTORE_FROM_BIN_ACTION,
      handle: async ({ id, binItemId, changeTag, onClash }, madeBy) =>
        this.bin.restore(
          { filesSpaceId: id, binItemId, onClash, ...(changeTag && { changeTag }) },
          await madeBy(),
        ),
      response: written,
      words: (entry) =>
        entry === null
          ? "Skipped: its folder already holds that name."
          : `Restored ${entry.path} (id ${entry.id}).`,
    });
  }

  private renameFilesSpace(): AnyFilesSpaceActionHandler {
    return handler({
      action: RENAME_FILES_SPACE_ACTION,
      handle: async ({ id, name }, madeBy) => this.filesSpaces.rename(id, name, await madeBy()),
      response: (filesSpace: FilesSpace): FilesSpaceResponse => toFilesSpaceResponse(filesSpace),
      words: ({ name }: FilesSpace) => `The Files space is named ${name} from now on.`,
    });
  }

  /**
   * The session's person, with the user who asked them, the user who allowed a held call and the
   * work the session is on; refused when nobody keeps the session.
   */
  private async personInSession(
    sessionId: string,
    allowedBy: OfficeToolUser | undefined,
  ): Promise<MadeBy> {
    const roleKey = await this.sessionPeople.personInSession(sessionId);
    if (roleKey === undefined) {
      throw new FilesSpaceRefused(["The Office doesn't know whose session this is."]);
    }
    const asked = await this.sessionPeople.askedByInSession(sessionId);
    const threadId = await this.sessionPeople.threadInSession(sessionId);
    return {
      author: {
        kind: "person",
        roleKey,
        ...(asked && { askedBy: { userId: asked.userId, name: asked.name } }),
        ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
      },
      askedBy: await this.workInSession(sessionId),
      ...(threadId !== undefined && { threadId }),
    };
  }

  /** The Task, the Initiative or the chat the session works on; null for a session no Thread has. */
  private async workInSession(sessionId: string): Promise<AskedBy | null> {
    const taskId = await this.sessionPeople.taskInSession(sessionId);
    if (taskId !== undefined) return { kind: "task", id: taskId };
    const initiativeId = await this.sessionPeople.initiativeInSession(sessionId);
    if (initiativeId !== undefined) return { kind: "initiative", id: initiativeId };
    const threadId = await this.sessionPeople.threadInSession(sessionId);
    return threadId === undefined ? null : { kind: "chat", id: threadId };
  }
}

/** A write's answer: the entry written, null when skipped. */
function written(entry: IndexedEntry | null): FilesSpaceWritten {
  return { entry: entry === null ? null : toEntryResponse(entry) };
}

/** The Files space's refusals answer the Agent in words it can act on; anything else fails the call. */
async function answered(read: () => Promise<string>): Promise<OfficeToolResult> {
  try {
    return { text: await read(), isError: false };
  } catch (error) {
    if (
      error instanceof FilesSpaceRefused ||
      error instanceof FilesSpaceNotFound ||
      error instanceof StorageFailure
    ) {
      return { text: error.message, isError: true };
    }
    throw error;
  }
}
