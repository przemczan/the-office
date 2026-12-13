import { describe, expect, it } from "vitest";
import { readyRecords, type RecordWait, type WaitRecord } from "./waits-for.js";
import { AT, idea, initiative, wait } from "./waits-for.fixtures.js";

const later = (minutes: number): Date => new Date(AT.getTime() + minutes * 60_000);

const records = (...all: WaitRecord[]): ReadonlyMap<string, WaitRecord> =>
  new Map(all.map((record) => [record.id, record]));

const addedAt = (record: RecordWait, at: Date): RecordWait => ({ ...record, addedAt: at });

describe("readyRecords", () => {
  const auth = initiative("auth", "New auth", { state: "done", endedAt: later(10) });
  const billing = initiative("billing", "Billing", { state: "dropped", endedAt: later(20) });
  const sync = initiative("sync", "Offline sync");
  const darkMode = idea("dark", "Dark mode", { projectIds: ["web"] });

  it("is ready once every record it waits for is Done or Dropped, since the last of them ended", () => {
    const ready = readyRecords(
      [wait(darkMode, auth), wait(darkMode, billing)],
      records(darkMode, auth, billing),
    );

    expect(ready).toEqual([{ ...darkMode, readySince: later(20) }]);
  });

  it("is not ready while one record it waits for still holds it back", () => {
    const ready = readyRecords(
      [wait(darkMode, auth), wait(darkMode, sync)],
      records(darkMode, auth, sync),
    );

    expect(ready).toEqual([]);
  });

  it("is not ready while it waits for a new Idea", () => {
    const report = idea("report", "Weekly report");

    expect(readyRecords([wait(sync, report)], records(sync, report))).toEqual([]);
  });

  it("counts a wait for a Dropped Idea as met", () => {
    const report = idea("report", "Weekly report", { state: "dropped", endedAt: later(5) });

    expect(readyRecords([wait(sync, report)], records(sync, report))).toEqual([
      { ...sync, readySince: later(5) },
    ]);
  });

  it("dates a wait added after its record ended by when it was added", () => {
    const ready = readyRecords([addedAt(wait(sync, auth), later(30))], records(sync, auth));

    expect(ready).toEqual([{ ...sync, readySince: later(30) }]);
  });

  it("leaves out a record that waits for nothing", () => {
    expect(readyRecords([], records(sync, darkMode, auth))).toEqual([]);
  });

  it("names every ready record, Ideas and Initiatives alike, whatever their own state", () => {
    const shaping = initiative("shaping", "Shaping one", { state: "shaping" });
    const ready = readyRecords(
      [wait(darkMode, auth), wait(shaping, billing)],
      records(darkMode, shaping, auth, billing),
    );

    expect(ready.map(({ id }) => id)).toEqual(["dark", "shaping"]);
  });
});
