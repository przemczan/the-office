import { PassThrough, type Duplex } from "node:stream";
import type { AndroidVersion, EmulatorWorkstation } from "../../domain/android-emulator.js";
import { AndroidEmulators, type RunningEmulator } from "../../ports/android-emulators.js";
import type { RelayLink } from "../../ports/relay-link.js";
import { EmulatorAdbSocket } from "../android-emulator/emulator-adb-socket.js";
import { DeviceRelayLink } from "../websocket/device-relay-link.js";

const SCRIPTED_VERSION: AndroidVersion = {
  name: "API 37.2 · Google APIs",
  platform: "android-37.2",
  image: "google_apis",
  processor: "x86_64",
  sdkFolder: "/opt/android-sdk",
};

/** An emulator that boots and ends as a test says; its adb answers each byte with itself. */
export class ScriptedEmulator implements RunningEmulator {
  readonly booted: Promise<void>;
  readonly ended: Promise<string>;
  /** Tells that Android is up. */
  boot: () => void = () => undefined;
  /** Ends it by itself, with why. */
  end: (why: string) => void = () => undefined;
  running = true;
  /** Every connection opened to its adb, in order. */
  readonly connections: Duplex[] = [];

  constructor(
    readonly id: string,
    readonly version: AndroidVersion,
  ) {
    this.booted = new Promise((booted) => {
      this.boot = booted;
    });
    this.ended = new Promise((ended) => {
      this.end = (why) => {
        this.running = false;
        ended(why);
      };
    });
  }

  openRelay(): RelayLink {
    const adb = () => {
      const connection = new PassThrough();
      this.connections.push(connection);
      return connection;
    };
    return new DeviceRelayLink(new EmulatorAdbSocket(adb), { now: () => new Date() });
  }

  stop(): Promise<void> {
    this.end("It was stopped.");
    return Promise.resolve();
  }
}

/**
 * The scripted emulator behind the real one's port (spec §2.13.1, "How it is tested"), for tests and
 * the end-to-end service (`src/e2e.ts`), so it is built, not a fixture.
 */
export class ScriptedAndroidEmulators extends AndroidEmulators {
  /** What the workstation has. */
  has: EmulatorWorkstation = { version: SCRIPTED_VERSION };
  /** Why the next starts fail; none do unless set. */
  startProblem: string | undefined;
  /** Whether each boots at once, with nobody to say so. */
  bootsAtOnce = false;
  /** Every emulator started, in order. */
  readonly started: ScriptedEmulator[] = [];
  sweeps = 0;

  workstation(): Promise<EmulatorWorkstation> {
    return Promise.resolve(this.has);
  }

  start(id: string, version: AndroidVersion): Promise<RunningEmulator> {
    if (this.startProblem !== undefined) return Promise.reject(new Error(this.startProblem));
    const emulator = new ScriptedEmulator(id, version);
    this.started.push(emulator);
    if (this.bootsAtOnce) emulator.boot();
    return Promise.resolve(emulator);
  }

  sweep(): Promise<void> {
    this.sweeps += 1;
    return Promise.resolve();
  }
}
