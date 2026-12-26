import type { EntryKind } from "../domain/files-space-records.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { pathRefusals } from "../domain/names.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { listWhole } from "./files-space-index.js";
import { childPath } from "./files-space-writes.js";

// A folder going whole from one Files space to another (spec §2.17, "The storage port").

/** One file or folder below a folder, by its path from it. */
export interface ItemBelow {
  readonly path: string;
  readonly kind: EntryKind;
  readonly size: number;
  readonly modifiedAt: Date | null;
}

/** Every file and folder below a folder, each folder before what it holds. */
export async function itemsBelow(
  storage: FilesSpaceStorage,
  folderPath: string,
): Promise<ItemBelow[]> {
  const items: ItemBelow[] = [];
  const folders = [""];
  for (let next = folders.shift(); next !== undefined; next = folders.shift()) {
    for (const { name, kind, size, modifiedAt } of await listWhole(
      storage,
      next === "" ? folderPath : childPath(folderPath, next),
    )) {
      const path = childPath(next, name);
      items.push({ path, kind, size, modifiedAt });
      if (kind === "folder") folders.push(path);
    }
  }
  return items;
}

/** Refuses when a path below the folder would break the name rule where it lands. */
export function refuseBadNamesBelow(below: readonly ItemBelow[], landingPath: string): void {
  const refusals = below.flatMap((item) =>
    pathRefusals(childPath(landingPath, item.path)).map((refusal) => `${item.path}: ${refusal}`),
  );
  if (refusals.length > 0) throw new FilesSpaceRefused(refusals);
}

/** Copies all that is below a folder into the folder made for it; what it made stays on a failure. */
export async function copyItems(
  fromPath: string,
  target: FilesSpaceStorage,
  toPath: string,
  below: readonly ItemBelow[],
  copyFile: (fromPath: string, toPath: string, size: number) => Promise<void>,
): Promise<void> {
  for (const item of below) {
    const itemTo = childPath(toPath, item.path);
    if (item.kind === "folder") await target.makeFolder(itemTo);
    else await copyFile(childPath(fromPath, item.path), itemTo, item.size);
  }
}
