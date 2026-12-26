import { z } from "zod";
import { webEventSchema } from "./events.js";
import { filesSpaceUnreachableSchema } from "./files-space-links.js";
import { SHELF_TOOL_FILES_SETTINGS } from "./shelf-tool-access-list.js";
import { shelfToolColourSchema, shelfToolIconSchema } from "./shelf-tools.js";

// The files a Shelf tool keeps in a folder of its own (spec 2.19.1, "Files"): its calls, how its
// folder stands, and the tools' folder, which holds the folders of them all.

/** How much of a file one call reads or writes. */
export const SHELF_TOOL_FILE_CALL_MAX_BYTES = 10 * 1024 * 1024;

/** A path below the tool's folder, whose names the service checks by the name rule. */
const toolPathSchema = z.string();
/** What the tool read the file at; null for none, as a folder has none. */
const changeTagSchema = z.string().min(1).nullable().default(null);
const byteSchema = z.int().nonnegative();

/** Each call on the tool's own files; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolFilesCallSchemas = [
  z.strictObject({
    call: z.literal("files.list"),
    /** The tool's folder itself with "". */
    folder: toolPathSchema.default(""),
    /** The `next` of the page before. */
    after: z.string().min(1).optional(),
  }),
  z.strictObject({
    call: z.literal("files.read"),
    path: toolPathSchema,
    from: byteSchema.default(0),
    /** Exclusive; the file's end when left out. */
    to: byteSchema.optional(),
  }),
  z.strictObject({
    call: z.literal("files.write"),
    path: toolPathSchema,
    /** In base64. */
    content: z.base64(),
    changeTag: changeTagSchema,
  }),
  z.strictObject({ call: z.literal("files.make-folder"), path: toolPathSchema }),
  z.strictObject({
    call: z.literal("files.move"),
    path: toolPathSchema,
    toPath: toolPathSchema,
    changeTag: changeTagSchema,
  }),
  z.strictObject({
    call: z.literal("files.delete"),
    path: toolPathSchema,
    changeTag: changeTagSchema,
  }),
] as const;

/** A file or a folder as `files.list` answers it. */
export interface ShelfToolFileListed {
  /** Below the tool's folder. */
  readonly path: string;
  readonly name: string;
  readonly kind: "file" | "folder";
  /** 0 for a folder. */
  readonly size: number;
  /** Null where the storage keeps none. */
  readonly changedAt: string | null;
  /** Null for a folder. */
  readonly changeTag: string | null;
}

export interface ShelfToolFilesAnswers {
  /** Null when there is no folder at the path. */
  readonly "files.list": {
    readonly entries: readonly ShelfToolFileListed[];
    readonly next: string | null;
  } | null;
  /** Null when there is no file at the path; `bytes` in base64, `size` that of the whole file. */
  readonly "files.read": {
    readonly bytes: string;
    readonly size: number;
    readonly changeTag: string;
  } | null;
  readonly "files.write": { readonly changeTag: string };
  readonly "files.make-folder": null;
  readonly "files.move": { readonly changeTag: string | null };
  readonly "files.delete": null;
}

/** What keeps a tool from its files, or from changing them (spec 2.19.1, "When its Files space doesn't answer"). */
export const shelfToolFilesTroubleSchema = z.discriminatedUnion("kind", [
  /** No folder is chosen for tools, so this one has none yet. */
  z.object({ kind: z.literal("not-set") }),
  z.object({
    kind: z.literal("unreachable"),
    filesSpaceId: z.uuid(),
    filesSpaceName: z.string(),
    unreachable: filesSpaceUnreachableSchema,
  }),
  /** Until a user has a new folder made. */
  z.object({ kind: z.literal("gone") }),
  z.object({ kind: z.literal("being-moved") }),
  z.object({ kind: z.literal("being-copied"), filesSpaceName: z.string() }),
  z.object({ kind: z.literal("full"), filesSpaceName: z.string() }),
]);
export type ShelfToolFilesTrouble = z.infer<typeof shelfToolFilesTroubleSchema>;

/** A tool's own folder: where it is and how much it holds. */
export const shelfToolFolderSchema = z.object({
  filesSpaceId: z.uuid(),
  filesSpaceName: z.string(),
  folderId: z.uuid(),
  /** From the Files space's root; null once the folder is gone. */
  path: z.string().nullable(),
  files: z.int().nonnegative(),
  /** What the files hold, those in the bin left out. */
  bytes: z.int().nonnegative(),
  /** What the bin still holds of the tool's. */
  binBytes: z.int().nonnegative(),
  /** When its storage last answered; null before the first time. */
  asOf: z.iso.datetime().nullable(),
});
export type ShelfToolFolder = z.infer<typeof shelfToolFolderSchema>;

/** GET /shelf-tools/:toolId/files: the Files card of the Data tab. */
export const shelfToolFilesSchema = z.object({
  /** Null while the tool has none. */
  folder: shelfToolFolderSchema.nullable(),
  /** Null while its files work, and for a tool without Files that has no folder. */
  trouble: shelfToolFilesTroubleSchema.nullable(),
});
export type ShelfToolFiles = z.infer<typeof shelfToolFilesSchema>;

/** Where a tool's folder is in a move to another tools' folder; `left` stayed where it was. */
export const shelfToolFolderMoveStateSchema = z.enum(["waiting", "moving", "moved", "left"]);
export type ShelfToolFolderMoveState = z.infer<typeof shelfToolFolderMoveStateSchema>;

/** GET /shelf-tools-folder: Settings › Tool shelf. */
export const shelfToolsFolderSchema = z.object({
  /** The tools' folder; null while none is chosen. */
  folder: z
    .object({
      filesSpaceId: z.uuid(),
      filesSpaceName: z.string(),
      folderId: z.uuid(),
      /** Null once the folder is gone, such as one deleted outside The Office. */
      path: z.string().nullable(),
      unreachable: filesSpaceUnreachableSchema.nullable(),
      lastAnsweredAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  /** Every tool with a folder, by name, the removed ones too. */
  tools: z.array(
    z.object({
      toolId: z.uuid(),
      name: z.string(),
      icon: shelfToolIconSchema,
      colour: shelfToolColourSchema,
      removed: z.boolean(),
      setting: z.enum(["off", ...SHELF_TOOL_FILES_SETTINGS]),
      folder: shelfToolFolderSchema,
      trouble: shelfToolFilesTroubleSchema.nullable(),
      /** Its part in the move under way or the last one that left some behind; null outside one. */
      move: z
        .object({ state: shelfToolFolderMoveStateSchema, why: z.string().nullable() })
        .nullable(),
    }),
  ),
  /** The move under way, or the last one while some of its folders are left; null otherwise. */
  move: z
    .object({
      state: z.enum(["moving", "ended"]),
      moved: z.int().nonnegative(),
      total: z.int().positive(),
    })
    .nullable(),
  /** What a move left somewhere that it couldn't remove. */
  leftovers: z.array(
    z.object({
      id: z.uuid(),
      toolName: z.string(),
      filesSpaceId: z.uuid(),
      filesSpaceName: z.string(),
      path: z.string(),
      error: z.string(),
    }),
  ),
});
export type ShelfToolsFolder = z.infer<typeof shelfToolsFolderSchema>;

/** PUT /shelf-tools-folder, its body: every tool's folder is moved into the one chosen. */
export const chooseShelfToolsFolderSchema = z.strictObject({
  filesSpaceId: z.uuid(),
  folderId: z.uuid(),
});
export type ChooseShelfToolsFolder = z.infer<typeof chooseShelfToolsFolderSchema>;

/** POST /shelf-tools-folder/leftovers/:leftoverId/remove, its path. */
export const shelfToolLeftoverIdSchema = z.object({ leftoverId: z.uuid() });

/**
 * GET /shelf-tools-folder/marks: the folders of the Files spaces that are the tools', for their mark
 * in a list, and for what deleting one or removing its Files space says first.
 */
export const shelfToolFolderMarksSchema = z.object({
  toolsFolder: z.object({ filesSpaceId: z.uuid(), folderId: z.uuid() }).nullable(),
  tools: z.array(
    z.object({
      toolId: z.uuid(),
      name: z.string(),
      filesSpaceId: z.uuid(),
      folderId: z.uuid(),
    }),
  ),
});
export type ShelfToolFolderMarks = z.infer<typeof shelfToolFolderMarksSchema>;

/** GET /shelf-tools/:toolId/files/entry?path=: the file `office.openFile` opens for the user. */
export const shelfToolFileEntryQuerySchema = z.object({ path: toolPathSchema });
export type ShelfToolFileEntryQuery = z.infer<typeof shelfToolFileEntryQuerySchema>;

/** The web's event: the tools' folder, a tool's folder or the move of them changed. */
export const shelfToolFoldersWebEventSchema = webEventSchema.extend({
  type: z.literal("shelf-tool.folders-changed"),
});
export type ShelfToolFoldersWebEvent = z.infer<typeof shelfToolFoldersWebEventSchema>;
