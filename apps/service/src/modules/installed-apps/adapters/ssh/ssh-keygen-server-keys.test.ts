import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { serverKeyFiles } from "./server-key-files.js";
import { SshKeygenServerKeys } from "./ssh-keygen-server-keys.js";

const modeOf = async (path: string) => (await stat(path)).mode & 0o777;

describe("SshKeygenServerKeys", () => {
  let officeData: OfficeDataDirectory;

  beforeEach(async () => {
    officeData = new OfficeDataDirectory(await mkdtemp(join(tmpdir(), "office server keys ")));
  });
  afterEach(() => rm(officeData.path, { recursive: true, force: true }));

  it("makes a key only its owner reads, replaces it whole, and removes it", async () => {
    const keys = new SshKeygenServerKeys(officeData);
    const { folder, privateKey } = serverKeyFiles(officeData, "app-1");

    const first = await keys.make("app-1");
    const firstPrivate = await readFile(privateKey, "utf8");
    const second = await keys.make("app-1");

    expect(first.type).toBe("ssh-ed25519");
    expect(second.key).not.toBe(first.key);
    expect(await readFile(privateKey, "utf8")).not.toBe(firstPrivate);
    expect(await readdir(folder)).toEqual(["key"]);
    expect(await modeOf(privateKey)).toBe(0o600);
    expect(await modeOf(folder)).toBe(0o700);
    expect(await modeOf(officeData.folder("server-keys"))).toBe(0o700);

    const operationsKey = await readFile(privateKey, "utf8");
    const fullAccess = await keys.make("app-1", "full-access");
    expect(fullAccess.key).not.toBe(second.key);
    expect(await modeOf(serverKeyFiles(officeData, "app-1", "full-access").privateKey)).toBe(0o600);
    expect(await readFile(privateKey, "utf8")).toBe(operationsKey);
    await keys.removeFullAccess("app-1");
    await keys.removeFullAccess("app-1");
    expect(await readdir(folder)).toEqual(["key"]);

    await keys.remove("app-1");
    await keys.remove("app-1");
    expect(await readdir(officeData.folder("server-keys"))).toEqual([]);
  });
});
