import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { moveWhenFree } from "./move-when-free.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-move-when-free-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe("moveWhenFree", () => {
  it("renames the folder", async () => {
    await mkdir(join(folder, "from"));

    await moveWhenFree(join(folder, "from"), join(folder, "to"));

    expect(await readdir(folder)).toEqual(["to"]);
  });
});
