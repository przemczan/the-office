import { DomainEvent } from "../../../platform/events/domain-event.js";

/** Settings › Office limits' Android emulators (spec §2.13.1, Defaults). */
export interface AndroidEmulatorSettings {
  /** How many may be Starting, Connected or Waiting for the run environment together. */
  readonly emulatorsAtOnce: number;
  /** Minutes without use before one is shut down. */
  readonly idleMinutes: number;
}

export const ANDROID_EMULATORS_AT_ONCE_BOUNDS = { min: 1, max: 4 } as const;
export const ANDROID_EMULATOR_IDLE_MINUTES_BOUNDS = { min: 5, max: 120 } as const;

export const DEFAULT_ANDROID_EMULATOR_SETTINGS: AndroidEmulatorSettings = {
  emulatorsAtOnce: 1,
  idleMinutes: 15,
};

/** Settings out of their bounds, with every reason in the cards' words. */
export class AndroidEmulatorSettingsRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "AndroidEmulatorSettingsRefused";
  }
}

/** Android emulators at once or their Idle time changed. */
export class AndroidEmulatorSettingsChanged extends DomainEvent {}

/** Every problem with the settings, in the cards' words. */
export function emulatorSettingsProblems(settings: AndroidEmulatorSettings): string[] {
  const atOnce = ANDROID_EMULATORS_AT_ONCE_BOUNDS;
  const idle = ANDROID_EMULATOR_IDLE_MINUTES_BOUNDS;
  const problems: string[] = [];
  if (!isWholeWithin(settings.emulatorsAtOnce, atOnce)) {
    problems.push(
      `Android emulators at once is a whole number from ${atOnce.min} to ${atOnce.max}.`,
    );
  }
  if (!isWholeWithin(settings.idleMinutes, idle)) {
    problems.push(
      `The Android emulators' Idle time is a whole number of minutes from ${idle.min} to ${idle.max}.`,
    );
  }
  return problems;
}

function isWholeWithin(
  value: number,
  { min, max }: { readonly min: number; readonly max: number },
): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}
