import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { TaskWorktrees } from "../../../projects/index.js";
import { ConnectedDeviceRefused } from "../../domain/connected-device-refused.js";
import { WorktreeScreenCaptureFiles } from "./worktree-screen-capture-files.js";

const TASK = { projectId: "shop", taskId: "task-1" };
let folder: string;
let worktree: string;
let outside: string;
let files: WorktreeScreenCaptureFiles;

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "screen-captures-")));
  worktree = join(folder, "worktree");
  outside = join(folder, "outside");
  await mkdir(worktree);
  await mkdir(outside);
  files = new WorktreeScreenCaptureFiles({
    find: () => Promise.resolve({ path: worktree, screenshotsFolder: ".office/screenshots" }),
  } as unknown as TaskWorktrees);
});

afterEach(() => rm(folder, { recursive: true, force: true }));

it("saves over a file of the same name, and leaves nothing else", async () => {
  await files.save(TASK, "home.png", Buffer.from("old"));
  expect(await files.save(TASK, "home.png", Buffer.from("new"))).toBe(
    ".office/screenshots/home.png",
  );
  const saved = join(worktree, ".office/screenshots");
  expect(await readdir(saved)).toEqual(["home.png"]);
  expect(await readFile(join(saved, "home.png"), "utf8")).toBe("new");
});

it.each([".office", ".office/screenshots"])("refuses %s as a symbolic link", async (link) => {
  await mkdir(join(worktree, link, ".."), { recursive: true });
  await symlink(outside, join(worktree, link));

  await expect(files.save(TASK, "home.png", Buffer.from("x"))).rejects.toThrow(
    ConnectedDeviceRefused,
  );
  expect(await readdir(outside)).toEqual([]);
});

it("replaces a symbolic link of the file's name rather than following it", async () => {
  await mkdir(join(worktree, ".office/screenshots"), { recursive: true });
  await symlink(join(outside, "target"), join(worktree, ".office/screenshots/home.png"));

  await files.save(TASK, "home.png", Buffer.from("x"));

  expect(await readdir(outside)).toEqual([]);
});
