/** A Files space change that breaks the Files space's rules, with every reason. */
export class FilesSpaceRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "FilesSpaceRefused";
  }
}

/** No Files space, or no file or folder in it, by that id. */
export class FilesSpaceNotFound extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FilesSpaceNotFound";
  }

  static filesSpace(id: string): FilesSpaceNotFound {
    return new FilesSpaceNotFound(`There is no Files space "${id}".`);
  }

  static entry(filesSpaceName: string, entryId: string): FilesSpaceNotFound {
    return new FilesSpaceNotFound(`${filesSpaceName} has no file or folder "${entryId}".`);
  }

  /** An unfinished upload that completed, was aborted or was dropped past its time. */
  static upload(filesSpaceName: string, uploadId: string): FilesSpaceNotFound {
    return new FilesSpaceNotFound(
      `${filesSpaceName} has no unfinished upload "${uploadId}"; it completed, was cancelled or was kept past its time. Upload the file again.`,
    );
  }
}

/**
 * A write onto a name its folder already holds, with no answer to it yet (spec §2.17, "A name
 * already there"): the user is asked Replace, Keep both or Skip; an Agent repeats its call saying
 * which.
 */
export class FilesSpaceNameTaken extends FilesSpaceRefused {
  constructor(
    readonly filesSpaceName: string,
    /** The path already there. */
    readonly path: string,
  ) {
    super([
      `${path} is already in ${filesSpaceName}. Say whether to Replace it (it goes to the bin), Keep both, or Skip.`,
    ]);
    this.name = "FilesSpaceNameTaken";
  }
}

/** A path that goes on below a file, where a folder is needed. */
export class FilesSpaceFileInTheWay extends FilesSpaceRefused {
  constructor(filesSpaceName: string, path: string) {
    super([`${path} in ${filesSpaceName} is a file, not a folder.`]);
    this.name = "FilesSpaceFileInTheWay";
  }
}

/**
 * A write over a file that changed since the writer read it (spec §2.17, "Two writers on one
 * file"), in the spec's words.
 */
export class FilesSpaceChangedSinceRead extends FilesSpaceRefused {
  constructor(
    readonly filesSpaceName: string,
    readonly path: string,
    readonly modifiedAt: Date | null,
  ) {
    super([
      `Not done: ${path} in ${filesSpaceName} changed since you read it (modified ${modifiedAt?.toISOString() ?? "at a time its storage doesn't keep"}). Read it again, then repeat the call with its new change tag.`,
    ]);
    this.name = "FilesSpaceChangedSinceRead";
  }
}

/**
 * A write, or a change of the Files space, while it is being copied to its new storage (spec
 * §2.17, "The copy"), in the spec's words.
 */
export class FilesSpaceBeingCopied extends FilesSpaceRefused {
  constructor(
    readonly filesSpaceName: string,
    readonly filesDone: number,
    readonly filesTotal: number,
  ) {
    super([
      `Not done: ${filesSpaceName} is being copied to its new storage (${filesDone} of ${filesTotal} files). Try again once the copy ends.`,
    ]);
    this.name = "FilesSpaceBeingCopied";
  }
}

/** A write the storage refused as full (spec §2.17, "A full storage"), naming the Files space. */
export class FilesSpaceFull extends FilesSpaceRefused {
  constructor(
    readonly filesSpaceName: string,
    storageMessage: string,
  ) {
    super([
      `Not done: ${filesSpaceName} is full; its storage refused the write (${storageMessage}).`,
    ]);
    this.name = "FilesSpaceFull";
  }
}

/** A file over the Upload size limit (spec §2.17, "Upload size limit"). */
export class FilesSpaceFileTooLarge extends FilesSpaceRefused {
  constructor(reason: string) {
    super([reason]);
    this.name = "FilesSpaceFileTooLarge";
  }
}

/** A path below a kept folder that can't be, in words that name no more than the path given. */
export class KeptPathRefused extends FilesSpaceRefused {
  constructor(reasons: readonly string[]) {
    super(reasons);
    this.name = "KeptPathRefused";
  }
}

/** A read of more of a file than one call may take. */
export class KeptReadTooLong extends FilesSpaceRefused {
  constructor(readonly limit: number) {
    super([`One read takes at most ${limit} bytes of a file.`]);
    this.name = "KeptReadTooLong";
  }
}
