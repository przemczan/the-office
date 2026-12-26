// The words of the Files space's records (spec §2.17), as its tables keep them. Kept as text with
// no CHECK, so a later value needs no contracting migration (spec §5.3, "The Files space's first
// migrations").

export type StorageKind = "local-disk" | "s3-compatible" | "smb";

/** A storage's plain settings, by kind; its root folder and credentials are kept apart. */
export type StorageSettings =
  | { readonly kind: "local-disk" }
  | {
      readonly kind: "s3-compatible";
      readonly endpoint: string | null;
      readonly region: string;
      readonly bucket: string;
      readonly pathStyle: boolean;
      readonly accessKeyId: string;
    }
  | {
      readonly kind: "smb";
      readonly server: string;
      readonly share: string;
      readonly domain: string;
      readonly userName: string;
    };

export type CredentialField = "secretAccessKey" | "password";

/** A credential's place: the storage in use, or the new one a copy goes to. */
export type CredentialPlace = "current" | "new";

export type EntryKind = "file" | "folder";

/** How a name written outside The Office breaks the name rule (spec §2.17, "Names"). */
export type NameProblem =
  | "forbidden-character"
  | "control-character"
  | "ends-in-space-or-period"
  | "reserved-name"
  | "name-too-long"
  | "path-too-long"
  | "not-utf-8"
  | "same-name-but-case";

/** Why something is in the bin: deleted, or replaced by a write (one of a file's versions). */
export type BinReason = "deleted" | "replaced";

/** What an upload does onto a name its folder already holds (spec §2.17, "A name already there"). */
export type OnClash = "ask" | "replace" | "keep-both" | "skip";

/** The answer to a name already there, once it is given. */
export type ClashChoice = Exclude<OnClash, "ask">;

/** The changes a Files space's History records (spec §2.17, "A Files space's History"). */
export type HistoryChange =
  | "upload"
  | "write"
  | "new-folder"
  | "move"
  | "rename"
  | "copy"
  | "delete"
  | "restore"
  | "delete-for-good"
  | "bin-emptied"
  | "storage-changed";

export type CopyState = "copying" | "switched" | "failed" | "cancelled";

/**
 * Who made a change: a user, a person by their Role's key with the user who asked and the user
 * who allowed a held call, as a record's History names them, or The Office itself (the Bin period's
 * deletes), for a tool of the Tool shelf where it names one.
 */
export type FilesSpaceAuthor =
  | { readonly kind: "user"; readonly user: UserMention }
  | {
      readonly kind: "office";
      /** The tool of the Tool shelf it did it for; a release before tools kept files reads The Office. */
      readonly tool?: ToolMention;
    }
  | {
      readonly kind: "person";
      readonly roleKey: string;
      readonly askedBy?: UserMention;
      readonly allowedBy?: UserMention;
    };

/** A tool of the Tool shelf, with its name as it was then. */
export interface ToolMention {
  readonly id: string;
  readonly name: string;
}

export interface UserMention {
  readonly userId: string;
  readonly name: string;
}

/** The work an Agent's change was made for, by its id: Work's and Conversations' records. */
export interface AskedBy {
  readonly kind: "task" | "initiative" | "chat";
  readonly id: string;
}
