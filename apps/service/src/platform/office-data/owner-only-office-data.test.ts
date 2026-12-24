import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isOwnerOnly } from "../os/owner-only.fixtures.js";
import { OfficeDataDirectory } from "./office-data-directory.js";
import { OwnerOnlyOfficeData } from "./owner-only-office-data.js";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "office-owner-only-data-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("OwnerOnlyOfficeData", () => {
  it("makes the engines', sessions' and Server keys' folders owner-only, made when missing", async () => {
    const officeData = new OfficeDataDirectory(root);
    await mkdir(officeData.folder("engines"), { mode: 0o755 });

    await new OwnerOnlyOfficeData(officeData).restrict();

    expect(await isOwnerOnly(officeData.folder("engines"))).toBe(true);
    expect(await isOwnerOnly(officeData.folder("sessions"))).toBe(true);
    expect(await isOwnerOnly(officeData.folder("server-keys"))).toBe(true);
  });

  it("restricts the telemetry setting an earlier start saved, again on every start", async () => {
    const file = join(root, "telemetry.json");
    await writeFile(file, "{}", { mode: 0o644 });
    const ownerOnly = new OwnerOnlyOfficeData(new OfficeDataDirectory(root));

    await ownerOnly.restrict();
    await ownerOnly.restrict();

    expect(await isOwnerOnly(file)).toBe(true);
  });
});
