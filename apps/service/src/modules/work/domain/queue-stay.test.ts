import { describe, expect, it } from "vitest";
import { withQueueWait } from "./queue.js";

const JOINED = new Date("2026-12-22T09:12:00Z");
const LATER = new Date("2026-12-22T09:20:00Z");
const DESKS = { reasons: ["Every desk is taken: 3 of 3."], shortReasons: ["No free desk"] };

describe("a stay in the queue", () => {
  it("begins with why the Task waits as it joins", () => {
    expect(withQueueWait([], DESKS, JOINED)).toEqual([{ from: JOINED.toISOString(), ...DESKS }]);
  });

  it("keeps no new wait while the short reasons stay the same", () => {
    const waits = withQueueWait([], DESKS, JOINED);
    const reworded = { ...DESKS, reasons: ["Every desk is taken: 4 of 4."] };
    expect(withQueueWait(waits, reworded, LATER)).toBe(waits);
  });

  it("adds a wait from when the short reasons changed", () => {
    const alarm = { reasons: ["The fire alarm is on."], shortReasons: ["Fire alarm"] };
    expect(withQueueWait(withQueueWait([], DESKS, JOINED), alarm, LATER)).toEqual([
      { from: JOINED.toISOString(), ...DESKS },
      { from: LATER.toISOString(), ...alarm },
    ]);
  });
});
