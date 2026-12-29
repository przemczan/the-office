import { ConnectedDeviceChanged } from "./connected-device-events.js";
import {
  connectingDevice,
  RUN_ENVIRONMENT_OFF,
  TASK_DONE,
  TASK_DROPPED,
  type ConnectedDevice,
  type ConnectedDeviceChange,
  type DeviceConnector,
  type EmulatorTimes,
  type TaskOfDevice,
} from "./connected-device.js";

/** An Android version installed on the workstation (spec §2.13.1, "The Android version"). */
export interface AndroidVersion {
  /** As its image names itself: "API 37.2 · Google APIs". */
  readonly name: string;
  /** Its folders in the SDK, `system-images/<platform>/<image>/<processor>`. */
  readonly platform: string;
  readonly image: string;
  readonly processor: string;
  readonly sdkFolder: string;
}

/** One thing the workstation is looked at for; both null when it wasn't, as an earlier one is missing. */
export interface WorkstationCheck {
  /** `installation` alone, for an Office installed with Docker Compose, which can't run one. */
  readonly what: "installation" | "sdk" | "emulator" | "versions" | "virtualization" | "guard";
  readonly found: string | null;
  /** What is missing and what to do, in the UI's words. */
  readonly missing: string | null;
}

/** What the workstation has to run an emulator with (spec §2.13.1, "What is missing"). */
export interface EmulatorWorkstation {
  /** In the order the first missing one is said in. */
  readonly checks: readonly WorkstationCheck[];
  /** The versions installed, the newest first. */
  readonly versions: readonly AndroidVersion[];
}

/** A Project's choice of Android version. */
export interface AndroidVersionChoice {
  readonly projectName: string;
  /** The version's name; null for Newest installed. */
  readonly version: string | null;
}

export const NEWEST_INSTALLED: AndroidVersionChoice = { projectName: "", version: null };

/** The version the next emulator starts with, or the first thing that keeps it from starting. */
export type VersionToStart = { readonly version: AndroidVersion } | { readonly missing: string };

/** The Project's version comes right after the installed ones in the order of what is missing. */
export function versionToStart(
  { checks, versions }: EmulatorWorkstation,
  choice: AndroidVersionChoice,
): VersionToStart {
  const chosen =
    choice.version === null ? versions[0] : versions.find(({ name }) => name === choice.version);
  for (const { what, missing } of checks) {
    if (missing !== null) return { missing };
    if (what === "versions" && chosen === undefined && choice.version !== null) {
      return { missing: versionIsGone(choice.version, choice.projectName) };
    }
  }
  if (chosen === undefined) throw new Error("The workstation's versions weren't looked for.");
  return { version: chosen };
}

function versionIsGone(version: string, projectName: string): string {
  return `${version} isn't installed on this workstation any more. Choose another under ${projectName}'s Devices.`;
}

/** How long an Agent's start waits in one call for its emulator to be reached. */
export const START_WAIT_MS = 5 * 60_000;

/** Android's own limit on one recording of its screen. */
export const RECORDING_LIMIT_SECONDS = 180;

/** How long Android may take to boot before its start is an error. */
export const BOOT_TIMEOUT_MS = 3 * 60_000;

export const ANDROID_DIDNT_START = "Android didn't start within 3 minutes.";
export const THE_TASK_HAS_ONE = "This Task has one.";
export const THE_TASK_HAS_NONE = "This Task has no Android emulator.";
export const FIRE_ALARM_IS_ON = "The fire alarm is on.";
export const TEST_INSTANCE_STARTS_NO_EMULATOR =
  "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't start an Android emulator.";
export const TASK_NOT_STARTED = "The Task isn't started.";
export const TASK_PARKED = "The Task is Parked.";
export const SHUT_DOWN_BEFORE_IT_STARTED = "It was shut down before it started.";

const STATES_THAT_MAY_START: ReadonlySet<string> = new Set([
  "in-progress",
  "waiting-on-you",
  "paused",
]);

/** Every reason the Task starts no emulator, in the UI's words; none when it may. */
export function emulatorTaskProblemsOf({ taskState, runEnvironmentOn }: TaskOfDevice): string[] {
  const problems: string[] = [];
  if (taskState === "done") problems.push(TASK_DONE);
  else if (taskState === "dropped") problems.push(TASK_DROPPED);
  else if (taskState === "parked") problems.push(TASK_PARKED);
  else if (!STATES_THAT_MAY_START.has(taskState)) problems.push(TASK_NOT_STARTED);
  if (!runEnvironmentOn) problems.push(RUN_ENVIRONMENT_OFF);
  return problems;
}

export interface NewAndroidEmulator {
  readonly id: string;
  readonly taskId: string;
  readonly projectId: string;
  /** The Android version's name, which is the emulator's own. */
  readonly androidVersion: string;
  readonly startedBy: DeviceConnector;
  readonly startedAt: Date;
}

/** An emulator Waiting for its turn, whose Task may hold no second one. */
export function emulatorInLine(given: NewAndroidEmulator): {
  readonly device: ConnectedDevice;
  readonly event: ConnectedDeviceChanged;
} {
  const { device } = connectingDevice({
    id: given.id,
    taskId: given.taskId,
    projectId: given.projectId,
    kind: "android-emulator",
    name: given.androidVersion,
    deviceKey: `android-emulator:${given.taskId}`,
    connectedBy: given.startedBy,
    connectedAt: given.startedAt,
  });
  const waiting: ConnectedDevice = {
    ...device,
    state: "waiting-for-turn",
    emulator: { bootedAt: null, usedAt: null, stateSince: given.startedAt },
  };
  return { device: waiting, event: emulatorChanged(waiting) };
}

export function isEmulator(device: ConnectedDevice): boolean {
  return device.kind === "android-emulator";
}

/** Its turn came: Starting, with the version its Project chooses now; nothing once it left the line. */
export function turnGiven(
  device: ConnectedDevice,
  androidVersion: string,
  at: Date,
): ConnectedDeviceChange {
  if (device.state !== "waiting-for-turn") return undefined;
  const starting: ConnectedDevice = {
    ...withTimes(device, { stateSince: at }),
    name: androidVersion,
    state: "starting",
  };
  return { device: starting, event: emulatorChanged(starting) };
}

/** Android is up, from when its Idle time counts; its new state is told as it is handed over. */
export function androidBooted(device: ConnectedDevice, at: Date): ConnectedDeviceChange {
  if (device.state !== "starting") return undefined;
  const booted = withTimes(device, { bootedAt: at });
  return { device: booted, event: emulatorChanged(booted) };
}

/** It was used, at the latest at `at`; nothing when that is known already, or it ended. */
export function emulatorUsed(device: ConnectedDevice, at: Date): ConnectedDeviceChange {
  if (device.state === "disconnected") return undefined;
  const known = device.emulator?.usedAt;
  if (known != null && known.getTime() >= at.getTime()) return undefined;
  const used = withTimes(device, { usedAt: at });
  return { device: used, event: emulatorChanged(used) };
}

/**
 * When it is shut down unless it is used before (spec §2.13.1, "What ends it"): its Idle time after
 * its last use, or after Android was up; undefined before that, and once it ended.
 */
export function shutsDownAt(device: ConnectedDevice, idleMinutes: number): Date | undefined {
  const { bootedAt, usedAt } = device.emulator ?? {};
  if (bootedAt == null || device.state === "starting" || device.state === "disconnected") {
    return undefined;
  }
  const since = Math.max(bootedAt.getTime(), usedAt?.getTime() ?? 0);
  return new Date(since + idleMinutes * 60_000);
}

function withTimes(device: ConnectedDevice, times: Partial<EmulatorTimes>): ConnectedDevice {
  const kept = device.emulator ?? { bootedAt: null, usedAt: null, stateSince: null };
  return { ...device, emulator: { ...kept, ...times } };
}

function emulatorChanged({ taskId, id, state }: ConnectedDevice): ConnectedDeviceChanged {
  return new ConnectedDeviceChanged(taskId, id, null, state);
}
