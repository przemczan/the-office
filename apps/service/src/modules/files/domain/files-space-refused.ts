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
}
