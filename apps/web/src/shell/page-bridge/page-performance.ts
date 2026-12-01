import {
  PAGE_PERFORMANCE_DEFAULT_SECONDS,
  PAGE_PERFORMANCE_MAX_SECONDS,
  type pagePerformanceResultSchema,
} from "@the-office/contracts";
import type { z } from "zod";
import { describedElement } from "./read-page.ts";
import { capped, redactedUrl } from "./redaction.ts";

export type PagePerformance = z.infer<typeof pagePerformanceResultSchema>;

const TOP_FRAMES = 5;
const TOP_SCRIPTS = 4;
const TOP_TARGETS = 8;

/** What a sample saw, before it is summarised. */
export interface PerformanceSample {
  readonly sampledMs: number;
  readonly longTasks: readonly { readonly duration: number }[];
  /** Null where the browser has no Long Animation Frames. */
  readonly longAnimationFrames:
    | readonly {
        readonly startTime: number;
        readonly duration: number;
        readonly blockingDuration: number;
        readonly scripts: readonly {
          readonly sourceURL: string;
          readonly sourceFunctionName: string;
          readonly invoker: string;
          readonly duration: number;
        }[];
      }[]
    | null;
  /** The time between one animation frame and the next, in ms. */
  readonly frameIntervals: readonly number[];
  readonly animationTargets: readonly string[];
  readonly memory: { readonly used: number; readonly total: number; readonly limit: number } | null;
  readonly domNodeCount: number;
}

const FRAME_BUCKETS = [
  { label: "up to 17 ms (60 fps)", upTo: 17 },
  { label: "17 to 34 ms (30 to 60 fps)", upTo: 34 },
  { label: "34 to 50 ms (20 to 30 fps)", upTo: 50 },
  { label: "50 to 100 ms (10 to 20 fps)", upTo: 100 },
  { label: "over 100 ms (under 10 fps)", upTo: Infinity },
] as const;

const total = (values: readonly number[]): number => values.reduce((sum, each) => sum + each, 0);
const round = (value: number): number => Math.round(value * 10) / 10;
const MEGABYTE = 1024 * 1024;

/** A sample as the result the Agent reads: counts, totals, the worst few and a histogram. */
export function summarisedPerformance(sample: PerformanceSample): PagePerformance {
  const histogram = FRAME_BUCKETS.map(({ label }) => ({ label, frames: 0 }));
  for (const interval of sample.frameIntervals) {
    const index = FRAME_BUCKETS.findIndex(({ upTo }) => interval <= upTo);
    histogram[index]!.frames += 1;
  }
  const frameMs = total(sample.frameIntervals);
  const targets = new Map<string, number>();
  for (const target of sample.animationTargets) targets.set(target, (targets.get(target) ?? 0) + 1);
  const frames = sample.longAnimationFrames;
  return {
    sampledMs: Math.round(sample.sampledMs),
    longTasks: {
      count: sample.longTasks.length,
      totalMs: round(total(sample.longTasks.map(({ duration }) => duration))),
    },
    longAnimationFrames:
      frames === null
        ? null
        : {
            count: frames.length,
            totalMs: round(total(frames.map(({ duration }) => duration))),
            top: frames
              .toSorted((a, b) => b.duration - a.duration)
              .slice(0, TOP_FRAMES)
              .map((frame) => ({
                startedAtMs: Math.round(frame.startTime),
                durationMs: round(frame.duration),
                blockingMs: round(frame.blockingDuration),
                scripts: frame.scripts
                  .toSorted((a, b) => b.duration - a.duration)
                  .slice(0, TOP_SCRIPTS)
                  .map((script) => ({
                    sourceUrl: script.sourceURL === "" ? "" : redactedUrl(script.sourceURL),
                    functionName: capped(script.sourceFunctionName, 100),
                    invoker: capped(script.invoker, 150),
                    durationMs: round(script.duration),
                  })),
              })),
          },
    frameRate: {
      frames: sample.frameIntervals.length,
      averageFps: frameMs > 0 ? round((sample.frameIntervals.length * 1000) / frameMs) : 0,
      histogram,
    },
    animations: {
      count: sample.animationTargets.length,
      top: [...targets]
        .toSorted((a, b) => b[1] - a[1])
        .slice(0, TOP_TARGETS)
        .map(([target, count]) => ({ target, count })),
    },
    memory:
      sample.memory === null
        ? null
        : {
            usedJsHeapMegabytes: round(sample.memory.used / MEGABYTE),
            totalJsHeapMegabytes: round(sample.memory.total / MEGABYTE),
            jsHeapLimitMegabytes: round(sample.memory.limit / MEGABYTE),
          },
    domNodeCount: sample.domNodeCount,
  };
}

/** Samples the page for `seconds`, then summarises; the page keeps running as it was. */
export async function samplePagePerformance(
  seconds = PAGE_PERFORMANCE_DEFAULT_SECONDS,
): Promise<PagePerformance> {
  const duration = Math.min(Math.max(seconds, 1), PAGE_PERFORMANCE_MAX_SECONDS) * 1000;
  const longTasks: PerformanceEntry[] = [];
  const longFrames: PerformanceEntry[] = [];
  const observers: { observer: PerformanceObserver; into: PerformanceEntry[] }[] = [];
  const supported =
    typeof PerformanceObserver === "undefined" ? [] : PerformanceObserver.supportedEntryTypes;
  const observe = (type: string, into: PerformanceEntry[]): void => {
    try {
      const observer = new PerformanceObserver((list) => into.push(...list.getEntries()));
      observer.observe({ type, buffered: false });
      observers.push({ observer, into });
    } catch {
      // The browser doesn't offer it.
    }
  };
  if (supported.includes("longtask")) observe("longtask", longTasks);
  if (supported.includes("long-animation-frame")) observe("long-animation-frame", longFrames);

  const intervals: number[] = [];
  const startedAt = performance.now();
  let last: number | undefined;
  await new Promise<void>((done) => {
    const tick = (now: number): void => {
      if (last !== undefined) intervals.push(now - last);
      last = now;
      if (performance.now() - startedAt >= duration) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // A hidden tab runs no frames: the sample still ends.
    setTimeout(done, duration + 500);
  });
  for (const { observer, into } of observers) {
    into.push(...observer.takeRecords());
    observer.disconnect();
  }
  const sampledMs = performance.now() - startedAt;
  const running = (document.getAnimations?.() ?? []).filter(
    ({ playState }) => playState === "running",
  );
  const memory = (
    performance as unknown as {
      memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
    }
  ).memory;
  return summarisedPerformance({
    sampledMs,
    longTasks,
    longAnimationFrames: supported.includes("long-animation-frame")
      ? (longFrames as unknown as NonNullable<PerformanceSample["longAnimationFrames"]>)
      : null,
    frameIntervals: intervals,
    animationTargets: running.map(({ effect }) => {
      const target = (effect as KeyframeEffect | null)?.target;
      return target instanceof Element ? describedElement(target) : "(no element)";
    }),
    memory: memory
      ? {
          used: memory.usedJSHeapSize,
          total: memory.totalJSHeapSize,
          limit: memory.jsHeapSizeLimit,
        }
      : null,
    domNodeCount: document.querySelectorAll("*").length,
  });
}
