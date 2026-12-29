import type { ConnectedDevice } from "./connected-device.js";

const BYTES_PER_GB = 1024 ** 3;

/** What a turn needs free on the workstation, in GB (spec §2.13.1, "Its size"). */
export const EMULATOR_NEEDS_GB = { memory: 6, disk: 8 } as const;

/** The workstation's memory, and the disk the emulators' folder is on. */
export interface WorkstationRoom {
  readonly memoryBytes: number;
  readonly freeMemoryBytes: number;
  readonly freeDiskBytes: number;
}

/** Why the first in line has no turn (spec §2.13.1, "A turn"), and so nobody behind it either. */
export type TurnWaitsFor =
  | { readonly kind: "all-clear" }
  | { readonly kind: "emulators" }
  | { readonly kind: "memory" | "disk"; readonly neededGb: number; readonly freeGb: number };

export interface TurnsNow {
  readonly fireAlarmOn: boolean;
  /** How many emulators take a place, those Starting among them. */
  readonly running: number;
  readonly starting: number;
  readonly atOnce: number;
  readonly room: WorkstationRoom;
}

/** The first thing the line waits for; undefined when the first in it may start. */
export function whatTheLineWaitsFor(now: TurnsNow): TurnWaitsFor | undefined {
  if (now.fireAlarmOn) return { kind: "all-clear" };
  if (now.running >= now.atOnce) return { kind: "emulators" };
  return (
    shortOf("memory", now.room.freeMemoryBytes, now.starting) ??
    shortOf("disk", now.room.freeDiskBytes, now.starting)
  );
}

/** One Starting hasn't taken all it will yet, so it counts as having taken a whole turn's need. */
function shortOf(
  kind: "memory" | "disk",
  freeBytes: number,
  starting: number,
): TurnWaitsFor | undefined {
  const neededGb = EMULATOR_NEEDS_GB[kind];
  const freeGb = Math.max(0, freeBytes / BYTES_PER_GB - starting * neededGb);
  // Rounded down, so what is short never reads as enough.
  return freeGb < neededGb ? { kind, neededGb, freeGb: Math.floor(freeGb * 10) / 10 } : undefined;
}

export function gbOf(bytes: number): number {
  return Math.round((bytes / BYTES_PER_GB) * 10) / 10;
}

/** First come, first served, whoever asked. */
export function byTurn(one: ConnectedDevice, other: ConnectedDevice): number {
  return (
    one.connectedAt.getTime() - other.connectedAt.getTime() || one.id.localeCompare(other.id, "en")
  );
}
