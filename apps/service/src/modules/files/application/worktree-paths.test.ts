import { mkdir, mkdtemp, open, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { refusedUnlessOpenedAt } from "./worktree-paths.js";

let folder: string;

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "office-worktree-paths-")));
  await mkdir(join(folder, "worktree"));
  await mkdir(join(folder, "outside"));
  await writeFile(join(folder, "outside", "secret.txt"), "secret");
  await writeFile(join(folder, "worktree", "notes.txt"), "notes");
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe("refusedUnlessOpenedAt", () => {
  it("passes a file opened at the path checked", async () => {
    const path = join(folder, "worktree", "notes.txt");
    const handle = await open(path, "r");
    try {
      await expect(refusedUnlessOpenedAt(handle, path, "notes.txt")).resolves.toBeUndefined();
    } finally {
      await handle.close();
    }
  });

  it("refuses, closing it, a file a folder swapped for a link led the open to", async () => {
    // As a folder on the way would be after the check: the open follows it out of the worktree.
    await symlink(join(folder, "outside"), join(folder, "worktree", "away"));
    const checked = join(folder, "worktree", "away", "secret.txt");
    const handle = await open(checked, "r");

    await expect(refusedUnlessOpenedAt(handle, checked, "away/secret.txt")).rejects.toThrow(
      FilesSpaceRefused,
    );
    await expect(handle.stat()).rejects.toMatchObject({ code: "EBADF" });
  });
});
