import { z } from "zod";
import { webEventSchema } from "./events.js";
import type { NotificationKind } from "./notifications.js";
import { officeAction } from "./office-actions.js";
import { pageQuerySchema, pageSchemaOf } from "./paging.js";
import {
  filesSpaceChangeSchema,
  filesSpaceEntryKindSchema,
  filesSpaceEntrySchema,
  filesSpaceUnreachableSchema,
} from "./files-space-links.js";
import { FILE_PREVIEW_BYTES, projectSpaceSchema } from "./projects.js";

export * from "./files-space-links.js";

// The Files space's shapes (spec §5.3, "The Files space's contracts"); each write body comes with
// the Task that builds its route.

/** The kinds of storage a Files space is on (spec §2.17, "Storage"). */
export const FILES_SPACE_STORAGE_KINDS = ["local-disk", "s3-compatible", "smb"] as const;
export const filesSpaceStorageKindSchema = z.enum(FILES_SPACE_STORAGE_KINDS);
export type FilesSpaceStorageKind = z.infer<typeof filesSpaceStorageKindSchema>;

/** A local-disk Files space: its named folder, null for the default `<office-data>/files/<id>/`. */
export const localDiskStorageSchema = z.object({
  kind: z.literal("local-disk"),
  folder: z.string().min(1).nullable(),
});
export type LocalDiskStorage = z.infer<typeof localDiskStorageSchema>;

/**
 * An S3-compatible Files space: `endpoint` null for AWS S3; the root folder is a key prefix in the
 * bucket. Its secret access key is a credential, never here.
 */
export const s3CompatibleStorageSchema = z.object({
  kind: z.literal("s3-compatible"),
  endpoint: z.string().min(1).nullable(),
  region: z.string(),
  bucket: z.string().min(1),
  pathStyle: z.boolean(),
  accessKeyId: z.string().min(1),
  rootFolder: z.string(),
});
export type S3CompatibleStorage = z.infer<typeof s3CompatibleStorageSchema>;

/**
 * An SMB Files space: `server` is a host, with a port when not 445; the root folder is a path in
 * the share. Its password is a credential, never here.
 */
export const smbStorageSchema = z.object({
  kind: z.literal("smb"),
  server: z.string().min(1),
  share: z.string().min(1),
  domain: z.string(),
  userName: z.string().min(1),
  rootFolder: z.string(),
});
export type SmbStorage = z.infer<typeof smbStorageSchema>;

export const filesSpaceStorageSchema = z.discriminatedUnion("kind", [
  localDiskStorageSchema,
  s3CompatibleStorageSchema,
  smbStorageSchema,
]);
export type FilesSpaceStorage = z.infer<typeof filesSpaceStorageSchema>;

/** A storage's credentials (spec §2.17, "Storage credentials"): S3's secret key, SMB's password. */
export const FILES_SPACE_CREDENTIAL_FIELDS = ["secretAccessKey", "password"] as const;
export const filesSpaceCredentialFieldSchema = z.enum(FILES_SPACE_CREDENTIAL_FIELDS);
export type FilesSpaceCredentialField = z.infer<typeof filesSpaceCredentialFieldSchema>;

/** A credential as every answer and event shows it: set or not, never its value. */
export const filesSpaceCredentialStateSchema = z.strictObject({ set: z.boolean() });
export type FilesSpaceCredentialState = z.infer<typeof filesSpaceCredentialStateSchema>;

/** Each credential its storage's kind has, by field. */
export const filesSpaceCredentialsSchema = z.partialRecord(
  filesSpaceCredentialFieldSchema,
  filesSpaceCredentialStateSchema,
);
export type FilesSpaceCredentials = z.infer<typeof filesSpaceCredentialsSchema>;

/** Done of the total. */
export const filesSpaceCountSchema = z.object({
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type FilesSpaceCount = z.infer<typeof filesSpaceCountSchema>;

/** A copy to a new storage under way (spec §2.17, "The copy"): files and bytes copied of the whole. */
export const filesSpaceCopySchema = z.object({
  files: filesSpaceCountSchema,
  bytes: filesSpaceCountSchema,
});
export type FilesSpaceCopy = z.infer<typeof filesSpaceCopySchema>;

/** How a copy to a new storage ended: switched to it, failed, or cancelled by a user. */
export const FILES_SPACE_COPY_ENDS = ["copied", "failed", "cancelled"] as const;
export const filesSpaceCopyEndSchema = z.enum(FILES_SPACE_COPY_ENDS);
export type FilesSpaceCopyEnd = z.infer<typeof filesSpaceCopyEndSchema>;

/** What the card says once a copy switched to its new storage (screen settings.md, "Files spaces"). */
export const FILES_SPACE_COPIED_WORDS =
  "Copied. The old storage still holds the files; removing them is up to you.";

/** A cancelled copy's error (spec §2.17, "The copy"). */
export const FILES_SPACE_COPY_CANCELLED_WORDS = "Cancelled by you.";

/**
 * The last copy to a new storage that ended: how, and its words (`FILES_SPACE_COPIED_WORDS`, the
 * storage's error with its credentials hidden, or `FILES_SPACE_COPY_CANCELLED_WORDS`).
 */
export const filesSpaceCopyEndedSchema = z.object({
  end: filesSpaceCopyEndSchema,
  words: z.string(),
  endedAt: z.iso.datetime(),
});
export type FilesSpaceCopyEnded = z.infer<typeof filesSpaceCopyEndedSchema>;

/** A Project whose Project space is a folder of this Files space. */
export const filesSpaceProjectSpaceSchema = z.object({
  projectId: z.string(),
  projectName: z.string(),
  folderId: z.uuid(),
});
export type FilesSpaceProjectSpace = z.infer<typeof filesSpaceProjectSpaceSchema>;

/** GET /files-spaces/:id: a Files space, each credential as set or not set. */
export const filesSpaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  storage: filesSpaceStorageSchema,
  credentials: filesSpaceCredentialsSchema,
  unreachable: filesSpaceUnreachableSchema.nullable(),
  /** When a call to its storage last succeeded; null before the first. */
  lastAnsweredAt: z.iso.datetime().nullable(),
  /** Its copy to a new storage, while one runs; null otherwise, when it is writable again. */
  copy: filesSpaceCopySchema.nullable(),
  /** How its last copy to a new storage ended; null while one runs, or when none ran. */
  lastCopy: filesSpaceCopyEndedSchema.nullable(),
  projectSpaces: z.array(filesSpaceProjectSpaceSchema),
  addedAt: z.iso.datetime(),
});
export type FilesSpace = z.infer<typeof filesSpaceSchema>;

/** GET /files-spaces. */
export const filesSpaceListSchema = z.array(filesSpaceSchema);
export type FilesSpaceList = z.infer<typeof filesSpaceListSchema>;

/**
 * GET /files-spaces/:id/folders/:folderId?after=: a folder's entries, a page at a time; `root` in
 * place of the id names the Files space's root folder.
 */
export const filesSpaceFolderQuerySchema = pageQuerySchema;
export type FilesSpaceFolderQuery = z.infer<typeof filesSpaceFolderQuerySchema>;

/**
 * A page of a folder's entries, sorted by name as the name rule compares them:
 * `next` reads on from the last entry, null on the last page. `ancestors` run from the root down to
 * the folder's parent, for its path's links; none for the root.
 */
export const filesSpaceFolderPageSchema = z.object({
  folder: filesSpaceEntrySchema,
  ancestors: z.array(filesSpaceEntrySchema),
  entries: z.array(filesSpaceEntrySchema),
  next: z.string().nullable(),
});
export type FilesSpaceFolderPage = z.infer<typeof filesSpaceFolderPageSchema>;

/**
 * A file's earlier copy in the bin (spec §2.17, "Versions"): `by` is who replaced it, worded as a
 * record's History words it.
 */
export const filesSpaceVersionSchema = z.object({
  binItemId: z.uuid(),
  replacedAt: z.iso.datetime(),
  by: z.string(),
  size: z.number().int().nonnegative(),
  deleteForGoodAt: z.iso.datetime(),
});
export type FilesSpaceVersion = z.infer<typeof filesSpaceVersionSchema>;

/** GET /files-spaces/:id/entries/:entryId: a file's or folder's page; a file's versions newest first. */
export const filesSpaceEntryPageSchema = z.object({
  entry: filesSpaceEntrySchema,
  ancestors: z.array(filesSpaceEntrySchema),
  /** Empty for a folder. */
  versions: z.array(filesSpaceVersionSchema),
});
export type FilesSpaceEntryPage = z.infer<typeof filesSpaceEntryPageSchema>;

/**
 * GET /files-spaces/:id/entries/:entryId/content: the file as it is, read through the storage's
 * ranged Read. A `Range: bytes=<from>-<to>` header with one range answers 206 with `Content-Range`;
 * none answers 200 whole; every answer has `Accept-Ranges: bytes`. `download` sends it as an
 * attachment under its own name instead of inline, for preview.
 */
export const filesSpaceContentQuerySchema = z.object({
  download: z.stringbool().optional(),
});
export type FilesSpaceContentQuery = z.infer<typeof filesSpaceContentQuerySchema>;

/** A comma-joined list of ids in a query, as a list. */
const commaJoinedIds = z
  .string()
  .transform((ids) => ids.split(",").filter((id) => id !== ""))
  .pipe(z.array(z.uuid()).min(1));

/**
 * GET /files-spaces/:id/zip?entries=<id>,<id>: the files and folders chosen together as one zip,
 * made as it is sent; a folder goes with everything below it.
 */
export const filesSpaceZipQuerySchema = z.object({ entries: commaJoinedIds });
export type FilesSpaceZipQuery = z.infer<typeof filesSpaceZipQuerySchema>;

const narrowingQueryShape = pageQuerySchema.extend({
  folderId: z.uuid().optional(),
  entryId: z.uuid().optional(),
});

function narrowedOnce(query: { folderId?: string; entryId?: string }): boolean {
  return query.folderId === undefined || query.entryId === undefined;
}

const NARROWED_TWICE = "Narrow by a folder or by a file, not both.";

/** Narrows the bin or the History to one folder and all below it, or to one file; never both. */
export const filesSpaceNarrowingQuerySchema = narrowingQueryShape.refine(narrowedOnce, {
  error: NARROWED_TWICE,
});
export type FilesSpaceNarrowingQuery = z.infer<typeof filesSpaceNarrowingQuerySchema>;

/** GET /files-spaces/:id/bin: narrowed as the History is, and `name` finds what holds it, any case. */
export const filesSpaceBinQuerySchema = narrowingQueryShape
  .extend({ name: z.string().trim().min(1).optional() })
  .refine(narrowedOnce, { error: NARROWED_TWICE });
export type FilesSpaceBinQuery = z.infer<typeof filesSpaceBinQuerySchema>;

/** Why something is in the bin: deleted, or replaced by a write (one of a file's versions). */
export const filesSpaceBinReasonSchema = z.enum(["deleted", "replaced"]);
export type FilesSpaceBinReason = z.infer<typeof filesSpaceBinReasonSchema>;

/** The work whose Agent made a change: a Task, an Initiative or a chat, by its title as it is now. */
export const filesSpaceAskedBySchema = z.object({
  kind: z.enum(["task", "initiative", "chat"]),
  id: z.string(),
  title: z.string(),
});
export type FilesSpaceAskedBy = z.infer<typeof filesSpaceAskedBySchema>;

/**
 * Something in the bin (spec §2.17, "The bin"), kept under its entry's id, which a file's versions
 * share. `wasAt` is the path it is restored to; `by` who deleted or replaced it, worded as History,
 * and `askedBy` the work it was done for, null for a user's own delete or one kept before it was
 * recorded.
 */
export const filesSpaceBinItemSchema = z.object({
  id: z.uuid(),
  entryId: z.uuid(),
  kind: filesSpaceEntryKindSchema,
  name: z.string(),
  wasAt: z.string(),
  size: z.number().int().nonnegative(),
  reason: filesSpaceBinReasonSchema,
  by: z.string(),
  askedBy: filesSpaceAskedBySchema.nullable(),
  deletedAt: z.iso.datetime(),
  deleteForGoodAt: z.iso.datetime(),
});
export type FilesSpaceBinItem = z.infer<typeof filesSpaceBinItemSchema>;

/** GET /files-spaces/:id/bin?folderId=|entryId=&name=&after=: newest deleted first. */
export const filesSpaceBinPageSchema = pageSchemaOf(filesSpaceBinItemSchema);
export type FilesSpaceBinPage = z.infer<typeof filesSpaceBinPageSchema>;

/** A version's or other bin item's address, as GET …/bin/:binItemId/content names it. */
export const filesSpaceBinItemIdSchema = z.object({ id: z.uuid(), binItemId: z.uuid() });
export type FilesSpaceBinItemId = z.infer<typeof filesSpaceBinItemIdSchema>;

// GET /files-spaces/:id/bin/:binItemId/content: a file in the bin, such as one of a file's versions,
// served as an entry's content route serves a file, by range too, typed by what its bytes are.

/**
 * One change of a Files space's History. `by` is who made it, worded as a record's History words it
 * (`historyEntrySchema` in `work.ts`): "the user Ann Lee", "the person in the Role developer";
 * `askedBy` links the work it was made for, null for a user's own change. `toPath` is a move's,
 * rename's or copy's target; `entryId` and `path` are null for a change of the whole Files space.
 * The folders link the places it names, each null where the change names none or was recorded
 * before its folder was: `folderId` is the folder `path` was in, `toFolderId` a move's or copy's
 * target folder, in `toFilesSpaceId` when that is another Files space. `toStorageKind` is a storage
 * change's new storage.
 */
export const filesSpaceHistoryEntrySchema = z.object({
  id: z.number().int(),
  change: filesSpaceChangeSchema,
  entryId: z.uuid().nullable(),
  path: z.string().nullable(),
  toPath: z.string().nullable(),
  folderId: z.uuid().nullable(),
  toFolderId: z.uuid().nullable(),
  toFilesSpaceId: z.uuid().nullable(),
  toStorageKind: filesSpaceStorageKindSchema.nullable(),
  by: z.string(),
  askedBy: filesSpaceAskedBySchema.nullable(),
  at: z.iso.datetime(),
});
export type FilesSpaceHistoryEntry = z.infer<typeof filesSpaceHistoryEntrySchema>;

/** The History tab's entries a page (spec screens/files-spaces.md Defaults). */
export const FILES_SPACE_HISTORY_PAGE_SIZE = 50;

/** GET /files-spaces/:id/history?folderId=|entryId=&after=: newest first, 50 a page. */
export const filesSpaceHistoryPageSchema = pageSchemaOf(filesSpaceHistoryEntrySchema);
export type FilesSpaceHistoryPage = z.infer<typeof filesSpaceHistoryPageSchema>;

/**
 * A place that links a file or folder: as an Attachment, or as a Mention in its text or a message.
 * `by` is who linked it, worded as a record's History words it, and `at` when.
 */
export const filesSpaceLinkPlaceSchema = z.object({
  kind: z.enum(["task", "initiative", "idea", "thread"]),
  id: z.string(),
  title: z.string(),
  as: z.enum(["attachment", "mention"]),
  by: z.string(),
  at: z.iso.datetime(),
});
export type FilesSpaceLinkPlace = z.infer<typeof filesSpaceLinkPlaceSchema>;

/** GET /files-spaces/:id/entries/:entryId/linked-from: the places that link it, and how many. */
export const filesSpaceLinkedFromSchema = z.object({
  places: z.array(filesSpaceLinkPlaceSchema),
  total: z.number().int().nonnegative(),
});
export type FilesSpaceLinkedFrom = z.infer<typeof filesSpaceLinkedFromSchema>;

/**
 * GET /files-spaces/:id/linked-counts?entries=<id>,<id>&below=: how many places link these entries;
 * `below` counts what is below a folder among them in the total too, which a listing's marks skip.
 */
export const filesSpaceLinkedCountsQuerySchema = z.object({
  entries: commaJoinedIds,
  below: z.stringbool().optional(),
});
export type FilesSpaceLinkedCountsQuery = z.infer<typeof filesSpaceLinkedCountsQuerySchema>;

/**
 * Each entry asked for with the places that link it (a row's linked mark), in the order asked, and
 * `total`, the places that link any of them (and anything below them, asked with `below`), each
 * counted once (the Delete window's words).
 */
export const filesSpaceLinkedCountsSchema = z.object({
  entries: z.array(z.object({ entryId: z.uuid(), places: z.number().int().nonnegative() })),
  total: z.number().int().nonnegative(),
});
export type FilesSpaceLinkedCounts = z.infer<typeof filesSpaceLinkedCountsSchema>;

/**
 * GET /files-spaces/:id/bin/linked-counts?binItems=<id>,<id>: the places that link what these bin
 * items keep (a folder's entries below it too), each counted once; the whole bin without
 * `binItems`, for Empty the bin.
 */
export const filesSpaceBinLinkedCountsQuerySchema = z.object({
  binItems: commaJoinedIds.optional(),
});
export type FilesSpaceBinLinkedCountsQuery = z.infer<typeof filesSpaceBinLinkedCountsQuerySchema>;

/** How many places link what Delete for good or Empty the bin deletes. */
export const filesSpaceBinLinkedCountsSchema = z.object({
  total: z.number().int().nonnegative(),
});
export type FilesSpaceBinLinkedCounts = z.infer<typeof filesSpaceBinLinkedCountsSchema>;

/** A file's or folder's id alone, as GET /files-space-entries/:entryId names it. */
export const anyFilesSpaceEntryIdSchema = z.object({ entryId: z.uuid() });
export type AnyFilesSpaceEntryId = z.infer<typeof anyFilesSpaceEntryIdSchema>;

/**
 * GET /files-space-entries/:entryId: where a file or folder is now, in any Files space, since a
 * move keeps its id (spec screens/files-spaces.md, "Where it is"). `in-bin` is the bin item that
 * holds it, a deleted folder's for an entry that was below it, with the path it was at; `gone` when
 * no Files space holds it nor its bin.
 */
export const filesSpaceEntryWhereaboutsSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("there"), filesSpaceId: z.uuid(), entry: filesSpaceEntrySchema }),
  z.object({
    state: z.literal("in-bin"),
    filesSpaceId: z.uuid(),
    binItemId: z.uuid(),
    kind: filesSpaceEntryKindSchema,
    name: z.string(),
    wasAt: z.string(),
    deleteForGoodAt: z.iso.datetime(),
  }),
  z.object({ state: z.literal("gone") }),
]);
export type FilesSpaceEntryWhereabouts = z.infer<typeof filesSpaceEntryWhereaboutsSchema>;

/**
 * GET /files-space-entries?ids=<filesSpaceId>:<entryId>,…: each link by its address, the Files
 * space's id with the entry's, so a link into a removed Files space still tells "Files space
 * removed" from "Gone".
 */
export const filesSpaceLinksQuerySchema = z.object({
  ids: z
    .string()
    .transform((ids) => ids.split(",").filter((id) => id !== ""))
    .pipe(
      z
        .array(
          z
            .string()
            .transform((address) => address.split(":"))
            .pipe(z.tuple([z.uuid(), z.uuid()]))
            .transform(([filesSpaceId, entryId]) => ({ filesSpaceId, entryId })),
        )
        .min(1),
    ),
});
export type FilesSpaceLinksQuery = z.infer<typeof filesSpaceLinksQuerySchema>;

/**
 * GET /files-space-entries/search?q=&filesSpaceId=: files and folders by name, from the index, in
 * one Files space or all of them. Apart from `/files-spaces/:id` so `search` is never read as an id.
 */
export const filesSpaceSearchQuerySchema = z.object({
  q: z.string().trim().min(1),
  filesSpaceId: z.uuid().optional(),
});
export type FilesSpaceSearchQuery = z.infer<typeof filesSpaceSearchQuerySchema>;

/** A file or folder search found, with its Files space's name. */
export const filesSpaceSearchHitSchema = z.object({
  filesSpaceName: z.string(),
  entry: filesSpaceEntrySchema,
});
export type FilesSpaceSearchHit = z.infer<typeof filesSpaceSearchHitSchema>;

/** Best match first. */
export const filesSpaceSearchResultsSchema = z.array(filesSpaceSearchHitSchema);
export type FilesSpaceSearchResults = z.infer<typeof filesSpaceSearchResultsSchema>;

/** The Upload size limit, an Office setting, in bytes (spec §2.17 Defaults, "Upload size limit"). */
export const FILES_SPACE_UPLOAD_SIZE_LIMIT = {
  min: 1_000_000,
  max: 80_000_000_000,
  default: 5_000_000_000,
} as const;

/** The Bin period, an Office setting, in days (spec §2.17 Defaults, "Bin period"). */
export const FILES_SPACE_BIN_PERIOD_DAYS = { min: 1, max: 365, default: 30 } as const;

/** An upload's part, the last one smaller; fixed (spec §2.17 Defaults, "Upload part size"). */
export const FILES_SPACE_UPLOAD_PART_BYTES = 8 * 1024 * 1024;

/** How long an unfinished upload is kept (spec §2.17 Defaults, "Unfinished uploads"). */
export const FILES_SPACE_UNFINISHED_UPLOAD_HOURS = 24;

/** The entries an Agent reading a folder link gets (spec §2.17 Defaults, "Folder link listing"). */
export const FILES_SPACE_FOLDER_LINK_LISTING = 50;

/**
 * The largest text file edited in the app, the size the document window shows (spec §2.17
 * Defaults, "Editable text size").
 */
export const FILES_SPACE_EDITABLE_TEXT_BYTES = FILE_PREVIEW_BYTES;

/**
 * The pictures a file's content route serves as themselves, so they open in the viewer: images a
 * browser shows without running anything. An SVG can carry scripts, so it isn't one.
 */
export const FILES_SPACE_PICTURE_MEDIA_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
]);

/** The media type of a file served as HTML in the sandboxed preview. */
export const FILES_SPACE_HTML_MEDIA_TYPE = "text/html";

const UPLOAD_SIZE_LIMIT_ERROR = `The Upload size limit is a whole number of bytes from ${FILES_SPACE_UPLOAD_SIZE_LIMIT.min} to ${FILES_SPACE_UPLOAD_SIZE_LIMIT.max}.`;
const BIN_PERIOD_ERROR = `The Bin period is a whole number of days from ${FILES_SPACE_BIN_PERIOD_DAYS.min} to ${FILES_SPACE_BIN_PERIOD_DAYS.max}.`;

/** GET /settings/files-spaces: the Upload size limit and the Bin period. */
export const filesSpaceSettingsSchema = z.object({
  uploadSizeLimit: z
    .int({ error: UPLOAD_SIZE_LIMIT_ERROR })
    .min(FILES_SPACE_UPLOAD_SIZE_LIMIT.min, { error: UPLOAD_SIZE_LIMIT_ERROR })
    .max(FILES_SPACE_UPLOAD_SIZE_LIMIT.max, { error: UPLOAD_SIZE_LIMIT_ERROR }),
  binPeriodDays: z
    .int({ error: BIN_PERIOD_ERROR })
    .min(FILES_SPACE_BIN_PERIOD_DAYS.min, { error: BIN_PERIOD_ERROR })
    .max(FILES_SPACE_BIN_PERIOD_DAYS.max, { error: BIN_PERIOD_ERROR }),
});
export type FilesSpaceSettings = z.infer<typeof filesSpaceSettingsSchema>;

export const DEFAULT_FILES_SPACE_SETTINGS: FilesSpaceSettings = {
  uploadSizeLimit: FILES_SPACE_UPLOAD_SIZE_LIMIT.default,
  binPeriodDays: FILES_SPACE_BIN_PERIOD_DAYS.default,
};

/**
 * The web's events: a Files space changed (its settings, state or copy progress), so its lists read
 * it again; a folder's entries changed; a long move's or copy's progress; the settings changed.
 */
export const filesSpaceWebEventSchema = z.discriminatedUnion("type", [
  webEventSchema.extend({
    type: z.literal("files-space.changed"),
    filesSpaceId: z.uuid(),
    /** A copy to a new storage's progress, on the events it sends as it goes. */
    copy: filesSpaceCopySchema.optional(),
  }),
  webEventSchema.extend({
    type: z.literal("files-space-folder.changed"),
    filesSpaceId: z.uuid(),
    folderId: z.uuid(),
  }),
  webEventSchema.extend({
    type: z.literal("files-space-transfer.progress"),
    /** The move or copy, by the id its start answered. */
    transferId: z.uuid(),
    filesSpaceId: z.uuid(),
    files: filesSpaceCountSchema,
    bytes: filesSpaceCountSchema,
  }),
  webEventSchema.extend({ type: z.literal("files-space-settings.changed") }),
]);
export type FilesSpaceWebEvent = z.infer<typeof filesSpaceWebEventSchema>;

/** POST /files-spaces, a local-disk Files space: `folder` null for the default folder. */
export const newLocalDiskFilesSpaceSchema = localDiskStorageSchema;

/** POST /files-spaces, an S3-compatible Files space, with its secret access key. */
export const newS3CompatibleFilesSpaceSchema = s3CompatibleStorageSchema.extend({
  secretAccessKey: z.string().min(1),
});

/** POST /files-spaces, an SMB Files space, with its password. */
export const newSmbFilesSpaceSchema = smbStorageSchema.extend({ password: z.string().min(1) });

/**
 * POST /files-spaces (the user's alone, spec §2.17 "Who may do what"): its name and its storage,
 * credentials included. Answers the Files space added, 201; refused (422) with every reason,
 * the connection check's failure among them.
 */
export const newFilesSpaceSchema = z.object({
  name: z.string().trim().min(1, { error: "A Files space needs a name." }).max(100, {
    error: "A Files space's name is at most 100 characters.",
  }),
  storage: z.discriminatedUnion("kind", [
    newLocalDiskFilesSpaceSchema,
    newS3CompatibleFilesSpaceSchema,
    newSmbFilesSpaceSchema,
  ]),
});
export type NewFilesSpace = z.infer<typeof newFilesSpaceSchema>;

/**
 * What happens to a Files space's files as its storage or root folder changes (spec §2.17,
 * "Changing a Files space's storage"): copied to the new place, which must be empty but for
 * `.office/`, or the new place used as it is, with a Rescan.
 */
export const FILES_SPACE_STORAGE_CHANGE_FILES = ["copy", "use-what-is-there"] as const;
export const filesSpaceStorageChangeFilesSchema = z.enum(FILES_SPACE_STORAGE_CHANGE_FILES);
export type FilesSpaceStorageChangeFiles = z.infer<typeof filesSpaceStorageChangeFilesSchema>;

/**
 * PUT /files-spaces/:id/storage (the user's alone, spec §6 "The user's alone"): the storage, its
 * root folder, sign-in settings and credentials; a credential left out or empty keeps the one set
 * now. A changed storage or root folder needs `files`. Answers the Files space once the new place
 * passes the connection check: changed, switched and rescanned, or being copied; refused (422) with
 * the storage's error, credentials masked, with what a new place to copy to holds, or while it is
 * being copied.
 */
export const filesSpaceStorageChangeSchema = z.object({
  storage: z.discriminatedUnion("kind", [
    localDiskStorageSchema,
    s3CompatibleStorageSchema.extend({ secretAccessKey: z.string().optional() }),
    smbStorageSchema.extend({ password: z.string().optional() }),
  ]),
  files: filesSpaceStorageChangeFilesSchema.optional(),
});
export type FilesSpaceStorageChange = z.infer<typeof filesSpaceStorageChangeSchema>;

/** A Files space by its id, as a route's path names it. */
export const filesSpaceIdSchema = z.object({ id: z.uuid() });
export type FilesSpaceId = z.infer<typeof filesSpaceIdSchema>;

/** Office action: Settings › Files spaces' Upload size limit and Bin period. */
export const SET_FILES_SPACE_SETTINGS_ACTION = officeAction({
  name: "set_files_space_settings",
  title: "Change the Files space settings",
  description: `Sets the Upload size limit, in bytes from ${FILES_SPACE_UPLOAD_SIZE_LIMIT.min} to ${FILES_SPACE_UPLOAD_SIZE_LIMIT.max}, and the Bin period, in days from ${FILES_SPACE_BIN_PERIOD_DAYS.min} to ${FILES_SPACE_BIN_PERIOD_DAYS.max}, and answers the settings saved.`,
  input: filesSpaceSettingsSchema,
  answer: filesSpaceSettingsSchema,
  route: { method: "PUT", path: "/settings/files-spaces" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "files-spaces" }),
});

/**
 * Office action: Rescan, reading the whole Files space again from its storage into the index (spec
 * §2.17, "The index"); answers the Files space.
 */
export const RESCAN_FILES_SPACE_ACTION = officeAction({
  name: "rescan_files_space",
  title: "Rescan a Files space",
  description:
    "Reads the whole Files space again from its storage, so the index shows files written outside The Office, and answers the Files space.",
  input: filesSpaceIdSchema,
  answer: filesSpaceSchema,
  route: { method: "POST", path: "/files-spaces/:id/rescan" },
  area: "filesSpace",
  group: "readFiles",
  offLimitsToTools: false,
  subject: ({ id }) => ({ kind: "files-space", id }),
});

/**
 * What a write does onto a name its folder already holds (spec §2.17, "A name already there"): ask
 * (refused, 409, naming the path, so the user or the Agent chooses), Replace (what is there goes to
 * the bin), Keep both (`name (2).ext`) or Skip.
 */
export const filesSpaceOnClashSchema = z.enum(["ask", "replace", "keep-both", "skip"]);
export type FilesSpaceOnClash = z.infer<typeof filesSpaceOnClashSchema>;

/** A change tag as a read answered it (`changeTag` of an entry), so a write over it is refused when it changed. */
const changeTagSchema = z.string().min(1);

/** The folder a write goes into, by its id; null for the root folder. */
const intoFolderSchema = z.uuid().nullable();

/** A write's answer: the file or folder written, null when it was skipped onto a name already there. */
export const filesSpaceWrittenSchema = z.object({ entry: filesSpaceEntrySchema.nullable() });
export type FilesSpaceWritten = z.infer<typeof filesSpaceWrittenSchema>;

/**
 * A write's refusal the web answers itself: a name already there (409, so it asks Replace, Keep
 * both or Skip), a change since the writer read the file (409, so it reads the file again), and a
 * full storage (507). `path` is the clashing or changed path from the Files space's root.
 */
export const filesSpaceWriteRefusalSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("name-already-there"), message: z.string(), path: z.string() }),
  z.object({ kind: z.literal("changed-since-read"), message: z.string(), path: z.string() }),
  z.object({ kind: z.literal("full"), message: z.string() }),
]);
export type FilesSpaceWriteRefusal = z.infer<typeof filesSpaceWriteRefusalSchema>;

/** A file or folder of a Files space, as a route's path names it. */
export const filesSpaceEntryIdSchema = z.object({ id: z.uuid(), entryId: z.uuid() });
export type FilesSpaceEntryId = z.infer<typeof filesSpaceEntryIdSchema>;

/** Office action: a new folder (spec §2.17, "Folders and files"). */
export const MAKE_FILES_SPACE_FOLDER_ACTION = officeAction({
  name: "make_files_space_folder",
  title: "Make a folder in a Files space",
  description:
    "Makes a new folder in a folder of a Files space (folderId null for its root). A name already there asks unless onClash says keep-both or skip.",
  input: z.object({
    id: z.uuid(),
    folderId: intoFolderSchema,
    name: z.string().min(1),
    onClash: filesSpaceOnClashSchema.default("ask"),
  }),
  answer: filesSpaceWrittenSchema,
  route: { method: "POST", path: "/files-spaces/:id/folders" },
  status: 201,
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ id }) => ({ kind: "files-space", id }),
});

/**
 * Office action: a text file written whole, new or over the file there (a save in the document
 * window too), at most the editable text size. Over a file, its change tag is checked and the
 * earlier copy goes to the bin as a version.
 */
export const WRITE_FILES_SPACE_FILE_ACTION = officeAction({
  name: "write_files_space_file",
  title: "Write a file in a Files space",
  description: `Writes a text file whole into a folder of a Files space (folderId null for its root), at most ${FILES_SPACE_EDITABLE_TEXT_BYTES} bytes. To write over a file, give the change tag you read it with; the earlier copy goes to the bin as a version. Otherwise a name already there asks unless onClash says replace, keep-both or skip.`,
  input: z.object({
    id: z.uuid(),
    folderId: intoFolderSchema,
    name: z.string().min(1),
    content: z
      .string()
      .refine(
        (content) => new TextEncoder().encode(content).length <= FILES_SPACE_EDITABLE_TEXT_BYTES,
        {
          error: `A file written whole is at most ${FILES_SPACE_EDITABLE_TEXT_BYTES} bytes.`,
        },
      ),
    changeTag: changeTagSchema.optional(),
    onClash: filesSpaceOnClashSchema.default("ask"),
  }),
  answer: filesSpaceWrittenSchema,
  route: { method: "POST", path: "/files-spaces/:id/files" },
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ id }) => ({ kind: "files-space", id }),
});

/** What a move or a copy takes beside its entry: where it goes, under what name. */
const transferInputSchema = filesSpaceEntryIdSchema.extend({
  /** The Files space it goes to; its own when left out. */
  toFilesSpaceId: z.uuid().optional(),
  /** The folder it goes into; null for the root. */
  toFolderId: intoFolderSchema,
  /** Its new name; its own when left out. */
  name: z.string().min(1).optional(),
  onClash: filesSpaceOnClashSchema.default("ask"),
  /** Names the `files-space-transfer.progress` events of a long move or copy. */
  transferId: z.uuid().optional(),
});

/**
 * Office action: a move or a rename, within a Files space or to another (spec §2.17, "Moving,
 * renaming and copying"); the file or folder keeps its id.
 */
export const MOVE_IN_FILES_SPACE_ACTION = officeAction({
  name: "move_in_files_space",
  title: "Move or rename in a Files space",
  description:
    "Moves or renames a file or folder, within its Files space or to another; it keeps its id. Give the change tag you read a file with, so a change since is refused. A name already there asks unless onClash says replace, keep-both or skip.",
  input: transferInputSchema.extend({ changeTag: changeTagSchema.optional() }),
  answer: filesSpaceWrittenSchema,
  route: { method: "POST", path: "/files-spaces/:id/entries/:entryId/move" },
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ entryId }) => ({ kind: "files-space-entry", id: entryId }),
});

/** Office action: a copy, within a Files space or to another; the copy has ids of its own. */
export const COPY_IN_FILES_SPACE_ACTION = officeAction({
  name: "copy_in_files_space",
  title: "Copy in a Files space",
  description:
    "Copies a file or folder, within its Files space or to another. A name already there asks unless onClash says replace, keep-both or skip.",
  input: transferInputSchema,
  answer: filesSpaceWrittenSchema,
  route: { method: "POST", path: "/files-spaces/:id/entries/:entryId/copy" },
  status: 201,
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ entryId }) => ({ kind: "files-space-entry", id: entryId }),
});

/** Office action: a delete, into the bin (spec §2.17, "The bin"); answers what is in the bin. */
export const DELETE_IN_FILES_SPACE_ACTION = officeAction({
  name: "delete_in_files_space",
  title: "Delete into a Files space's bin",
  description:
    "Deletes a file or folder into its Files space's bin, where it stays for the Bin period and can be restored. Give the change tag you read a file with, so a change since is refused.",
  input: z.object({
    id: z.uuid(),
    entryId: z.uuid(),
    changeTag: changeTagSchema.optional(),
  }),
  answer: filesSpaceBinItemSchema,
  route: { method: "POST", path: "/files-spaces/:id/bin" },
  status: 201,
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ entryId }) => ({ kind: "files-space-entry", id: entryId }),
});

/**
 * Office action: puts something in the bin back where it was, its missing folders made again;
 * a version of a file is restored over the file at its path now (Restore this version), its change
 * tag checked.
 */
export const RESTORE_FROM_BIN_ACTION = officeAction({
  name: "restore_from_bin",
  title: "Restore from a Files space's bin",
  description:
    "Puts a file or folder in a Files space's bin back where it was, making missing folders again; a version of a file goes back at the file's path now. To restore a version over the file, give onClash replace and the change tag you read the file with. A name already there asks unless onClash says replace, keep-both or skip.",
  input: z.object({
    id: z.uuid(),
    binItemId: z.uuid(),
    changeTag: changeTagSchema.optional(),
    onClash: filesSpaceOnClashSchema.default("ask"),
  }),
  answer: filesSpaceWrittenSchema,
  route: { method: "POST", path: "/files-spaces/:id/bin/:binItemId/restore" },
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ id }) => ({ kind: "files-space", id }),
});

/** Office action: a Files space's name, unique among the Files spaces. */
export const RENAME_FILES_SPACE_ACTION = officeAction({
  name: "rename_files_space",
  title: "Rename a Files space",
  description: "Renames a Files space; no two Files spaces share a name. Answers the Files space.",
  input: z.object({ id: z.uuid(), name: newFilesSpaceSchema.shape.name }),
  answer: filesSpaceSchema,
  route: { method: "PUT", path: "/files-spaces/:id/name" },
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ id }) => ({ kind: "files-space", id }),
});

/**
 * A Project space to set (spec §2.17, "Project space"): a folder that exists, or a new folder named
 * after the Project, made in the folder `newFolderIn`.
 */
export const projectSpaceChoiceSchema = z.union([
  z.strictObject({ filesSpaceId: z.uuid(), folderId: z.uuid() }),
  z.strictObject({ filesSpaceId: z.uuid(), newFolderIn: z.uuid() }),
]);
export type ProjectSpaceChoice = z.infer<typeof projectSpaceChoiceSchema>;

/** A Project's Project space as it is set now; null when none is. */
export const projectSpaceSettingSchema = z.object({
  projectId: z.string().min(1),
  projectSpace: projectSpaceSchema.nullable(),
});
export type ProjectSpaceSetting = z.infer<typeof projectSpaceSettingSchema>;

/**
 * Office action: Save to a Files space (spec §2.1.2, "Save to a Files space"): a file Attachment's
 * file into a folder, as an upload there would, under the Attachment's name; ruled by its target.
 */
export const SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION = officeAction({
  name: "save_attachment_to_files_space",
  title: "Save an Attachment to a Files space",
  description:
    "Saves a file Attachment's file into a folder of a Files space (folderId null for its root), under the Attachment's name. A name already there asks unless onClash says replace, keep-both or skip. A link is refused.",
  input: z.object({
    attachmentId: z.uuid().describe("The id of the file Attachment."),
    id: z.uuid().describe("The id of the Files space."),
    folderId: intoFolderSchema,
    onClash: filesSpaceOnClashSchema.default("ask"),
  }),
  answer: filesSpaceWrittenSchema,
  route: { method: "POST", path: "/attachments/:attachmentId/files-space-saves" },
  status: 201,
  area: "filesSpace",
  group: "writeFiles",
  offLimitsToTools: false,
  subject: ({ id }) => ({ kind: "files-space", id }),
});

/**
 * Office action: sets a Project's Project space, or unsets it with null. Two Projects' spaces never
 * overlap; the setting follows its folder through moves and renames. Answers the setting.
 */
export const SET_PROJECT_SPACE_ACTION = officeAction({
  name: "set_project_space",
  title: "Set a Project's Project space",
  description:
    "Sets a Project's Project space, the folder of a Files space where its own files are looked for and written first: { filesSpaceId, folderId } for a folder that exists, { filesSpaceId, newFolderIn } for a new folder named after the Project, made in that folder, or null to unset it (the folder and its files stay). A folder that is another Project's space, or inside or above it, is refused. Answers the setting.",
  input: z.object({
    projectId: z.string().min(1),
    projectSpace: projectSpaceChoiceSchema.nullable(),
  }),
  answer: projectSpaceSettingSchema,
  route: { method: "PUT", path: "/projects/:projectId/project-space" },
  area: "projectsAndSettings",
  group: "projectSettings",
  offLimitsToTools: true,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/**
 * The Files space's hand-written Office tools, those with no route (spec §2.17, "The Files space's
 * Office tools"), by name, so the modules that offer them name them without importing Files.
 */
export const FILES_SPACE_TOOL_NAMES = {
  listFilesSpaces: "list_files_spaces",
  listFolder: "list_files_space_folder",
  readFile: "read_files_space_file",
  search: "search_files_spaces",
  listBin: "list_files_space_bin",
  copyToWorktree: "copy_to_worktree",
  saveToFilesSpace: "save_to_files_space",
} as const;

/** The Files space's Office actions, each declared above. */
export const FILES_SPACE_OFFICE_ACTIONS = [
  SET_FILES_SPACE_SETTINGS_ACTION,
  RESCAN_FILES_SPACE_ACTION,
  MAKE_FILES_SPACE_FOLDER_ACTION,
  WRITE_FILES_SPACE_FILE_ACTION,
  MOVE_IN_FILES_SPACE_ACTION,
  COPY_IN_FILES_SPACE_ACTION,
  DELETE_IN_FILES_SPACE_ACTION,
  RESTORE_FROM_BIN_ACTION,
  RENAME_FILES_SPACE_ACTION,
  SET_PROJECT_SPACE_ACTION,
  SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION,
] as const;

/**
 * POST /files-spaces/:id/uploads: begins an upload in parts of `FILES_SPACE_UPLOAD_PART_BYTES`
 * into a folder (null for the root). Refused (422) over the Upload size limit, naming it, before
 * any part is sent, and when the name breaks the rule; a name already there asks (409) unless
 * `onClash` answers it, which completing applies again. Skip uploads nothing, so the web leaves the
 * file out rather than begin it.
 */
export const newFilesSpaceUploadSchema = z.object({
  folderId: intoFolderSchema,
  name: z.string().min(1),
  size: z.number().int().nonnegative(),
  onClash: filesSpaceOnClashSchema.exclude(["skip"]).default("ask"),
});
export type NewFilesSpaceUpload = z.infer<typeof newFilesSpaceUploadSchema>;

/**
 * An unfinished upload (spec §2.17, "Writing in parts"): POST …/uploads answers it (201), each
 * PUT …/uploads/:uploadId/parts/:part (the part's bytes as `application/octet-stream`) and GET
 * …/uploads/:uploadId answer it as it is, so a broken upload resumes after `partsReceived`.
 */
export const filesSpaceUploadSchema = z.object({
  id: z.uuid(),
  filesSpaceId: z.uuid(),
  path: z.string(),
  size: z.number().int().nonnegative(),
  partSize: z.number().int().positive(),
  partCount: z.number().int().nonnegative(),
  partsReceived: z.number().int().nonnegative(),
  expiresAt: z.iso.datetime(),
});
export type FilesSpaceUpload = z.infer<typeof filesSpaceUploadSchema>;

/** An upload by its Files space's id and its own, as its routes' paths name it. */
export const filesSpaceUploadIdSchema = z.object({ id: z.uuid(), uploadId: z.uuid() });

/** A part by its number, from 1, as PUT …/uploads/:uploadId/parts/:part names it. */
export const filesSpaceUploadPartSchema = filesSpaceUploadIdSchema.extend({
  part: z.coerce.number().int().positive(),
});

/**
 * POST …/uploads/:uploadId/complete: puts the file in place once every part is there; `onClash`
 * answers a name taken meanwhile, else the begin's answer holds. Answers the file (201), null
 * when skipped.
 */
export const completeFilesSpaceUploadSchema = z.object({
  onClash: filesSpaceOnClashSchema.optional(),
});
export type CompleteFilesSpaceUpload = z.infer<typeof completeFilesSpaceUploadSchema>;

/**
 * POST /files-spaces/:id/bin/deletions (the user's alone, spec §2.17 "Who may do what"): deletes
 * these items of the bin for good; 204.
 */
export const filesSpaceBinDeletionsSchema = z.object({
  binItemIds: z.array(z.uuid()).min(1),
});
export type FilesSpaceBinDeletions = z.infer<typeof filesSpaceBinDeletionsSchema>;

/** The Files space's Notification kinds (spec §2.17, "Notifications"), in `notificationKindSchema`. */
export const FILES_SPACE_NOTIFICATION_KINDS = [
  "office.files-space.unreachable",
  "office.files-space.full",
] as const satisfies readonly NotificationKind[];
export type FilesSpaceNotificationKind = (typeof FILES_SPACE_NOTIFICATION_KINDS)[number];
