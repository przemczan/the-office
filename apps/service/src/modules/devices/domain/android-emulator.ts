import { ConnectedDeviceChanged } from "./connected-device-events.js";
import type { OtherTask } from "./connected-device-refused.js";
import {
  connectingDevice,
  RUN_ENVIRONMENT_OFF,
  TASK_DONE,
  TASK_DROPPED,
  type ConnectedDevice,
  type DeviceConnector,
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

/** The Android version, or the first thing the workstation lacks (spec §2.13.1, "What is missing"). */
export type EmulatorWorkstation =
  { readonly version: AndroidVersion } | { readonly missing: string };

/** How long Android may take to boot before its start is an error. */
export const BOOT_TIMEOUT_MS = 3 * 60_000;

export const ANDROID_DIDNT_START = "Android didn't start within 3 minutes.";
export const THE_TASK_HAS_ONE = "This Task has one.";
export const FIRE_ALARM_IS_ON = "The fire alarm is on.";
export const TEST_INSTANCE_STARTS_NO_EMULATOR =
  "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't start an Android emulator.";
export const TASK_NOT_STARTED = "The Task isn't started.";
export const TASK_PARKED = "The Task is Parked.";
export const SHUT_DOWN_BEFORE_IT_STARTED = "It was shut down before it started.";

/** Said while the one emulator that may run is another Task's. */
export function runningForAnotherTask(task: OtherTask): string {
  return `An Android emulator already runs for the Task «${task.title}», and only one runs at a time.`;
}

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

/** An emulator Starting for its Task, whose key no second one of the Task may hold. */
export function startingEmulator(given: NewAndroidEmulator): {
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
  const starting: ConnectedDevice = { ...device, state: "starting" };
  return {
    device: starting,
    event: new ConnectedDeviceChanged(given.taskId, given.id, null, "starting"),
  };
}
