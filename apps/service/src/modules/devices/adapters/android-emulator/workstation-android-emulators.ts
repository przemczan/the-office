import { spawn, type ChildProcessByStdio } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdir, open, readdir, readFile, rm, writeFile, type FileHandle } from "node:fs/promises";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import { Logger } from "@nestjs/common";
import { z } from "zod";
import type { AndroidVersion, EmulatorWorkstation } from "../../domain/android-emulator.js";
import type { WorkstationRoom } from "../../domain/emulator-turns.js";
import {
  AndroidEmulators,
  type RunningEmulator,
  type ScreenFollower,
} from "../../ports/android-emulators.js";
import { DeviceRelayLink, type RelayClock } from "../websocket/device-relay-link.js";
import { EmulatorAdbSocket } from "./emulator-adb-socket.js";
import { followScreenStream, screenshotWithin } from "./emulator-screen-stream.js";
import {
  PROGRAM_PATH,
  readEmulatorWorkstation,
  type EmulatorWorkstationPlaces,
} from "./emulator-workstation.js";
import {
  ADB_SOCKET,
  BOOT_COMPLETED,
  EMULATOR_NETWORK,
  GUARD_DIDNT_HOLD,
  guardedEmulatorCommand,
  SCREEN_SOCKET,
  virtualDeviceFiles,
} from "./guarded-emulator-start.js";
import {
  defaultGateway,
  emulatorProcessors,
  processStartedAt,
  workstationNetworks,
  workstationRoom,
} from "./workstation-itself.js";

const GUARD_DIDNT_HOLD_WORDS = "The emulator's guard didn't hold, so it wasn't started.";
const STOPPED_BY_ITSELF = "The emulator stopped by itself.";

/** Names the emulator's first process, so a later run of The Office ends it and no other. */
const PROCESS_FILE = "process.json";
const processSchema = z.object({ pid: z.number().int().positive(), startedAt: z.string() });
const LOG = "emulator.log";
/** How long a process killed as The Office starts may take to be gone. */
const KILLED_WITHIN_MS = 10_000;
const KILLED_POLL_MS = 50;

const logger = new Logger("WorkstationAndroidEmulators");

type EmulatorProcess = ChildProcessByStdio<null, Readable, Readable>;

export interface WorkstationAndroidEmulatorsOptions extends EmulatorWorkstationPlaces {
  /** `<office-data>/emulators`, one folder in it for each emulator. */
  readonly folder: string;
  /** The Office's own port, which the guard's test tries. */
  readonly officePort: number;
}

/** The Android emulators on the workstation itself, each behind its guard (spec §2.13.1). */
export class WorkstationAndroidEmulators extends AndroidEmulators {
  constructor(
    private readonly options: WorkstationAndroidEmulatorsOptions,
    private readonly clock: RelayClock,
  ) {
    super();
  }

  workstation(): Promise<EmulatorWorkstation> {
    return readEmulatorWorkstation(this.options);
  }

  room(): Promise<WorkstationRoom> {
    return workstationRoom(this.options.folder);
  }

  async start(id: string, version: AndroidVersion): Promise<RunningEmulator> {
    const folder = join(this.options.folder, id);
    await mkdir(folder, { recursive: true, mode: 0o700 });
    try {
      const files = virtualDeviceFiles({ ...version, tag: version.image });
      for (const [path, text] of Object.entries(files)) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), text);
      }
      const process = await this.spawnIn(folder, version.sdkFolder);
      return await EmulatorOnWorkstation.follow(process, folder, this.clock);
    } catch (error) {
      await rm(folder, { recursive: true, force: true });
      throw error;
    }
  }

  async sweep(): Promise<void> {
    const left = await readdir(this.options.folder).catch(() => []);
    for (const name of left) {
      const folder = join(this.options.folder, name);
      // One that can't be deleted keeps none of the others.
      try {
        await endRecordedProcess(folder);
        await rm(folder, { recursive: true, force: true, maxRetries: 3 });
        logger.log(`Deleted the emulator ${name} an earlier run of The Office left.`);
      } catch (error) {
        logger.warn(`The emulator ${name} an earlier run left wasn't deleted.`, error);
      }
    }
  }

  private async spawnIn(folder: string, sdkFolder: string): Promise<EmulatorProcess> {
    const networks = workstationNetworks();
    const gateway = await defaultGateway();
    const { officePort } = this.options;
    const ownAddress = networks[0]?.split("/")[0];
    const guarded = guardedEmulatorCommand({
      sdkFolder,
      nodeExecutable: process.execPath,
      workstationNetworks: networks,
      guardTries: [
        { address: "127.0.0.1", port: officePort },
        { address: EMULATOR_NETWORK.gateway, port: officePort },
        ...(ownAddress === undefined ? [] : [{ address: ownAddress, port: officePort }]),
        ...(gateway === undefined ? [] : [{ address: gateway, port: 80 }]),
      ],
      processors: await emulatorProcessors(),
    });
    const child = spawn(guarded.command, [...guarded.arguments], {
      cwd: folder,
      env: { PATH: PROGRAM_PATH },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await once(child, "spawn");
    return child;
  }
}

/** One emulator's processes, from the first one's start until nothing of them is left. */
class EmulatorOnWorkstation implements RunningEmulator {
  readonly booted: Promise<void>;
  readonly ended: Promise<string>;
  usedAt: Date | undefined;
  private guardHeld = true;
  private lastLine = "";

  /** Ends the process again when it can't be followed. */
  static async follow(
    process: EmulatorProcess,
    folder: string,
    clock: RelayClock,
  ): Promise<EmulatorOnWorkstation> {
    try {
      const { pid } = process;
      const startedAt = pid === undefined ? undefined : await processStartedAt(pid);
      if (pid !== undefined && startedAt !== undefined) {
        await writeFile(join(folder, PROCESS_FILE), JSON.stringify({ pid, startedAt }));
      }
      return new EmulatorOnWorkstation(process, folder, await open(folder, "r"), clock);
    } catch (error) {
      process.kill("SIGKILL");
      throw error;
    }
  }

  private constructor(
    private readonly process: EmulatorProcess,
    private readonly folder: string,
    private readonly folderHandle: FileHandle,
    private readonly clock: RelayClock,
  ) {
    const log = createWriteStream(join(folder, LOG));
    // A log that can't be written, as on a full disk, ends no emulator.
    log.on("error", () => undefined);
    this.booted = new Promise((booted) => {
      for (const output of [process.stdout, process.stderr]) {
        createInterface({ input: output }).on("line", (line) => {
          log.write(`${line}\n`);
          if (line.trim() !== "") this.lastLine = line.trim();
          if (line.includes(GUARD_DIDNT_HOLD)) this.guardHeld = false;
          if (line.includes(BOOT_COMPLETED)) booted();
        });
      }
    });
    this.ended = this.untilEnded(() => log.end());
  }

  openRelay(): DeviceRelayLink {
    const path = this.socketPath(ADB_SOCKET);
    const socket = new EmulatorAdbSocket(
      () => connect({ path }),
      () => {
        this.usedAt = this.clock.now();
      },
    );
    return new DeviceRelayLink(socket, this.clock);
  }

  followScreen(follower: ScreenFollower): () => void {
    return followScreenStream(this.socketPath(SCREEN_SOCKET), follower);
  }

  screenshot(maxBytes: number): Promise<Uint8Array> {
    return screenshotWithin(this.socketPath(SCREEN_SOCKET), maxBytes);
  }

  /** Through the folder's own descriptor, as a Unix socket's path is at most 107 bytes long. */
  private socketPath(name: string): string {
    return `/proc/self/fd/${this.folderHandle.fd}/${name}`;
  }

  /** Each process ends with its parent, so ending the first ends them all. */
  async stop(): Promise<void> {
    this.process.kill("SIGKILL");
    await this.ended;
  }

  private async untilEnded(closeLog: () => void): Promise<string> {
    // The output closes only once the last process that holds it is gone.
    await Promise.all([
      this.process.exitCode === null && this.process.signalCode === null
        ? once(this.process, "exit")
        : undefined,
      ...[this.process.stdout, this.process.stderr].map((output) =>
        finished(output).catch(() => undefined),
      ),
    ]);
    closeLog();
    // Its processes are gone: a file that can't be deleted, left for the next sweep, must not keep
    // its record open and the one place taken.
    try {
      await this.folderHandle.close();
      await rm(this.folder, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      logger.warn(`The emulator's folder ${this.folder} wasn't deleted.`, error);
    }
    if (!this.guardHeld) return GUARD_DIDNT_HOLD_WORDS;
    return this.lastLine === ""
      ? STOPPED_BY_ITSELF
      : `${STOPPED_BY_ITSELF} Its log ends: ${this.lastLine}`;
  }
}

/** Ends the process the folder names, only if it is still that one, and waits until it is gone. */
async function endRecordedProcess(folder: string): Promise<void> {
  const text = await readFile(join(folder, PROCESS_FILE), "utf8").catch(() => undefined);
  const recorded = processSchema.safeParse(text === undefined ? undefined : jsonOf(text));
  if (!recorded.success) return;
  const { pid, startedAt } = recorded.data;
  const runs = async () => (await processStartedAt(pid)) === startedAt;
  if (!(await runs())) return;
  process.kill(pid, "SIGKILL");
  for (let waited = 0; waited < KILLED_WITHIN_MS && (await runs()); waited += KILLED_POLL_MS) {
    await delay(KILLED_POLL_MS);
  }
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
