import { PassThrough, type Duplex } from "node:stream";
import type { AndroidVersion, EmulatorWorkstation } from "../../domain/android-emulator.js";
import type { WorkstationRoom } from "../../domain/emulator-turns.js";
import {
  AndroidEmulators,
  type RunningEmulator,
  type ScreenFollower,
} from "../../ports/android-emulators.js";
import type { RelayLink } from "../../ports/relay-link.js";
import { EmulatorAdbSocket } from "../android-emulator/emulator-adb-socket.js";
import { DeviceRelayLink, type RelayClock } from "../websocket/device-relay-link.js";

const SDK_FOLDER = "/opt/android-sdk";
const GB = 1024 ** 3;

function scriptedVersion(apiLevel: string): AndroidVersion {
  return {
    name: `API ${apiLevel} · Google APIs`,
    platform: `android-${apiLevel}`,
    image: "google_apis",
    processor: "x86_64",
    sdkFolder: SDK_FOLDER,
  };
}

/** A workstation with all an emulator needs, and these versions, the newest first. */
export function workstationWith(...apiLevels: readonly string[]): EmulatorWorkstation {
  const versions = apiLevels.map(scriptedVersion);
  return {
    versions,
    checks: [
      { what: "sdk", found: SDK_FOLDER, missing: null },
      { what: "emulator", found: "37.2.4", missing: null },
      { what: "versions", found: versions.map(({ name }) => name).join(", "), missing: null },
      { what: "virtualization", found: "/dev/kvm", missing: null },
      { what: "guard", found: "pasta and nft", missing: null },
    ],
  };
}

/** A workstation whose look ends at the SDK, with why. */
export function workstationWithoutSdk(missing: string): EmulatorWorkstation {
  return { versions: [], checks: [{ what: "sdk", found: null, missing }] };
}

/** A phone's home screen, 27 × 60, which a scripted emulator shows until a test shows another. */
export const SCRIPTED_SCREEN: Uint8Array = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABsAAAA8CAMAAACgozHpAAAAElBMVEUcIjTs7/RegfRAuonwoEviXGjvn+PFAAAAOklEQVR42mNgGAmAER3QWG4UDGnABAIMDMwgwMDAAgIDJkcuYAUBdKMHSI5cAA0JVKMHSG7EA/qUcwCPJAM8aFVNagAAAABJRU5ErkJggg==",
  "base64",
);

/** An emulator that boots and ends as a test says; its adb answers each byte with itself. */
export class ScriptedEmulator implements RunningEmulator {
  readonly booted: Promise<void>;
  readonly ended: Promise<string>;
  /** Tells that Android is up. */
  boot: () => void = () => undefined;
  /** Ends it by itself, with why. */
  end: (why: string) => void = () => undefined;
  running = true;
  /** Set by its adb, or by a test. */
  usedAt: Date | undefined;
  /** Every connection opened to its adb, in order. */
  readonly connections: Duplex[] = [];
  /** Who follows its screen now. */
  readonly screenFollowers = new Set<ScreenFollower>();
  private screen = SCRIPTED_SCREEN;

  constructor(
    readonly id: string,
    readonly version: AndroidVersion,
    private readonly clock: RelayClock,
  ) {
    this.booted = new Promise((booted) => {
      this.boot = booted;
    });
    this.ended = new Promise((ended) => {
      this.end = (why) => {
        this.running = false;
        this.loseScreen();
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
    const socket = new EmulatorAdbSocket(adb, () => {
      this.usedAt = this.clock.now();
    });
    return new DeviceRelayLink(socket, this.clock);
  }

  followScreen(follower: ScreenFollower): () => void {
    this.screenFollowers.add(follower);
    // As the real one's, its first picture comes after the answer.
    queueMicrotask(() => {
      if (this.screenFollowers.has(follower)) follower.picture(this.screen);
    });
    return () => {
      this.screenFollowers.delete(follower);
    };
  }

  screenshot(): Promise<Uint8Array> {
    return Promise.resolve(this.screen);
  }

  /** Changes its screen. */
  show(png: Uint8Array): void {
    this.screen = png;
    for (const follower of this.screenFollowers) follower.picture(png);
  }

  /** Ends every stream of its screen. */
  loseScreen(): void {
    const followers = [...this.screenFollowers];
    this.screenFollowers.clear();
    for (const follower of followers) follower.lost();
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
  has: EmulatorWorkstation = workstationWith("37.2", "36");
  /** What the workstation has free. */
  hasRoom: WorkstationRoom = {
    memoryBytes: 32 * GB,
    freeMemoryBytes: 24 * GB,
    freeDiskBytes: 200 * GB,
  };
  /** Why the next starts fail; none do unless set. */
  startProblem: string | undefined;
  /** Whether each boots at once, with nobody to say so. */
  bootsAtOnce = false;
  /** Every emulator started, in order. */
  readonly started: ScriptedEmulator[] = [];
  sweeps = 0;

  constructor(private readonly clock: RelayClock = { now: () => new Date() }) {
    super();
  }

  workstation(): Promise<EmulatorWorkstation> {
    return Promise.resolve(this.has);
  }

  room(): Promise<WorkstationRoom> {
    return Promise.resolve(this.hasRoom);
  }

  start(id: string, version: AndroidVersion): Promise<RunningEmulator> {
    if (this.startProblem !== undefined) return Promise.reject(new Error(this.startProblem));
    const emulator = new ScriptedEmulator(id, version, this.clock);
    this.started.push(emulator);
    if (this.bootsAtOnce) emulator.boot();
    return Promise.resolve(emulator);
  }

  sweep(): Promise<void> {
    this.sweeps += 1;
    return Promise.resolve();
  }
}
