import { describe, expect, it } from "vitest";
import {
  axisTicks,
  layTimeAxis,
  midnightsOn,
  roundTimesOn,
  type FoldableSpan,
} from "./time-axis.ts";

const HOUR = 3_600_000;
/** 22 December 2026 in the zone the tests run in, as the axis reads the reader's own. */
const at = (day: number, hour: number, minute = 0): number =>
  new Date(2026, 11, day, hour, minute).getTime();
const span = (from: number, to: number, foldable = false): FoldableSpan => ({ from, to, foldable });
const clock = (instant: number): string => new Date(instant).toTimeString().slice(0, 5);

describe("layTimeAxis", () => {
  it("draws spans and the gap between them to scale", () => {
    const axis = layTimeAxis([span(at(22, 8), at(22, 9)), span(at(22, 11), at(22, 12))], undefined);

    expect(axis.pieces.map(({ left, width }) => [left, width])).toEqual([
      [0, 25],
      [25, 50],
      [75, 25],
    ]);
    expect(axis.placeOf(at(22, 10))).toBe(50);
  });

  it("folds only what may be folded and is longer than asked", () => {
    const axis = layTimeAxis(
      [
        span(at(22, 8), at(22, 10)),
        span(at(22, 10), at(22, 11), true),
        span(at(22, 11), at(23, 8), true),
        span(at(23, 8), at(23, 9)),
      ],
      HOUR,
    );

    expect(axis.pieces.map(({ folded }) => folded)).toEqual([false, false, true, false]);
    const folded = axis.pieces[2]!;
    expect(folded.width).toBeCloseTo((0.6 / 4.6) * 100);
    expect(axis.placeOf(at(23, 9))).toBeCloseTo(100);
  });

  it("places what falls outside it at its ends, and nothing on an empty axis", () => {
    const axis = layTimeAxis([span(at(22, 8), at(22, 9))], undefined);

    expect([axis.placeOf(at(22, 7)), axis.placeOf(at(22, 10))]).toEqual([0, 100]);
    expect(layTimeAxis([], HOUR).placeOf(at(22, 8))).toBe(0);
  });
});

describe("the axis's times", () => {
  it("has a line at each midnight, those within a folded span too", () => {
    const axis = layTimeAxis([span(at(22, 20), at(25, 8), true)], HOUR);

    expect(midnightsOn(axis)).toEqual([at(23, 0), at(24, 0), at(25, 0)]);
  });

  it("steps at round times that leave room, and none within what is folded", () => {
    const axis = layTimeAxis([span(at(22, 9, 12), at(22, 15, 24))], undefined);

    expect(roundTimesOn(axis, 800).map(clock)).toEqual([
      "10:00",
      "11:00",
      "12:00",
      "13:00",
      "14:00",
      "15:00",
    ]);

    const folded = layTimeAxis(
      [span(at(22, 9), at(22, 10)), span(at(22, 10), at(22, 20), true)],
      HOUR,
    );
    expect(roundTimesOn(folded, 300).map(clock)).toEqual(["09:30"]);
  });

  it("names its start, its end and the round times with room between", () => {
    const axis = layTimeAxis([span(at(22, 9, 12), at(22, 15, 24))], undefined);

    expect(axisTicks(axis, { widthPx: 800, goesOn: false }).map(({ at: tick }) => clock(tick)))
      // 15:00 is too near the end.
      .toEqual(["09:12", "10:00", "11:00", "12:00", "13:00", "14:00", "15:24"]);
  });

  it("names the day it starts on and where a folded span lands on another", () => {
    const axis = layTimeAxis(
      [
        span(at(22, 15), at(22, 17)),
        span(at(22, 17), at(23, 8), true),
        span(at(23, 8), at(23, 10)),
      ],
      HOUR,
    );

    const days = axisTicks(axis, { widthPx: 800, goesOn: false }).filter(
      ({ namesDay }) => namesDay,
    );
    expect(days.map(({ at: tick }) => tick)).toEqual([at(22, 15), at(23, 8)]);
  });

  it("leaves the end to the present while it goes on", () => {
    const axis = layTimeAxis([span(at(22, 9), at(22, 11))], undefined);

    const ticks = axisTicks(axis, { widthPx: 800, goesOn: true });
    expect(ticks.map(({ at: tick }) => clock(tick))).not.toContain("11:00");
    expect(ticks.every(({ left }) => left < 89)).toBe(true);
  });

  it("steps by days when weeks are drawn to scale", () => {
    const axis = layTimeAxis([span(at(1, 9), at(29, 9))], undefined);

    const times = roundTimesOn(axis, 700);
    expect(times.length).toBeGreaterThan(3);
    expect(times.length).toBeLessThan(10);
    expect(times.every((time) => clock(time) === "00:00")).toBe(true);
  });
});
