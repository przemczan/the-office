import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  alsoKindWords,
  alsoWords,
  coversSeveralDays,
  foldsByItself,
  hasLongWait,
  lanesOf,
  lengthWords,
  longestIndex,
  planningWords,
  rangeWords,
  sentenceWords,
  shareWords,
  shownStretches,
  startNoteWords,
  stretchName,
  stretchTimesWords,
  totalsOf,
  wholeWords,
} from "./task-timeline-words.ts";
import { aStart, aStretch, at, READ_AT, TIMELINE_STAGES } from "./task-timeline.fixtures.ts";

const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(READ_AT);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("lengthWords", () => {
  it.each([
    [0, "0 min"],
    [20_000, "<1 min"],
    [50 * MINUTE, "50 min"],
    [120 * MINUTE, "2 h"],
    [372 * MINUTE, "6 h 12 min"],
    [24 * 60 * MINUTE, "1 d"],
    [28 * 60 * MINUTE, "1 d 4 h"],
  ])("words %i ms as %s", (milliseconds, words) => {
    expect(lengthWords(milliseconds)).toBe(words);
  });
});

describe("the totals and the sentence", () => {
  it("adds each kind up, the waits with the longest first", () => {
    const { whole, ran, kinds, waits } = totalsOf(aStart());
    expect(lengthWords(whole)).toBe("6 h 12 min");
    expect(lengthWords(ran)).toBe("50 min");
    expect(kinds.map(({ kind }) => kind)).toEqual([
      "working",
      "retrying",
      "waiting-on-you",
      "queued",
      "paused",
    ]);
    expect(waits.map(({ kind }) => kind)).toEqual(["waiting-on-you", "paused", "queued"]);
    expect(kinds.reduce((sum, { length }) => sum + length, 0)).toBe(whole);
    expect(shareWords(1, whole)).toBe("<1%");
  });

  it("says one wait took more than half of it", () => {
    expect(sentenceWords(aStart())).toBe(
      "Mostly waiting on you: 4 h 11 min of 6 h 12 min. Its Stages ran for 50 min.",
    );
  });

  it("says its Stages ran for more than half of it", () => {
    const start = aStart({
      to: at("11:12"),
      stretches: [
        aStretch("working", at("09:12"), at("10:34")),
        aStretch("paused", at("10:34"), at("11:12")),
      ],
    });
    expect(sentenceWords(start)).toBe("Mostly working: its Stages ran for 1 h 22 min of 2 h.");
  });

  it("names the two longest waits when nothing took more than half, or the one there is", () => {
    const start = aStart({
      to: at("11:04"),
      running: true,
      stretches: [
        aStretch("queued", at("09:12"), at("09:43"), { stageKey: null, round: null }),
        aStretch("working", at("09:43"), at("10:29")),
        aStretch("waiting-on-you", at("10:29"), at("10:55")),
        aStretch("paused", at("10:55"), at("11:04")),
      ],
    });
    expect(sentenceWords(start)).toBe(
      "1 h 52 min so far. Its Stages ran for 46 min; it was queued for 31 min and waiting on you for 26 min.",
    );
    const half = aStart({
      to: at("10:12"),
      stretches: [
        aStretch("queued", at("09:12"), at("09:42")),
        aStretch("working", at("09:42"), at("10:12")),
      ],
    });
    expect(sentenceWords(half)).toBe("1 h. Its Stages ran for 30 min; it was queued for 30 min.");
  });

  it("tells a start read as it began", () => {
    const start = aStart({ to: at("09:12"), running: true, stretches: [] });
    expect(sentenceWords(start)).toBe("0 min so far. Its Stages ran for 0 min.");
  });

  it("says what it covers, until now while it runs", () => {
    expect(rangeWords(aStart())).toBe("Tue 22 Dec, 09:12 to 15:24");
    expect(rangeWords(aStart({ running: true }))).toBe("Tue 22 Dec, 09:12 until now");
    expect(rangeWords(aStart({ to: at("08:05", 1) }))).toBe("Tue 22 Dec 09:12 to Wed 23 Dec 08:05");
    expect(wholeWords(aStart({ running: true }))).toBe("6 h 12 min so far");
  });

  it("says how long Planning took, and who started it over", () => {
    expect(planningWords(aStart())).toBe(
      "Planning took 48 min before that. It isn't in these figures.",
    );
    expect(planningWords(aStart({ planning: [] }))).toBeUndefined();
    expect(startNoteWords(aStart({ startedOver: { by: "Ann", at: at("09:12") } }))).toBe(
      "Started over by Ann at 09:12. Each start has its own figures.",
    );
  });
});

describe("the stretches shown", () => {
  const stretches = shownStretches(aStart(), TIMELINE_STAGES, false);

  it("puts Planning before them once it is shown, never picked first", () => {
    const withPlanning = shownStretches(aStart(), TIMELINE_STAGES, true);
    expect(withPlanning).toHaveLength(stretches.length + 1);
    expect(withPlanning[0]?.kind).toBe("planning");
    expect(longestIndex(stretches)).toBe(3);
    expect(longestIndex(withPlanning)).toBe(4);
    const short = aStart({ stretches: [aStretch("working", at("09:12"), at("09:20"))] });
    expect(longestIndex(shownStretches(short, TIMELINE_STAGES, true))).toBe(1);
  });

  it("gives a lane to each place in the order the walk reached them", () => {
    const withPlanning = shownStretches(aStart(), TIMELINE_STAGES, true);
    expect(lanesOf(withPlanning, TIMELINE_STAGES).map(({ name, note }) => [name, note])).toEqual([
      ["Planning", "48 min"],
      ["In the queue", "18 min"],
      ["Implement", "2 rounds · 50 min"],
      ["Your review", "1 round"],
    ]);
  });

  it("keeps the queue apart from a Stage whose key is queue", () => {
    const start = aStart({
      stretches: [
        aStretch("queued", at("09:12"), at("09:30"), { stageKey: null, round: null }),
        aStretch("working", at("09:30"), at("10:00"), { stageKey: "queue" }),
      ],
    });
    expect(lanesOf(shownStretches(start, [], false), [])).toHaveLength(2);
  });

  it("offers folding for a wait over an hour, on by itself over a day", () => {
    expect(hasLongWait(stretches)).toBe(true);
    const ran = aStart({ stretches: [aStretch("working", at("09:12"), at("12:00"))] });
    expect(hasLongWait(shownStretches(ran, [], false))).toBe(false);
    const plannedEarlier = { ...ran, planning: [{ from: at("06:00"), to: at("07:00") }] };
    expect(hasLongWait(shownStretches(plannedEarlier, [], true))).toBe(true);
    expect(foldsByItself(aStart())).toBe(false);
    expect(foldsByItself(aStart({ to: at("09:13", 1) }))).toBe(true);
  });

  it("names a stretch by its place, kind, length and times", () => {
    const gate = stretches[3];
    if (!gate) throw new Error("There is no fourth stretch.");
    expect(stretchName(gate, false)).toBe(
      "Your review: Waiting on you, 3 h 19 min, 10:52 to 14:11",
    );
    expect(stretchTimesWords(gate, true)).toBe("10:52 to 14:11, Tue 22 Dec");
    expect(stretchTimesWords({ ...gate, to: at("08:05", 1) }, true)).toBe(
      "Tue 22 Dec 10:52 to Wed 23 Dec 08:05",
    );
    expect(coversSeveralDays(stretches)).toBe(false);
  });

  it("tells the other reasons that held, and when, unless it was the whole time", () => {
    const paused = stretches[5];
    const [also] = paused?.also ?? [];
    if (!paused || !also) throw new Error("The pause has no other reason.");
    expect(alsoKindWords(paused)).toBe("Waiting on you");
    expect(alsoWords(also, paused)).toBe("Also waiting on you, 14:40 to 15:00");
    expect(alsoWords({ ...also, from: paused.from, to: paused.to }, paused)).toBe(
      "Also waiting on you",
    );
  });
});
