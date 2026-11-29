import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { currentOperatingSystem } from "./current-operating-system.js";
import { isOwnerOnly } from "./owner-only.fixtures.js";
import {
  isOwnerOnlyAccessList,
  restrictToWindowsOwner,
  windowsUser,
} from "./windows-owner-only.js";

const PATH = "C:\\Users\\ada\\AppData\\Local\\the-office\\engines";
const USER = "OFFICE-PC\\ada";
const DONE = "Successfully processed 1 files; Failed processing 0 files";

const listing = (...entries: string[]) =>
  `${PATH} ${entries.join(`\r\n${" ".repeat(PATH.length + 1)}`)}\r\n\r\n${DONE}\r\n`;

describe("isOwnerOnlyAccessList", () => {
  it("is a folder's one entry for the user, handed down", () => {
    expect(isOwnerOnlyAccessList(listing(`${USER}:(OI)(CI)(F)`), PATH, USER, "folder")).toBe(true);
    expect(isOwnerOnlyAccessList(listing("office-pc\\ADA:(OI)(CI)(F)"), PATH, USER, "folder")).toBe(
      true,
    );
  });

  it("is not a list that SYSTEM or Administrators are on as well", () => {
    expect(
      isOwnerOnlyAccessList(
        listing("NT AUTHORITY\\SYSTEM:(OI)(CI)(F)", `${USER}:(OI)(CI)(F)`),
        PATH,
        USER,
        "folder",
      ),
    ).toBe(false);
  });

  it("is not the user's entry inherited, or one less than full control", () => {
    expect(isOwnerOnlyAccessList(listing(`${USER}:(I)(OI)(CI)(F)`), PATH, USER, "folder")).toBe(
      false,
    );
    expect(isOwnerOnlyAccessList(listing(`${USER}:(OI)(CI)(RX)`), PATH, USER, "folder")).toBe(
      false,
    );
  });

  it("is a file's entry without what a folder hands down", () => {
    expect(isOwnerOnlyAccessList(listing(`${USER}:(F)`), PATH, USER, "file")).toBe(true);
    expect(isOwnerOnlyAccessList(listing(`${USER}:(F)`), PATH, USER, "folder")).toBe(false);
  });
});

describe("windowsUser", () => {
  it("names the account with its domain, or bare without one", () => {
    expect(windowsUser({ USERDOMAIN: "OFFICE-PC", USERNAME: "ada" })).toBe(USER);
    expect(windowsUser({ USERNAME: "ada" })).toBe("ada");
  });
});

describe.runIf(currentOperatingSystem().name === "Windows")("restrictToWindowsOwner", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "office-windows-acl-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("leaves a folder the user's alone, and what it holds since too", async () => {
    const folder = join(root, "sessions");
    await mkdir(folder);

    await restrictToWindowsOwner(process.env, folder, "folder");
    await restrictToWindowsOwner(process.env, folder, "folder");
    await writeFile(join(folder, "later.json"), "{}");

    expect(await isOwnerOnly(folder)).toBe(true);
    const { stdout } = await promisify(execFile)("icacls", [join(folder, "later.json")]);
    const user = windowsUser(process.env).toUpperCase();
    const entries = stdout.split(/\r?\n/).filter((line) => line.includes(":("));
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((line) => line.toUpperCase().includes(`${user}:(I)(F)`))).toBe(true);
  });

  it("takes SYSTEM and Administrators off a file's list", async () => {
    const file = join(root, ".link-key");
    await writeFile(file, "");

    await restrictToWindowsOwner(process.env, file, "file");

    expect(await isOwnerOnly(file)).toBe(true);
  });
});
