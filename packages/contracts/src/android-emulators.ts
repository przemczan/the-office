import { z } from "zod";
import { API_PATH } from "./api.js";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";

/** Settings › Office limits' At once tab: how many Android emulators may run together. */
export const ANDROID_EMULATORS_AT_ONCE = { min: 1, max: 4, default: 1 } as const;
/** Settings › Office limits' Services tab: minutes without use before an emulator is shut down. */
export const ANDROID_EMULATOR_IDLE_MINUTES = { min: 5, max: 120, step: 5, default: 15 } as const;

const AT_ONCE_ERROR = `Android emulators at once is a whole number from ${ANDROID_EMULATORS_AT_ONCE.min} to ${ANDROID_EMULATORS_AT_ONCE.max}.`;
const IDLE_ERROR = `The Android emulators' Idle time is a whole number of minutes from ${ANDROID_EMULATOR_IDLE_MINUTES.min} to ${ANDROID_EMULATOR_IDLE_MINUTES.max}.`;

/** GET and PUT /settings/android-emulators (spec §2.13.1, Defaults). */
export const androidEmulatorSettingsSchema = z.object({
  emulatorsAtOnce: z
    .int({ error: AT_ONCE_ERROR })
    .min(ANDROID_EMULATORS_AT_ONCE.min, { error: AT_ONCE_ERROR })
    .max(ANDROID_EMULATORS_AT_ONCE.max, { error: AT_ONCE_ERROR }),
  idleMinutes: z
    .int({ error: IDLE_ERROR })
    .min(ANDROID_EMULATOR_IDLE_MINUTES.min, { error: IDLE_ERROR })
    .max(ANDROID_EMULATOR_IDLE_MINUTES.max, { error: IDLE_ERROR }),
});
export type AndroidEmulatorSettings = z.infer<typeof androidEmulatorSettingsSchema>;

export const DEFAULT_ANDROID_EMULATOR_SETTINGS: AndroidEmulatorSettings = {
  emulatorsAtOnce: ANDROID_EMULATORS_AT_ONCE.default,
  idleMinutes: ANDROID_EMULATOR_IDLE_MINUTES.default,
};

/** The memory an emulator takes once it runs, in GB, for Settings' words (spec §2.13.1, "Its size"). */
export const ANDROID_EMULATOR_MEMORY_GB = 5.5;
/** In its last minutes unused, its row says when it is shut down (spec §2.13.1, "What ends it"). */
export const ANDROID_EMULATOR_WARNS_BEFORE_MS = 5 * 60_000;

const shortOfSchema = z.object({ neededGb: z.number(), freeGb: z.number() });

/** Why the first in line has no turn, which holds for the whole line (spec §2.13.1, "A turn"). */
export const emulatorTurnWaitsForSchema = z.discriminatedUnion("kind", [
  /** The fire alarm is on. */
  z.object({ kind: z.literal("all-clear") }),
  /** As many run as may at once: the Tasks they are for. */
  z.object({
    kind: z.literal("emulators"),
    tasks: z.array(z.object({ id: z.string(), title: z.string() })),
  }),
  shortOfSchema.extend({ kind: z.literal("memory") }),
  shortOfSchema.extend({ kind: z.literal("disk") }),
]);
export type EmulatorTurnWaitsFor = z.infer<typeof emulatorTurnWaitsForSchema>;

export const emulatorTurnSchema = z.object({
  /** Its place in line across The Office, from 1. */
  place: z.int().positive(),
  /** Null for the moment its turn is being given. */
  waitsFor: emulatorTurnWaitsForSchema.nullable(),
});
export type EmulatorTurn = z.infer<typeof emulatorTurnSchema>;

/** What a Connected device that is an Android emulator adds to its record. */
export const androidEmulatorOfDeviceSchema = z.object({
  /** When Android was up; null until then. */
  bootedAt: z.iso.datetime().nullable(),
  /** When it was last used; null while it wasn't yet. */
  usedAt: z.iso.datetime().nullable(),
  /** When it is shut down unless it is used before; null while it waits, starts, or once it ended. */
  shutsDownAt: z.iso.datetime().nullable(),
  /** Null unless Waiting for a turn. */
  turn: emulatorTurnSchema.nullable(),
  /** Since when an Agent records its screen; null while none does. */
  recordingSince: z.iso.datetime().nullable(),
});
export type AndroidEmulatorOfDevice = z.infer<typeof androidEmulatorOfDeviceSchema>;

/** GET /android-emulators/in-use: how many count toward Android emulators at once, and how many wait. */
export const androidEmulatorsInUseSchema = z.object({
  inUse: z.int().nonnegative(),
  waiting: z.int().nonnegative(),
});
export type AndroidEmulatorsInUse = z.infer<typeof androidEmulatorsInUseSchema>;

export const ANDROID_EMULATORS_IN_USE_PATH = "/android-emulators/in-use";

/** What the workstation is looked at for, in this order (spec §2.13.1, "What is missing"). */
export const workstationCheckSchema = z.object({
  what: z.enum([
    /** Alone, on an Office installed with Docker Compose, which can't run one yet. */
    "installation",
    "sdk",
    "emulator",
    "versions",
    "virtualization",
    "guard",
  ]),
  /** What was found, such as the SDK's folder; null when it is missing or not looked for yet. */
  found: z.string().nullable(),
  /** What is missing and what to do, whole; null when found, or not looked for as an earlier one is missing. */
  missing: z.string().nullable(),
});
export type WorkstationCheck = z.infer<typeof workstationCheckSchema>;

/**
 * GET /android-emulators/workstation, with `?projectId=` for the Project's own choice of version:
 * what the workstation has to run an Android emulator with.
 */
export const androidEmulatorWorkstationSchema = z.object({
  /** The version the next one starts with, "API 37.2 · Google APIs"; null when something is missing. */
  version: z.string().nullable(),
  /** The first thing missing, whole; null when an emulator can start. */
  missing: z.string().nullable(),
  /** Every version installed, the newest first. */
  versions: z.array(z.string()),
  checks: z.array(workstationCheckSchema),
  /** The workstation's whole memory, in GB. */
  memoryGb: z.number().nonnegative(),
});
export type AndroidEmulatorWorkstation = z.infer<typeof androidEmulatorWorkstationSchema>;

const ANDROID_EMULATOR_WORKSTATION_PATH = "/android-emulators/workstation";

export function androidEmulatorWorkstationPath(projectId?: string): string {
  return projectId === undefined
    ? ANDROID_EMULATOR_WORKSTATION_PATH
    : `${ANDROID_EMULATOR_WORKSTATION_PATH}?projectId=${encodeURIComponent(projectId)}`;
}

/**
 * POST under a Task: start an Android emulator for it. It answers the new record, Starting or
 * Waiting for a turn, or a `connectDeviceRefusalSchema`.
 */
export function taskEmulatorPath(taskId: string): string {
  return `/tasks/${encodeURIComponent(taskId)}/emulator`;
}

/**
 * POST under a Task: shut its Android emulator down, or take it out of the line; answers the record,
 * the newest one when none is open.
 */
export function shutDownEmulatorPath(taskId: string): string {
  return `${taskEmulatorPath(taskId)}/shut-down`;
}

/** The pattern the service registers the screen's socket under. */
export const EMULATOR_SCREEN_PATH_PATTERN = `${API_PATH}/emulators/:id/screen`;

/**
 * The signed-in WebSocket that shows an emulator's screen (spec §2.13.1, "Its screen"). Each binary
 * message is the screen as it is now, a whole PNG, or empty when it didn't change for
 * `EMULATOR_SCREEN_STILL_MS`. The browser answers each with a message of its own, whatever it holds,
 * and gets the next only then.
 */
export function emulatorScreenPath(emulatorId: string): string {
  return `${API_PATH}/emulators/${encodeURIComponent(emulatorId)}/screen`;
}

/** The close code once the emulator ended, or isn't there; after any other, the browser tries again. */
export const EMULATOR_SCREEN_ENDED_CLOSE_CODE = 4410;
/** How long without a change until an empty message says the connection still holds. */
export const EMULATOR_SCREEN_STILL_MS = 5_000;
/** How long without a message, either way, until a side takes the connection for lost. */
export const EMULATOR_SCREEN_LOST_MS = 20_000;

/** The two limits changed, so Settings › Office limits and the Task pages read them again. */
export const androidEmulatorSettingsWebEventSchema = webEventSchema.extend({
  type: z.literal("android-emulator-settings.changed"),
});
export type AndroidEmulatorSettingsWebEvent = z.infer<typeof androidEmulatorSettingsWebEventSchema>;

/** Office action: Android emulators at once and their Idle time, in Settings › Office limits. */
export const SET_ANDROID_EMULATOR_SETTINGS_ACTION = officeAction({
  name: "set_android_emulator_settings",
  title: "Change the Android emulators' limits",
  description: `Sets how many Android emulators run at once, from ${ANDROID_EMULATORS_AT_ONCE.min} to ${ANDROID_EMULATORS_AT_ONCE.max}, and after how many minutes without use one is shut down, from ${ANDROID_EMULATOR_IDLE_MINUTES.min} to ${ANDROID_EMULATOR_IDLE_MINUTES.max}, both given whole, and answers the settings saved.`,
  input: androidEmulatorSettingsSchema,
  answer: androidEmulatorSettingsSchema,
  route: { method: "PUT", path: "/settings/android-emulators" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "android-emulators" }),
});

/** Devices' Office actions on Office settings, each declared above. */
export const ANDROID_EMULATOR_SETTINGS_OFFICE_ACTIONS = [
  SET_ANDROID_EMULATOR_SETTINGS_ACTION,
] as const;
