import type { AndroidVersion, EmulatorWorkstation } from "../domain/android-emulator.js";
import type { RelayLink } from "./relay-link.js";

/** An emulator whose processes run, from its start to its end. */
export interface RunningEmulator {
  /** Resolves once Android is up; never when it ends first. */
  readonly booted: Promise<void>;
  /** Resolves once nothing of it is left, with why it ended by itself, in the UI's words. */
  readonly ended: Promise<string>;
  /** A relay to its adb, once booted. */
  openRelay(): RelayLink;
  /** Ends it and wipes it: once resolved, no process, no socket and no file of it is left. */
  stop(): Promise<void>;
}

/** The Android emulators The Office runs on the workstation, each behind its guard (spec §2.13.1). */
export abstract class AndroidEmulators {
  /** The version an emulator starts with, or what the workstation lacks, read as it is asked. */
  abstract workstation(): Promise<EmulatorWorkstation>;

  /** Starts a clean one behind its guard. */
  abstract start(id: string, version: AndroidVersion): Promise<RunningEmulator>;

  /** Ends every emulator an earlier run of The Office left, and deletes what they kept. */
  abstract sweep(): Promise<void>;
}
