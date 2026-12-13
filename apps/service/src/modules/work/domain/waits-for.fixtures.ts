import type { RecordWait, WaitRecord, WaitsHeld } from "./waits-for.js";
import { WaitRefused } from "./waits-for.js";
import { ANN_LEE } from "./work.fixtures.js";

export const AT = new Date("2026-12-01T09:00:00.000Z");

export function initiative(id: string, name: string, fields: Partial<WaitRecord> = {}): WaitRecord {
  return {
    kind: "initiative",
    id,
    name,
    state: "active",
    archived: false,
    projectIds: [],
    ...fields,
  };
}

export function idea(id: string, name: string, fields: Partial<WaitRecord> = {}): WaitRecord {
  return { kind: "idea", id, name, state: "new", archived: false, projectIds: [], ...fields };
}

export function wait(waiting: WaitRecord, waitsFor: WaitRecord): RecordWait {
  return {
    waiting: { kind: waiting.kind, id: waiting.id },
    waitsFor: { kind: waitsFor.kind, id: waitsFor.id },
    addedAt: AT,
    addedBy: ANN_LEE,
  };
}

export function held(
  records: readonly WaitRecord[],
  waits: readonly RecordWait[] = [],
  tasks: WaitsHeld["tasks"] = [],
): WaitsHeld {
  return { records: new Map(records.map((record) => [record.id, record])), waits, tasks };
}

export function refusalOf(act: () => unknown): readonly string[] {
  try {
    act();
  } catch (error) {
    if (error instanceof WaitRefused) return error.reasons;
    throw error;
  }
  throw new Error("Not refused");
}
