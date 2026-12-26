import { Injectable } from "@nestjs/common";
import { BasicStats, FullStats } from "../../../telemetry/index.js";
import {
  OfficeStats,
  type FiguresOverTime,
  type OverTimeQuery,
  type ReadProjects,
  type WeekFigures,
} from "../../ports/office-records.js";

@Injectable()
export class TelemetryOfficeStats extends OfficeStats {
  constructor(
    private readonly basic: BasicStats,
    private readonly full: FullStats,
  ) {
    super();
  }

  async thisWeek(projects: ReadProjects): Promise<WeekFigures> {
    const { days, ...week } = await this.basic.read(projects);
    return {
      weekStartsAt: week.weekStartsAt,
      tasksDone: week.tasksDone,
      stageRetries: week.stageRetries,
      topTasks: week.topTasks,
      // A day's count can come out below zero, which the Stats page shows as 0 too.
      days: days.map(({ day, tokens }) => ({
        day,
        tokens: {
          input: Math.max(0, tokens.input),
          output: Math.max(0, tokens.output),
          cacheRead: Math.max(0, tokens.cacheRead),
          cacheCreation: Math.max(0, tokens.cacheCreation),
        },
      })),
    };
  }

  async overTime(
    query: OverTimeQuery,
    projects: ReadProjects,
  ): Promise<FiguresOverTime | undefined> {
    const read = await this.full.read(query, projects);
    if (read.state !== "full") return undefined;
    return {
      from: read.from,
      to: read.to,
      usage: read.usage,
      costliestTasks: read.costliestTasks,
      costliestInitiatives: read.costliestInitiatives.map(
        ({ initiativeId, projectIds, tasks, tokens, estimatedCostUsd }) => ({
          initiativeId,
          // A Task that left the Initiative, or its Project, still counts in what it cost.
          projectIds: [...new Set([...projectIds, ...tasks.map(({ projectId }) => projectId)])],
          tokens,
          estimatedCostUsd,
        }),
      ),
    };
  }
}
