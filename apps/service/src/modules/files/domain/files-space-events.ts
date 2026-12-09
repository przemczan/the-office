import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { AskedBy, FilesSpaceAuthor } from "./files-space-records.js";

/** Who made a change and, for an Agent's, the work it was made for (spec §5.3, "Domain events"). */
export interface MadeBy {
  readonly author: FilesSpaceAuthor;
  /** Null for a user's own change. */
  readonly askedBy: AskedBy | null;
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
