import type { AndroidVersion, EmulatorWorkstation } from "../domain/android-emulator.js";
import type { WorkstationRoom } from "../domain/emulator-turns.js";
import type { RelayLink } from "./relay-link.js";

/** Who follows an emulator's screen. */
export interface ScreenFollower {
  /** The screen as it is now, a PNG: at once, then as it changes. */
  picture(png: Uint8Array): void;
  /** No more pictures come, though the follower didn't stop them. */
  lost(): void;
}

/** An emulator whose processes run, from its start to its end. */
export interface RunningEmulator {
  /** Resolves once Android is up; never when it ends first. */
  readonly booted: Promise<void>;
  /** Resolves once nothing of it is left, with why it ended by itself, in the UI's words. */
  readonly ended: Promise<string>;
  /** When bytes last travelled over its adb, those that only connect it left out; undefined until any did. */
  readonly usedAt: Date | undefined;
  /** A relay to its adb, once booted. */
  openRelay(): RelayLink;
  /** Reads its screen, once booted, until the answer is called. It isn't use. */
  followScreen(follower: ScreenFollower): () => void;
  /**
   * The screen now, once booted: a PNG as large as it, or scaled down until it is at most
   * `maxBytes`. Rejects, with why in words, when none comes. Whoever asks counts it as use.
   */
  screenshot(maxBytes: number): Promise<Uint8Array>;
  /** Ends it and wipes it: once resolved, no process, no socket and no file of it is left. */
  stop(): Promise<void>;
}

/** The Android emulators The Office runs on the workstation, each behind its guard (spec §2.13.1). */
export abstract class AndroidEmulators {
  /** The versions installed, and what the workstation has and lacks, read as it is asked. */
  abstract workstation(): Promise<EmulatorWorkstation>;

  /** The memory and disk free now, which a turn needs some of. */
  abstract room(): Promise<WorkstationRoom>;

  /** Starts a clean one behind its guard. */
  abstract start(id: string, version: AndroidVersion): Promise<RunningEmulator>;

  /** Ends every emulator an earlier run of The Office left, and deletes what they kept. */
  abstract sweep(): Promise<void>;
}
