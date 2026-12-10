import { StorageFailure } from "../../domain/storage-failure.js";

/**
 * A Files space's keys in its bucket (spec §2.17, "S3-compatible providers"): the root folder is a
 * key prefix, and a path from the root is the prefix plus the path. A path with `..`, `.` or an
 * empty name, or an absolute one, is refused, so no key is ever made outside the prefix.
 */
export class S3Keys {
  /** The root prefix with its trailing `/`, or empty for the whole bucket. */
  private readonly root: string;

  constructor(rootPrefix: string) {
    const trimmed = rootPrefix.replace(/^\/+|\/+$/gu, "");
    if (trimmed !== "") checkedNames(trimmed);
    this.root = trimmed === "" ? "" : `${trimmed}/`;
  }

  /** A file's key, or a folder's key without its trailing `/`; the root's is empty. */
  keyOf(path: string): string {
    if (path === "") return this.root.slice(0, -1);
    return `${this.root}${checkedNames(path).join("/")}`;
  }

  /** The prefix every key in a folder starts with, its marker's key too. */
  folderPrefixOf(path: string): string {
    return path === "" ? this.root : `${this.keyOf(path)}/`;
  }
}

/** A path's names, refused as a whole when one of them could reach outside the root. */
function checkedNames(path: string): string[] {
  const names = path.split("/");
  const outside = names.find((name) => name === "" || name === "." || name === "..");
  if (outside !== undefined) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `"${path}" isn't a path inside the Files space: it ${outside === "" ? "starts or ends with / or has an empty name" : `names "${outside}"`}.`,
    );
  }
  return names;
}
