import { stat } from "node:fs/promises";

/** Whether only the user the tests run as may read the file or folder: no group or other bits. */
export async function isOwnerOnly(path: string): Promise<boolean> {
  return ((await stat(path)).mode & 0o077) === 0;
}
