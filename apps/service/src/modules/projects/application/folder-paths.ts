import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

/** Whether `path` is inside `folder`, not `folder` itself; both real paths. */
export function isInside(folder: string, path: string): boolean {
  const inner = relative(folder, path);
  return inner !== "" && inner.split(sep)[0] !== ".." && !isAbsolute(inner);
}

/** The folder's path with its links resolved, as git lists worktrees; as given when it is gone. */
export async function realPathOf(path: string): Promise<string> {
  return realpath(path).catch(() => resolve(path));
}
