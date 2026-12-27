import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithToolBehind, toolBehind } from "../events/tool-behind.js";
import { TimerSchedule } from "./timer-schedule.js";

const DAY_MS = 1000;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TimerSchedule", () => {
  it("runs a daily job at once, in the background, then a day after each run", async () => {
    const schedule = new TimerSchedule(DAY_MS);
    const job = vi.fn<() => Promise<void>>(() => Promise.resolve());

    schedule.daily("a job", job);
    expect(job).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(job).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(DAY_MS - 1);
    expect(job).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(job).toHaveBeenCalledTimes(2);

    await schedule.beforeApplicationShutdown();
  });

  it("runs a job as nobody's doing, though a Shelf tool was behind the call that set it", async () => {
    const schedule = new TimerSchedule(DAY_MS);
    const behind: unknown[] = [];

    runWithToolBehind(
      { toolId: "tool-1", questionId: "question-1", name: "Morning report", version: 3 },
      () =>
        schedule.once("a job", new Date(), () => {
          behind.push(toolBehind());
          return Promise.resolve();
        }),
    );
    await vi.advanceTimersByTimeAsync(1);

    expect(behind).toEqual([undefined]);
    await schedule.beforeApplicationShutdown();
  });

  it("runs a repeating job at once, then its interval after each run ends", async () => {
    const schedule = new TimerSchedule(DAY_MS);
    const finishing: (() => void)[] = [];
    const job = vi.fn<() => Promise<void>>(
      () => new Promise((resolve) => void finishing.push(resolve)),
    );

    schedule.every("a job", 100, job);
    await vi.advanceTimersByTimeAsync(0);
    expect(job).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(job).toHaveBeenCalledTimes(1);
    finishing.shift()?.();
    await vi.advanceTimersByTimeAsync(99);
    expect(job).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(job).toHaveBeenCalledTimes(2);

    finishing.shift()?.();
    await schedule.beforeApplicationShutdown();
  });

  it("waits for a running job at shutdown, and runs none after", async () => {
    const schedule = new TimerSchedule(DAY_MS);
    const finishing: (() => void)[] = [];
    const job = vi.fn<() => Promise<void>>(
      () => new Promise((resolve) => void finishing.push(resolve)),
    );
    schedule.daily("a job", job);
    await vi.advanceTimersByTimeAsync(0);

    let shutDown = false;
    const shutdown = schedule.beforeApplicationShutdown().then(() => (shutDown = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(shutDown).toBe(false);
    for (const finish of finishing) finish();
    await shutdown;
    await vi.advanceTimersByTimeAsync(DAY_MS * 2);

    expect(job).toHaveBeenCalledTimes(1);
  });
});
