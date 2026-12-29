// The Office's side of the emulator check, a process of its own so the check can kill it hard: the
// built service's own adapter starts an emulator, and the Office device helper relays its adb.
// Usage: emulator-host.ts <emulators folder> <Office port> <emulator id>. It prints one JSON line
// once adb can connect, stops the emulator as its input ends, and prints one more.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { arch } from "node:process";
import type { Readable, Writable } from "node:stream";
import { repositoryFile } from "./repository.ts";

/** What the check uses of the service's adapter and its relay (`apps/service/dist`). */
interface HelperProcess {
  readonly stdin: Writable;
  readonly stdout: Readable;
  readonly ended: Promise<{ readonly exitCode: number | undefined }>;
  stop(): void;
}
interface RelayLink {
  startHelper(
    process: HelperProcess,
    listener: { ended(why: string): void },
  ): Promise<{ kind: "ready"; endpoint: string } | { kind: "ended"; why: string }>;
  sendState(state: "connected", endpoint: string): void;
}
interface RunningEmulator {
  readonly booted: Promise<void>;
  readonly ended: Promise<string>;
  openRelay(): RelayLink;
  followScreen(follower: { picture(png: Uint8Array): void; lost(): void }): () => void;
  stop(): Promise<void>;
}
interface AndroidEmulators {
  workstation(): Promise<{
    readonly checks: readonly { readonly missing: string | null }[];
    readonly versions: readonly { readonly name: string }[];
  }>;
  start(id: string, version: { name: string }): Promise<RunningEmulator>;
  sweep(): Promise<void>;
}
interface AdapterModule {
  readonly WorkstationAndroidEmulators: new (
    options: object,
    clock: { now(): Date },
  ) => AndroidEmulators;
}

const ADAPTER =
  "apps/service/dist/modules/devices/adapters/android-emulator/workstation-android-emulators.js";

const [folder, officePort, id = "check"] = process.argv.slice(2);
const { WorkstationAndroidEmulators } = (await import(repositoryFile(ADAPTER))) as AdapterModule;
const emulators = new WorkstationAndroidEmulators(
  { folder, officePort: Number(officePort), officeInContainer: false, namedSdkFolders: [] },
  { now: () => new Date() },
);

await emulators.sweep();
const { checks, versions } = await emulators.workstation();
const missing = checks.find((check) => check.missing !== null)?.missing;
if (missing) throw new Error(missing);
const [version] = versions;
if (version === undefined) throw new Error("No Android version is installed.");
const began = Date.now();
const emulator = await emulators.start(id, version);
const endedFirst = await Promise.race([emulator.booted, emulator.ended]);
if (typeof endedFirst === "string") throw new Error(endedFirst);
const bootSeconds = Math.round((Date.now() - began) / 1000);

const machine = arch === "arm64" ? "aarch64" : "x86_64";
const helper = spawn(
  repositoryFile(`tools/device-helper/dist/office-device-helper-${machine}`),
  ["relay", "--listen", "127.0.0.1:0"],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const link = emulator.openRelay();
const opening = await link.startHelper(
  {
    stdin: helper.stdin,
    stdout: helper.stdout,
    ended: once(helper, "exit").then(() => ({ exitCode: helper.exitCode ?? undefined })),
    stop: () => helper.kill(),
  },
  { ended: (why) => console.error(why) },
);
if (opening.kind === "ended") throw new Error(opening.why);
link.sendState("connected", opening.endpoint);
const screen = await new Promise<string>((shown) => {
  const stop = emulator.followScreen({
    picture: (png) => {
      stop();
      const { buffer, byteOffset } = png;
      const header = new DataView(buffer, byteOffset);
      shown(`${header.getUint32(16)} × ${header.getUint32(20)}`);
    },
    lost: () => shown("lost"),
  });
});
console.log(
  JSON.stringify({
    screen,
    version: version.name,
    bootSeconds,
    serial: opening.endpoint,
    helperPid: helper.pid,
  }),
);

process.stdin.resume();
await once(process.stdin, "end");
await emulator.stop();
helper.kill();
console.log(JSON.stringify({ stopped: true }));
process.exit(0);
