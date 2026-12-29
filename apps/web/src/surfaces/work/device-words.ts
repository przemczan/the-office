import {
  ANDROID_EMULATOR_WARNS_BEFORE_MS,
  type ConnectedDevice,
  type DeviceNotice,
  type EmulatorTurnWaitsFor,
} from "@the-office/contracts";
import { placeInLineWords } from "../../shell/device-state-words.ts";
import { NOT_USED_YET } from "../../shell/devices/device-words.ts";
import { clockOf, momentWords } from "../../shell/time.ts";

export const NO_DEVICES = "No device connected. Connect one to reach it from the Task's commands.";
export const CONNECT_REFUSED = "The device wasn't connected";
export const DISCONNECT_REFUSED = "The device wasn't disconnected";

/** The Connect menu's button: the USB kinds, then pairing over wireless debugging. */
export const CONNECT_DEVICE = "Connect a device";

/** The Android emulator (spec screens/task-page.md, "The Android emulator"). */
export const START_EMULATOR = "Start an Android emulator";
export const START_EMULATOR_ABOUT = "A clean Android phone, run on the workstation for this Task.";
export const TASK_HAS_AN_EMULATOR = "This Task has one.";
export const FIRE_ALARM_IS_ON = "The fire alarm is on.";
export const READING_WORKSTATION = "Reading what the workstation has…";
export const SHUT_DOWN_EMULATOR = "Shut down";
export const START_REFUSED = "The Android emulator wasn't started";
export const SHUT_DOWN_REFUSED = "The Android emulator wasn't shut down";
export const EMULATOR_SHUT_DOWN = "Android emulator shut down.";
export const LEAVE_THE_LINE = "Leave the line";
export const LEAVE_REFUSED = "The Android emulator wasn't taken out of the line";
export const OUT_OF_THE_LINE = "Out of the line.";
export const EMULATORS_AT_ONCE = "Android emulators at once";
export const EMULATOR_STARTING = "Android is booting, which takes about a minute.";
export const EMULATOR_WAITS_FOR_RUN_ENVIRONMENT =
  "Android is running. Commands reach it once the Task's run environment starts.";

/** The Android emulator's screen, under its row while watched. */
export const WATCH_SCREEN = "Watch the screen";
export const HIDE_SCREEN = "Hide the screen";
export const EMULATOR_SCREEN = "The emulator's screen";
export const SCREEN_WAITS = "Waiting for the screen…";
export const SCREEN_SHOWS = "Showing the screen as it changes.";
export const SCREEN_LOST = "The screen stopped coming. Trying again…";
export const SCREEN_ENDED = "The emulator shut down, so its screen ended.";
export const WATCH_ONLY = "To watch only: the Agent's commands work it.";
export const APP_REACHES = "What the app reaches";
export const APP_REACHES_WHAT =
  "The internet, and this Task's run environment. Not the workstation, and not your network.";

/** While an Agent records the screen: "Recording, 0:12". */
export function recordingWords(since: string, now: Date): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / 1000));
  return `Recording, ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** What the line waits for besides its turn: the all clear, or what the workstation is short of. */
export function lineWaitsForWords(
  waitsFor: Exclude<EmulatorTurnWaitsFor, { readonly kind: "emulators" }>,
): string {
  return waitsFor.kind === "all-clear"
    ? "Waits for the all clear."
    : `Waiting for ${waitsFor.kind}: it needs ${waitsFor.neededGb} GB free, and ${waitsFor.freeGb} GB is.`;
}

/** When a Connected emulator was last used: "Used 14:02". */
export function emulatorUsedWords(usedAt: string | null): string {
  return usedAt === null ? NOT_USED_YET : `Used ${momentWords(usedAt)}`;
}

/** In its last minutes unused, when it is shut down; undefined before them. */
export function shutsDownSoonWords(shutsDownAt: string | null, now: Date): string | undefined {
  if (shutsDownAt === null) return undefined;
  if (Date.parse(shutsDownAt) - now.getTime() > ANDROID_EMULATOR_WARNS_BEFORE_MS) return undefined;
  return `Shuts down at ${clockOf(shutsDownAt)} unless a command uses it. Watching isn't use.`;
}

/**
 * The first sentence of what the workstation lacks. A dot ends one only before a capital: the
 * words hold paths and versions with dots of their own.
 */
export function firstSentence(words: string): string {
  const end = words.search(/\. (?=\p{Lu})/u);
  return end === -1 ? words : words.slice(0, end + 1);
}

/** Pairing over wireless debugging (spec screens/task-page.md, "Devices"). */
export const PAIR_WIRELESS = "Pair over wireless debugging";
export const PAIRING_STARTS_RUN_ENVIRONMENT = "Pairing starts the Task's run environment.";

/** Use a Project device (spec screens/task-page.md, "Devices"): the menu beside Connect a device. */
export const USE_PROJECT_DEVICE = "Use a Project device";
export const ADD_ONE_UNDER_DEVICES = "Add one under Devices";

/** The menu with none to lend: "<Project> has no devices yet." */
export function noProjectDevicesWords(projectName: string): string {
  return `${projectName} has no devices yet.`;
}

/** A device in use elsewhere, listed disabled: "In use by <Task's title>". */
export function inUseByWords(holderTitle: string): string {
  return `In use by ${holderTitle}`;
}

/** A lent device's row: "From <Project>'s devices". */
export function lentFromWords(projectName: string): string {
  return `From ${projectName}'s devices`;
}

/** A lent device's Disconnect: "<name> given back to <Project>'s devices." */
export function givenBackToastWords(name: string, projectName: string): string {
  return `${name} given back to ${projectName}'s devices.`;
}

/** The phone a refused pairing names, as no name is known before adb reaches it. */
export function wirelessPhoneWords(address: string): string {
  return `The phone at ${address}`;
}

/**
 * The folded line: an Android emulator's place in line or its start, else "<n> connected", or "None
 * connected"; Disconnected ones aren't counted.
 */
export function devicesSummary(devices: readonly ConnectedDevice[] | undefined): string {
  const open = openDevicesOf(devices ?? []);
  const emulator = open.find(isEmulator);
  if (emulator?.state === "starting") return "Android emulator starting";
  if (emulator?.emulator?.turn) {
    return `Android emulator ${placeInLineWords(emulator.emulator.turn.place)}`;
  }
  return open.length === 0 ? "None connected" : `${open.length} connected`;
}

/** The devices not Disconnected, the Android emulator first. */
export function openDevicesOf(devices: readonly ConnectedDevice[]): ConnectedDevice[] {
  const open = devices.filter(({ state }) => state !== "disconnected");
  return [...open.filter(isEmulator), ...open.filter((device) => !isEmulator(device))];
}

export function isEmulator({ kind }: Pick<ConnectedDevice, "kind">): boolean {
  return kind === "android-emulator";
}

/** An emulator whose screen can be watched: Android is up in it. */
export function hasScreen(device: ConnectedDevice): boolean {
  return (
    isEmulator(device) &&
    (device.state === "connected" || device.state === "waiting-for-run-environment")
  );
}

export function disconnectedDevicesOf(devices: readonly ConnectedDevice[]): ConnectedDevice[] {
  return devices.filter(({ state }) => state === "disconnected");
}

/**
 * Why a device is Disconnected, as 2.13 names it: "by Ana", "tab closed", "error: …", and
 * "device unplugged: …" with the record's problem when it has one.
 */
export function disconnectedWhy(
  device: Pick<
    ConnectedDevice,
    "kind" | "disconnectedBecause" | "disconnectedBy" | "disconnectedAt" | "problem" | "emulator"
  >,
  nameOf: (user: ConnectedDevice["disconnectedBy"]) => string,
): string {
  switch (device.disconnectedBecause) {
    case "by-user":
      return `${isEmulator(device) ? "shut down by" : "by"} ${nameOf(device.disconnectedBy)}`;
    case "tab-closed":
      return "tab closed";
    case "task-ended":
      return "Task ended";
    case "device-unplugged":
      // A phone over wireless debugging that didn't answer says so: "pair it again".
      return device.problem === null ? "device unplugged" : `device unplugged: ${device.problem}`;
    case "run-environment-turned-off":
      return "Run environment turned Off";
    case "connected-devices-switched-off":
      return "Connected devices switched off";
    case "error":
      return device.problem === null ? "error" : `error: ${device.problem}`;
    case "run-ended":
      return "run ended";
    case "task-parked":
      return "Task parked";
    case "office-restarted":
      return "The Office restarted";
    case "not-used":
      return notUsedWords(device);
    case null:
      return "";
  }
}

/** "not used for 15 minutes", counted from its last use, or from Android's start when it had none. */
function notUsedWords({
  emulator,
  disconnectedAt,
}: Pick<ConnectedDevice, "emulator" | "disconnectedAt">): string {
  const since = [emulator?.usedAt, emulator?.bootedAt].flatMap((at) => (at ? Date.parse(at) : []));
  if (disconnectedAt === null || since.length === 0) return "not used";
  const minutes = Math.floor((Date.parse(disconnectedAt) - Math.max(...since)) / 60_000);
  return `not used for ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

export function connectedToastWords(name: string): string {
  return `${name} connected.`;
}

export function pairingToastWords(address: string): string {
  return `Pairing with the phone at ${address}…`;
}

export function disconnectedToastWords(name: string): string {
  return `${name} disconnected.`;
}

/** A serial board's line settings and round trip on its row: "115200 baud · round trip 40 ms". */
export function serialLineWords(
  device: Pick<ConnectedDevice, "baudRate" | "roundTripMs">,
): string | undefined {
  const parts = [
    device.baudRate === null ? undefined : `${device.baudRate} baud`,
    device.roundTripMs === null ? undefined : `round trip ${device.roundTripMs} ms`,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(" · ");
}

/** A notice's tone: what slows or stops an upload warns, a missing tool informs. */
export const DEVICE_NOTICE_TONES: Readonly<Record<DeviceNotice, "warning" | "info">> = {
  "slow-round-trip": "warning",
  "no-answer-after-reset": "warning",
  "touch-1200": "warning",
  "esptool-sync-no-answer": "warning",
  "no-upload-tool": "info",
  "port-busy": "warning",
};

/** What the Devices section says for each of a device's notices (spec 2.13, "Serial boards"). */
export function deviceNoticeWords(
  notice: DeviceNotice,
  device: Pick<ConnectedDevice, "roundTripMs" | "endpoint" | "rfc2217Url">,
): string {
  const { roundTripMs, endpoint, rfc2217Url } = device;
  switch (notice) {
    case "slow-round-trip":
      return roundTripMs === null
        ? "Uploads will be slow: each step waits for the round trip."
        : `Uploads will be slow: each step waits ${roundTripMs} ms for the round trip.`;
    case "no-answer-after-reset":
      return roundTripMs === null
        ? "The board didn't answer after its reset; its bootloader may not wait for the round trip. Press its reset button as the upload starts."
        : `The board didn't answer after its reset; its bootloader may not wait for the ${roundTripMs} ms round trip. Press its reset button as the upload starts.`;
    case "touch-1200":
      return "This board resets into a new USB device to upload (1200-baud touch, as Leonardo and Micro do); that isn't carried through the browser.";
    case "esptool-sync-no-answer":
      return rfc2217Url === null
        ? "esptool's automatic reset isn't carried on this port. Hold BOOT, tap reset, and upload with --before no_reset."
        : `Use --port ${rfc2217Url} for esptool's automatic reset, or hold BOOT, tap reset and upload with --before no_reset.`;
    case "port-busy":
      return `The board is busy: one tool at a time can have it open${portsWords(endpoint, rfc2217Url)}. Close the other one first.`;
    case "no-upload-tool":
      return "Neither avrdude nor arduino-cli is in the run environment's image; add the Project's upload tool to .devcontainer.";
  }
}

// Where a serial board can be opened: ", at /dev/ttyACM0 or at rfc2217://…", either alone, or "".
function portsWords(endpoint: string | null, rfc2217Url: string | null): string {
  const at = [endpoint, rfc2217Url].filter((where) => where !== null).map((where) => `at ${where}`);
  return at.length === 0 ? "" : `, ${at.join(" or ")}`;
}
