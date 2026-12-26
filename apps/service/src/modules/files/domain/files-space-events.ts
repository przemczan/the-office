import { DomainEvent } from "../../../platform/events/domain-event.js";
import type {
  AskedBy,
  CredentialField,
  FilesSpaceAuthor,
  StorageKind,
} from "./files-space-records.js";

/** Who made a change and, for an Agent's, the work it was made for (spec §5.3, "Domain events"). */
export interface MadeBy {
  readonly author: FilesSpaceAuthor;
  /** Null for a user's own change. */
  readonly askedBy: AskedBy | null;
  /**
   * The Thread whose session made an Agent's change, so Work can tell a Stage run's changes apart
   * (spec §2.17, "Changes on the work's History"); undefined for a user's own change.
   */
  readonly threadId?: string;
}

/** A user added a Files space; its connection check and first full read passed. */
export class FilesSpaceAdded extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/** A user removed a Files space: The Office forgot it, and its files stay in the storage. */
export class FilesSpaceRemoved extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/**
 * A user changed a Files space's credentials or sign-in settings, its place staying; each credential
 * comes only as set, never its value (spec §2.17, "Storage credentials").
 */
export class FilesSpaceSignInChanged extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
    readonly credentialsSet: readonly CredentialField[],
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/**
 * A user changed a Files space's storage or root folder (spec §2.17, "Changing a Files space's
 * storage"): it uses the new place now, switched at once or once its copy was checked.
 */
export class FilesSpaceStorageChanged extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
    readonly storageKind: StorageKind,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/** A Files space's copy to a new storage started (spec §2.17, "The copy"): it is read-only now. */
export class FilesSpaceCopyStarted extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly copyId: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/** How far a Files space's copy to a new storage has gone: files and bytes done of the whole. */
export class FilesSpaceCopyProgressed extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly copyId: string,
    readonly files: { readonly done: number; readonly total: number },
    readonly bytes: { readonly done: number; readonly total: number },
  ) {
    super();
  }
}

/**
 * A Files space's copy to a new storage ended without switching, failed or cancelled: it stays on
 * its old place, writable again, and the partial copy is removed.
 */
export class FilesSpaceCopyEnded extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly copyId: string,
    readonly end: "failed" | "cancelled",
    /** The storage's error, its credentials hidden; "Cancelled by you." when cancelled. */
    readonly error: string,
  ) {
    super();
  }
}

/** A call to its storage failed as unreachable or not allowed: the Files space is Unreachable. */
export class FilesSpaceBecameUnreachable extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
    /** The storage's error, its credentials hidden. */
    readonly error: string,
    readonly since: Date,
  ) {
    super();
  }
}

/** A call to an Unreachable Files space's storage succeeded, which clears Unreachable. */
export class FilesSpaceReachableAgain extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
  ) {
    super();
  }
}

/** A Files space was read again whole (Rescan); a Rescan isn't a change its History records. */
export class FilesSpaceRescanned extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/** A folder's entries in the index changed as it was read from the storage. */
export class FilesSpaceFolderChanged extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    /** The folder's entry id. */
    readonly folderId: string,
  ) {
    super();
  }
}

/** The Upload size limit or the Bin period changed. */
export class FilesSpaceSettingsChanged extends DomainEvent {
  constructor(readonly madeBy: MadeBy) {
    super();
  }
}

/**
 * A change The Office made in a Files space (spec §2.17, "A Files space's History"): each kind below
 * is one, carrying who made it and who asked, with the entry and paths it changed at the time.
 */
export abstract class FilesSpaceChangeMade extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/** A file was uploaded, by a user's upload in parts or an Agent's save. */
export class FilesSpaceFileUploaded extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly path: string,
    /** Whether it replaced the file there, which went to the bin as a version. */
    readonly replaced: boolean,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** A file was written whole, new or over the file there (a save in the document window too). */
export class FilesSpaceFileWritten extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly path: string,
    readonly replaced: boolean,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** A new folder was made. */
export class FilesSpaceFolderMade extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly path: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** A file or folder moved, within its Files space or to another, keeping its id. */
export class FilesSpaceEntryMoved extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly fromPath: string,
    readonly toFilesSpaceId: string,
    readonly toPath: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** A file or folder was renamed in its folder, keeping its id. */
export class FilesSpaceEntryRenamed extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly fromPath: string,
    readonly toPath: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** A file or folder was copied, within its Files space or to another; the copy has an id of its own. */
export class FilesSpaceEntryCopied extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly fromEntryId: string,
    readonly fromPath: string,
    readonly toFilesSpaceId: string,
    readonly entryId: string,
    readonly toPath: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** How far a long move or copy has gone, by the id its start was given; no change of its own. */
export class FilesSpaceTransferProgressed extends DomainEvent {
  constructor(
    readonly transferId: string,
    /** The Files space it moves or copies from. */
    readonly filesSpaceId: string,
    readonly files: { readonly done: number; readonly total: number },
    readonly bytes: { readonly done: number; readonly total: number },
  ) {
    super();
  }
}

/** A file or folder was deleted into the bin, keeping its id there. */
export class FilesSpaceEntryDeletedToBin extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly path: string,
    readonly binItemId: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** Something in the bin was put back where it was (Restore this version too), under its id. */
export class FilesSpaceEntryRestored extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly path: string,
    readonly binItemId: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** Something in the bin was deleted for good, by a user or the Bin period. */
export class FilesSpaceEntryDeletedForGood extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly entryId: string,
    readonly wasAt: string,
    readonly binItemId: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** A user emptied the bin: everything in it is deleted for good. */
export class FilesSpaceBinEmptied extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly binItemIds: readonly string[],
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/** The Files space was renamed. */
export class FilesSpaceRenamed extends FilesSpaceChangeMade {
  constructor(
    filesSpaceId: string,
    readonly from: string,
    readonly name: string,
    madeBy: MadeBy,
  ) {
    super(filesSpaceId, madeBy);
  }
}

/**
 * A write was refused as full by the storage (spec §2.17, "A full storage"): no change was made, so
 * no History records it; Notifications raises `office.files-space.full` from it.
 */
export class FilesSpaceRefusedAsFull extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly name: string,
    readonly path: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/**
 * A write to the Files space's storage succeeded (spec §2.17, "A full storage"): published by the
 * write gate after each one, so Notifications handles `office.files-space.full`; no change of its
 * own, so no History records it.
 */
export class FilesSpaceWriteSucceeded extends DomainEvent {
  constructor(readonly filesSpaceId: string) {
    super();
  }
}

/** A Project's Project space was set to a folder of a Files space, or to another folder. */
export class ProjectSpaceSet extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly filesSpaceId: string,
    readonly folderEntryId: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/**
 * A Project's Project space was unset, by a user or an Agent, or as its Files space was removed; the
 * folder and its files stay.
 */
export class ProjectSpaceUnset extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly filesSpaceId: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}

/** The tools' folder was set on a folder of a Files space, or on another one than before. */
export class ToolsFolderSet extends DomainEvent {
  constructor(
    readonly filesSpaceId: string,
    readonly folderId: string,
    readonly madeBy: MadeBy,
  ) {
    super();
  }
}
