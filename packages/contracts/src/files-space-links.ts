import { z } from "zod";

// A Files space's files and folders as other records link them (spec §2.17, "Linking files and
// folders"): the entry, what a link shows, and a link's address. Apart from `files-spaces.ts`, which
// reaches `work.ts` through `projects.ts`, so `work.ts` reads them with no import cycle.

/** The changes a Files space's History records (spec §2.17, "A Files space's History"). */
export const FILES_SPACE_CHANGES = [
  "upload",
  "write",
  "new-folder",
  "move",
  "rename",
  "copy",
  "delete",
  "restore",
  "delete-for-good",
  "bin-emptied",
  "storage-changed",
] as const;
export const filesSpaceChangeSchema = z.enum(FILES_SPACE_CHANGES);
export type FilesSpaceChange = z.infer<typeof filesSpaceChangeSchema>;

/** Unreachable (spec §2.17, "Connection check"): the storage's error, its credentials hidden. */
export const filesSpaceUnreachableSchema = z.object({
  error: z.string(),
  since: z.iso.datetime(),
});
export type FilesSpaceUnreachable = z.infer<typeof filesSpaceUnreachableSchema>;

export const filesSpaceEntryKindSchema = z.enum(["file", "folder"]);
export type FilesSpaceEntryKind = z.infer<typeof filesSpaceEntryKindSchema>;

/**
 * How a name written outside The Office breaks the name rule (spec §2.17, "Names"): it shows with
 * a warning, and is renamed before it can be moved or copied.
 */
export const filesSpaceNameProblemSchema = z.enum([
  "forbidden-character",
  "control-character",
  "ends-in-space-or-period",
  "reserved-name",
  "name-too-long",
  "path-too-long",
  "not-utf-8",
  "same-name-but-case",
]);
export type FilesSpaceNameProblem = z.infer<typeof filesSpaceNameProblemSchema>;

/**
 * A file or folder of the index (spec §2.17, "The index"). A Files space's root folder is an entry
 * too, with an empty name and path, so a folder is always named by its entry's id.
 */
export const filesSpaceEntrySchema = z.object({
  id: z.uuid(),
  filesSpaceId: z.uuid(),
  name: z.string(),
  /** From the Files space's root, `/`-separated, without a leading `/`. */
  path: z.string(),
  kind: filesSpaceEntryKindSchema,
  /** In bytes; 0 for a folder. */
  size: z.number().int().nonnegative(),
  /** Null where the storage keeps none, such as an S3 folder with no marker. */
  modifiedAt: z.iso.datetime().nullable(),
  /** What tells The Office a file changed (an S3 ETag, or a size and modified time); null for a folder. */
  changeTag: z.string().nullable(),
  /** Null for a folder. */
  mediaType: z.string().nullable(),
  /** Whether a file is a text file, judged as an Attachment is; null for a folder. */
  text: z.boolean().nullable(),
  nameProblems: z.array(filesSpaceNameProblemSchema),
  /** How many files and folders a folder holds; null for a file. */
  itemCount: z.number().int().nonnegative().nullable(),
});
export type FilesSpaceEntry = z.infer<typeof filesSpaceEntrySchema>;

/**
 * What a link shows (spec §2.17, "What a link shows"). `name` on Deleted and Gone is the last one
 * The Office knew, null when it knows none.
 */
export const filesSpaceLinkStateSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("there"),
    filesSpaceName: z.string(),
    entry: filesSpaceEntrySchema,
  }),
  z.object({
    state: z.literal("in-bin"),
    filesSpaceName: z.string(),
    kind: filesSpaceEntryKindSchema,
    name: z.string(),
    wasAt: z.string(),
    deleteForGoodAt: z.iso.datetime(),
  }),
  z.object({ state: z.literal("deleted"), name: z.string().nullable() }),
  z.object({ state: z.literal("gone"), name: z.string().nullable() }),
  z.object({ state: z.literal("files-space-removed") }),
  z.object({
    state: z.literal("unreachable"),
    filesSpaceName: z.string(),
    unreachable: filesSpaceUnreachableSchema,
  }),
]);
export type FilesSpaceLinkState = z.infer<typeof filesSpaceLinkStateSchema>;

/** A link's state, by its address. */
export const filesSpaceLinkSchema = z.object({
  filesSpaceId: z.uuid(),
  entryId: z.uuid(),
  link: filesSpaceLinkStateSchema,
});
export type FilesSpaceLink = z.infer<typeof filesSpaceLinkSchema>;

/** Each link asked for, in the order asked. */
export const filesSpaceLinkListSchema = z.array(filesSpaceLinkSchema);
export type FilesSpaceLinkList = z.infer<typeof filesSpaceLinkListSchema>;

/** A file or folder of a Files space by its address: the Files space's id and the entry's. */
export const filesSpaceAddressSchema = z.object({ filesSpaceId: z.uuid(), entryId: z.uuid() });
export type FilesSpaceAddress = z.infer<typeof filesSpaceAddressSchema>;

/**
 * Where an Attach a copy came from (spec §2.1.2, "Attach a copy"): the Files space and the path at
 * that time, kept with no live link back.
 */
export const filesSpaceCopyOriginSchema = z.object({
  filesSpaceId: z.uuid(),
  filesSpaceName: z.string(),
  path: z.string(),
});
export type FilesSpaceCopyOrigin = z.infer<typeof filesSpaceCopyOriginSchema>;

/** The most files and folders one Attach links or copies at once. */
export const FILES_SPACE_ATTACH_LIMIT = 100;

/**
 * POST /{ideas,initiatives,tasks}/:id/attachments/files-space-links and …/files-space-copies: the
 * files and folders picked, each attached once; a copy takes files alone.
 */
export const newFilesSpaceAttachmentsSchema = z.object({
  entries: z.array(filesSpaceAddressSchema).min(1).max(FILES_SPACE_ATTACH_LIMIT),
});
export type NewFilesSpaceAttachments = z.infer<typeof newFilesSpaceAttachmentsSchema>;
