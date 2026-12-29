import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkstationAndroidEmulators } from "./workstation-android-emulators.js";
import { processStartedAt } from "./workstation-itself.js";

let root: string;
let folder: string;
const children: ChildProcess[] = [];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "office-emulators-"));
  folder = join(root, "emulators");
});

afterEach(async () => {
  vi.restoreAllMocks();
  for (const child of children.splice(0)) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const gone = once(child, "exit");
    child.kill("SIGKILL");
    await gone;
  }
  await rm(root, { recursive: true, force: true });
});

const sweep = () =>
  new WorkstationAndroidEmulators(
    { folder, officePort: 4310, officeInContainer: false, namedSdkFolders: [] },
    { now: () => new Date() },
  ).sweep();

async function running(): Promise<{ child: ChildProcess; pid: number; startedAt: string }> {
  const child = spawn("sleep", ["60"], { stdio: "ignore" });
  children.push(child);
  await once(child, "spawn");
  const { pid } = child;
  const startedAt = pid === undefined ? undefined : await processStartedAt(pid);
  if (pid === undefined || startedAt === undefined) throw new Error("The child didn't start.");
  return { child, pid, startedAt };
}

async function recorded(text: string): Promise<void> {
  await mkdir(join(folder, "emulator-1"), { recursive: true });
  await writeFile(join(folder, "emulator-1", "process.json"), text);
}

describe("sweeping the emulators an earlier run left", () => {
  it("ends the recorded process and deletes its folder", async () => {
    const { child, pid, startedAt } = await running();
    await recorded(JSON.stringify({ pid, startedAt }));
    const exited = once(child, "exit");

    await sweep();
    await exited;

    expect(child.signalCode).toBe("SIGKILL");
    expect(await readdir(folder)).toEqual([]);
  });

  it("leaves a process that has the recorded pid but started at another time", async () => {
    const { pid, startedAt } = await running();
    await recorded(JSON.stringify({ pid, startedAt: `${startedAt}0` }));

    await sweep();

    expect(await processStartedAt(pid)).toBe(startedAt);
    expect(await readdir(folder)).toEqual([]);
  });

  it.each(["not json", `{"pid":-1}`])(
    "only deletes the folder whose record reads %s",
    async (text) => {
      await recorded(text);

      await sweep();

      expect(await readdir(folder)).toEqual([]);
    },
  );

  it("still deletes the others when one's process can't be ended", async () => {
    const { pid, startedAt } = await running();
    await recorded(JSON.stringify({ pid, startedAt }));
    await mkdir(join(folder, "emulator-0"));
    await mkdir(join(folder, "emulator-2"));
    vi.spyOn(process, "kill").mockImplementation(() => {
      throw new Error("EPERM");
    });

    await sweep();

    expect(await readdir(folder)).toEqual(["emulator-1"]);
  });

  it("does nothing with no emulators folder", async () => {
    await expect(sweep()).resolves.toBeUndefined();
  });
});
