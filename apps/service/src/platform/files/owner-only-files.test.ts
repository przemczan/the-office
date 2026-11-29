import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isOwnerOnly } from "../os/owner-only.fixtures.js";
import {
  ownerOnlyFolder,
  replaceOwnerOnlyFile,
  restrictExistingToOwner,
  writeOwnerOnlyFile,
} from "./owner-only-files.js";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "office-owner-only-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("owner-only files", () => {
  it("makes a missing folder the owner's alone, and keeps it so when made again", async () => {
    const folder = join(root, "engines", "work");

    await expect(ownerOnlyFolder(folder)).resolves.toBe(folder);
    await ownerOnlyFolder(folder);

    expect(await isOwnerOnly(folder)).toBe(true);
  });

  it("writes a file the owner's alone, over one anyone could read", async () => {
    const file = join(root, "settings.json");
    await writeFile(file, "old", { mode: 0o644 });

    await writeOwnerOnlyFile(file, "new");

    expect(await isOwnerOnly(file)).toBe(true);
    await expect(readFile(file, "utf8")).resolves.toBe("new");
  });

  it("refuses with wx a file already there", async () => {
    const file = join(root, "channel.json");
    await writeOwnerOnlyFile(file, "first", "wx");

    await expect(writeOwnerOnlyFile(file, "second", "wx")).rejects.toMatchObject({
      code: "EEXIST",
    });
    await expect(readFile(file, "utf8")).resolves.toBe("first");
  });

  it("replaces a file whole, leaving nothing beside it", async () => {
    const file = join(root, ".credentials.json");
    await writeFile(file, "old");

    await replaceOwnerOnlyFile(file, "new");

    expect(await isOwnerOnly(file)).toBe(true);
    await expect(readFile(file, "utf8")).resolves.toBe("new");
    expect(await readdir(root)).toEqual([".credentials.json"]);
  });

  it("restricts what an earlier start left, and passes over what is missing", async () => {
    const file = join(root, "telemetry.json");
    await writeFile(file, "{}", { mode: 0o644 });

    await restrictExistingToOwner(file, "file");
    await restrictExistingToOwner(join(root, "missing.json"), "file");

    expect(await isOwnerOnly(file)).toBe(true);
    expect(await readdir(root)).toEqual(["telemetry.json"]);
  });
});
