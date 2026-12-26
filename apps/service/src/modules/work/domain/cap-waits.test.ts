import { timeMark } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  capWaits,
  exceededDailyCaps,
  exceededRoutineCaps,
  exceededWindowCaps,
  pastRoutineCap,
  startWaitsForUsage,
  withStarted,
  type DailyCapsAtStart,
  type ExceededCap,
  type UsageAtStart,
  type WindowsAtStart,
} from "./cap-waits.js";
import type { EngineUsage } from "./usage-estimate.js";

const NOW = new Date(2026, 10, 2, 9, 0);
const IN_THREE_HOURS = new Date(2026, 10, 2, 12, 0);
const IN_HALF_AN_HOUR = new Date(2026, 10, 2, 9, 30);
const ENGINE_NAMES = new Map([
  ["claude-code", "Claude Code"],
  ["lab", "Lab"],
]);

function estimateOf(fiveHour: number | undefined): EngineUsage {
  return { engineId: "claude-code", tokens: 1000, windows: { fiveHour, sevenDay: 1 }, cost: 0.1 };
}

function claudeCode(
  percentUsed: number,
  resetsAt: Date | undefined,
  startedSinceReading = 0,
): WindowsAtStart {
  return {
    engineId: "claude-code",
    caps: { fiveHour: 90, sevenDay: undefined },
    reading: {
      readAt: new Date(2026, 10, 2, 8, 50),
      fiveHour: { percentUsed, resetsAt },
      sevenDay: { percentUsed: 99, resetsAt: new Date(2026, 10, 5, 14, 30) },
    },
    startedSinceReading: { fiveHour: startedSinceReading, sevenDay: 0 },
  };
}

function usage(windows: WindowsAtStart, estimate: EngineUsage | undefined): UsageAtStart {
  return {
    now: NOW,
    measures: ["tokens", "fiveHourWindow", "sevenDayWindow"],
    estimate: estimate ? [estimate] : [],
    windows: [windows],
    daily: [],
    engineNames: ENGINE_NAMES,
    usedUp: [],
  };
}

describe("exceededWindowCaps", () => {
  it("passes the cap with the reading, the Tasks started since it and this Task's estimate", () => {
    const exceeded = exceededWindowCaps(usage(claudeCode(80, IN_THREE_HOURS, 6), estimateOf(5)));

    expect(exceeded).toEqual([
      {
        engineId: "claude-code",
        words: `The Claude Code engine's 5-hour window would pass its 90% cap: 80% used, 6% expected of the Tasks started since it was read and 5% of this Task. It resets ${timeMark(IN_THREE_HOURS, "sentence")}.`,
        short: `5-hour window cap (90%) · resets ${timeMark(IN_THREE_HOURS, "short")}`,
        resetsAt: IN_THREE_HOURS,
      },
    ]);
  });

  it("names the day of a reset after today in the short reason", () => {
    const sevenDayCap = {
      ...claudeCode(10, IN_THREE_HOURS),
      caps: { fiveHour: undefined, sevenDay: 95 },
    };

    expect(exceededWindowCaps(usage(sevenDayCap, estimateOf(5)))).toEqual([
      expect.objectContaining({
        short: `7-day window cap (95%) · resets ${timeMark(new Date(2026, 10, 5, 14, 30), "short")}`,
      }),
    ]);
  });
});

function cap(resetsAt: Date): ExceededCap {
  return { engineId: "work", words: `Resets ${resetsAt.toISOString()}.`, short: "Cap", resetsAt };
}

describe("capWaits", () => {
  it("holds the Start with every cap it would pass, until the last of them resets", () => {
    expect(capWaits([cap(IN_HALF_AN_HOUR), cap(IN_THREE_HOURS)], NOW)).toEqual({
      waits: [
        { reason: `Resets ${IN_HALF_AN_HOUR.toISOString()}.`, short: "Cap", usage: true },
        { reason: `Resets ${IN_THREE_HOURS.toISOString()}.`, short: "Cap", usage: true },
      ],
      resetsAt: IN_THREE_HOURS,
    });
  });
});

const MIDNIGHT = new Date(2026, 10, 3);

function dailyCaps(
  caps: DailyCapsAtStart["caps"],
  today: number,
  inProgress: number,
  engineId: DailyCapsAtStart["engineId"] = "claude-code",
): DailyCapsAtStart {
  return {
    engineId,
    caps,
    today: { tokens: today, dollars: today / 1000 },
    inProgress: { tokens: inProgress, dollars: inProgress / 1000 },
  };
}

function dailyUsage(daily: DailyCapsAtStart, estimate: EngineUsage | undefined): UsageAtStart {
  return {
    now: NOW,
    measures: ["tokens", "cost"],
    estimate: estimate ? [estimate] : [],
    windows: [],
    daily: [daily],
    engineNames: ENGINE_NAMES,
    usedUp: [],
  };
}

describe("exceededDailyCaps", () => {
  const tokensCap = { tokens: 10_000, dollars: undefined };

  it("passes the cap with today's use, what is left of the Tasks in progress and this Task's", () => {
    const exceeded = exceededDailyCaps(dailyUsage(dailyCaps(tokensCap, 6000, 3500), estimateOf(5)));

    expect(exceeded).toEqual([
      {
        engineId: "claude-code",
        words: `The Claude Code engine's Daily cap of 10,000 tokens would be passed: 6,000 tokens used today, 3,500 tokens left of the estimates of the Tasks in progress and 1,000 tokens of this Task. It resets ${timeMark(MIDNIGHT, "sentence")}.`,
        short: `Daily cap (10,000 tokens) · resets ${timeMark(MIDNIGHT, "short")}`,
        resetsAt: MIDNIGHT,
      },
    ]);
  });
});

/** A Task of a Routine capped at 50% of the 5-hour window, on an engine with no cap of its own. */
function routineUsage(
  percentUsed: number,
  resetsAt: Date,
  estimate: EngineUsage | undefined,
): UsageAtStart {
  const windows = {
    ...claudeCode(percentUsed, resetsAt),
    caps: { fiveHour: 50, sevenDay: undefined },
  };
  return {
    ...usage(windows, estimate),
    measures: [],
    windows: [],
    routineCap: {
      windows: [windows],
      daily: [],
      dailyPercent: 50,
      uncappedEngines: [],
      resuming: false,
    },
  };
}

describe("exceededRoutineCaps", () => {
  it("holds nothing of a Task no Routine made", () => {
    expect(exceededRoutineCaps(usage(claudeCode(99, IN_THREE_HOURS), undefined))).toEqual([]);
  });

  it("passes the cap with this Task's estimate, whatever measures are ticked", () => {
    expect(exceededRoutineCaps(routineUsage(46, IN_THREE_HOURS, estimateOf(5)))).toEqual([
      {
        engineId: "claude-code",
        words: `The Routine's cap of 50% of the Claude Code engine's 5-hour window would be passed: 46% used, 0% expected of the Tasks started since it was read and 5% of this Task. It resets ${timeMark(IN_THREE_HOURS, "sentence")}.`,
        short: `Routine's cap (50% of the 5-hour window) · resets ${timeMark(IN_THREE_HOURS, "short")}`,
        resetsAt: IN_THREE_HOURS,
      },
    ]);
  });

  it("starts up to the cap with an estimate, and only below it without one", () => {
    expect(exceededRoutineCaps(routineUsage(45, IN_THREE_HOURS, estimateOf(5)))).toEqual([]);
    expect(exceededRoutineCaps(routineUsage(49, IN_THREE_HOURS, undefined))).toEqual([]);
    expect(exceededRoutineCaps(routineUsage(50, IN_THREE_HOURS, undefined))).toHaveLength(1);
  });

  it("counts a Task started in the same release", () => {
    const weighed = routineUsage(46, IN_THREE_HOURS, undefined);

    expect(exceededRoutineCaps(withStarted(weighed, [estimateOf(5)]))).toHaveLength(1);
  });

  it("waits for a reset within the hour too, unlike a Window cap", () => {
    const waits = startWaitsForUsage(routineUsage(60, IN_HALF_AN_HOUR, undefined));

    expect(waits).toMatchObject({
      waits: [
        {
          short: `Routine's cap (50% of the 5-hour window) · resets ${timeMark(IN_HALF_AN_HOUR, "short")}`,
          usage: true,
        },
      ],
      resetsAt: IN_HALF_AN_HOUR,
    });
  });

  it("is a share of the Daily cap, until midnight, on an engine with no usage windows", () => {
    const daily: DailyCapsAtStart = {
      engineId: "lab",
      caps: { tokens: 500, dollars: undefined },
      today: { tokens: 400, dollars: 0 },
      inProgress: { tokens: 100, dollars: 0 },
    };
    const midnight = new Date(2026, 10, 3);

    const exceeded = exceededRoutineCaps({
      ...routineUsage(0, IN_THREE_HOURS, undefined),
      routineCap: {
        windows: [],
        daily: [daily],
        dailyPercent: 50,
        uncappedEngines: [],
        resuming: false,
      },
    });

    expect(exceeded).toEqual([
      {
        engineId: "lab",
        words: `The Routine's cap of 500 tokens, 50% of the Lab engine's Daily cap, would be passed: 400 tokens used today, 100 tokens left of the estimates of the Tasks in progress, and this Task has no estimate. It resets ${timeMark(midnight, "sentence")}.`,
        short: `Routine's cap (50% of the Daily cap) · resets ${timeMark(midnight, "short")}`,
        resetsAt: midnight,
      },
    ]);
  });
});

/** A Routine capped at 500 tokens of the Lab engine's Daily cap, `tokens` of it used today. */
function labUsedToday(tokens: number): Pick<UsageAtStart, "now" | "routineCap"> {
  const daily: DailyCapsAtStart = {
    engineId: "lab",
    caps: { tokens: 500, dollars: undefined },
    today: { tokens, dollars: 0 },
    inProgress: { tokens: 900, dollars: 0 },
  };
  return {
    now: NOW,
    routineCap: {
      windows: [],
      daily: [daily],
      dailyPercent: 50,
      uncappedEngines: [],
      resuming: false,
    },
  };
}

describe("pastRoutineCap", () => {
  it("is past once the engine's use alone is over the cap, on that engine only", () => {
    const past = routineUsage(51, IN_THREE_HOURS, undefined);

    expect(pastRoutineCap(past, "claude-code")).toBe(true);
    expect(pastRoutineCap(past, "lab")).toBe(false);
    expect(pastRoutineCap(routineUsage(50, IN_THREE_HOURS, estimateOf(5)), "claude-code")).toBe(
      false,
    );
  });

  it("isn't past by a window that has reset, nor with no Routine's cap", () => {
    expect(pastRoutineCap(routineUsage(90, NOW, undefined), "claude-code")).toBe(false);
    expect(pastRoutineCap({ now: NOW }, "claude-code")).toBe(false);
  });

  it("weighs today's use against the share of a Daily cap", () => {
    expect(pastRoutineCap(labUsedToday(500), "lab")).toBe(false);
    expect(pastRoutineCap(labUsedToday(501), "lab")).toBe(true);
  });
});

it("says when a Parked Task's resume goes on, held by its Routine's cap", () => {
  const { routineCap, ...rest } = routineUsage(60, IN_THREE_HOURS, undefined);
  const [exceeded] = exceededRoutineCaps({
    ...rest,
    routineCap: routineCap && { ...routineCap, resuming: true },
  });

  expect(exceeded?.short).toBe(
    `Routine's cap (50% of the 5-hour window) · resumes ${timeMark(IN_THREE_HOURS, "short")}`,
  );
});
