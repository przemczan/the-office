import { describe, expect, it } from "vitest";
import type { BasicStats, FullStats } from "../../../telemetry/index.js";
import { TelemetryOfficeStats } from "./telemetry-office-stats.js";

const QUERY = { range: "7d", split: "model" } as const;

function statsAnswering(full: object): TelemetryOfficeStats {
  const read = async () => full;
  return new TelemetryOfficeStats({} as BasicStats, { read } as unknown as FullStats);
}

describe("Stats over time for a tool", () => {
  it.each(["not-on", "starting", "failed", "unreachable", "rejected", "no-data"])(
    "are nothing, without Grafana's address, while it is %s",
    async (state) => {
      const stats = statsAnswering({ state, address: "http://127.0.0.1:3300", problem: "Down." });
      expect(await stats.overTime(QUERY, "all")).toBeUndefined();
    },
  );

  it("count an Initiative in the Project of each Task it paid for, one that left it included", async () => {
    const spend = { tokens: 1, estimatedCostUsd: 1 };
    const stats = statsAnswering({
      state: "full",
      usage: [],
      costliestTasks: [],
      costliestInitiatives: [
        { ...spend, initiativeId: "i1", projectIds: ["a"], tasks: [{ projectId: "b" }] },
      ],
    });
    expect((await stats.overTime(QUERY, "all"))?.costliestInitiatives).toEqual([
      { ...spend, initiativeId: "i1", projectIds: ["a", "b"] },
    ]);
  });
});
