import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { StorageUnderTest } from "../../ports/files-space-storage.contract.js";
import { LocalDiskStorage, type LocalDiskStorageOptions } from "./local-disk-storage.js";

/** A local disk storage on a new temporary folder, its root resolved as the adapters open it. */
export async function temporaryLocalDisk(
  options: LocalDiskStorageOptions = {},
): Promise<StorageUnderTest & { readonly storage: LocalDiskStorage; readonly root: string }> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "office-local-disk-")));
  return {
    root,
    storage: new LocalDiskStorage(root, options),
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
