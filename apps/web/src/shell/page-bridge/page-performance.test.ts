import { pagePerformanceResultSchema } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { summarisedPerformance } from "./page-performance.ts";

describe("the page performance summary", () => {
  it("summarises a sample in the contract's shape", () => {
    const result = summarisedPerformance({
      sampledMs: 3001,
      longTasks: [{ duration: 80 }, { duration: 120 }],
      longAnimationFrames: Array.from({ length: 8 }, (_, each) => ({
        startTime: each * 100,
        duration: 60 + each,
        blockingDuration: 10,
        scripts: [
          {
            sourceURL: "https://example.com/app.js?token=abcdefghijklmnopqrstuvwxyz",
            sourceFunctionName: "render",
            invoker: "button.onclick",
            duration: 40,
          },
        ],
      })),
      frameIntervals: [16, 16, 33, 120],
      animationTargets: ["div.live-dot", "div.live-dot", "span"],
      memory: { used: 10_485_760, total: 20_971_520, limit: 104_857_600 },
      domNodeCount: 900,
    });
    expect(pagePerformanceResultSchema.safeParse(result).success).toBe(true);
    expect(result.longTasks).toEqual({ count: 2, totalMs: 200 });
    expect(result.longAnimationFrames?.top).toHaveLength(5);
    expect(result.longAnimationFrames?.top[0]?.durationMs).toBe(67);
    expect(result.longAnimationFrames?.top[0]?.scripts[0]?.sourceUrl).not.toContain(
      "abcdefghijklmnop",
    );
    expect(result.frameRate.histogram.map(({ frames }) => frames)).toEqual([2, 1, 0, 0, 1]);
    expect(result.animations.top[0]).toEqual({ target: "div.live-dot", count: 2 });
    expect(result.memory?.usedJsHeapMegabytes).toBe(10);
  });

  it("says null where the browser has no Long Animation Frames or memory", () => {
    const result = summarisedPerformance({
      sampledMs: 1000,
      longTasks: [],
      longAnimationFrames: null,
      frameIntervals: [],
      animationTargets: [],
      memory: null,
      domNodeCount: 1,
    });
    expect(pagePerformanceResultSchema.safeParse(result).success).toBe(true);
    expect(result.frameRate.averageFps).toBe(0);
  });
});
