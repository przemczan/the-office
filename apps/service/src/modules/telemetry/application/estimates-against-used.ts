import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { StatsProjectFilter } from "../domain/basic-stats.js";
import {
  estimatedTasksOf,
  estimatesSince,
  usedTokensByTask,
  type EstimatedTask,
  type EstimatesRange,
  type LeftOutTasks,
} from "../domain/estimates.js";
import { PipelineNames } from "../ports/pipeline-names.js";
import { StageRunTotals } from "../ports/stage-run-totals.js";
import { TaskEstimates } from "../ports/task-estimates.js";

export interface EstimatesAgainstUsedRead {
  /** The smallest estimate first. */
  readonly tasks: readonly (EstimatedTask & { readonly usedTokens: number })[];
  readonly leftOut: readonly LeftOutTasks[];
  /** The Pipelines of all these Tasks, by name; no name for one no longer there. */
  readonly pipelines: readonly { readonly id: string; readonly name: string | undefined }[];
  readonly keptSince: Date | undefined;
}

/** Each done Task's estimated tokens against those its Stage runs used (spec 2.11.2). */
@Injectable()
export class EstimatesAgainstUsed {
  constructor(
    private readonly schedule: Schedule,
    private readonly estimates: TaskEstimates,
    private readonly stageRuns: StageRunTotals,
    private readonly pipelineNames: PipelineNames,
  ) {}

  async read(range: EstimatesRange, filter: StatsProjectFilter): Promise<EstimatesAgainstUsedRead> {
    const [done, keptSince, pipelines] = await Promise.all([
      this.estimates.doneSince(estimatesSince(range, this.schedule.now())),
      this.estimates.keptSince(),
      this.pipelineNames.every(),
    ]);
    const { tasks, leftOut } = estimatedTasksOf(done, filter);
    const used = usedTokensByTask(
      await this.stageRuns.tokensSince(
        tasks.map(({ taskId, startedAt }) => ({ taskId, since: startedAt })),
      ),
    );
    return {
      tasks: tasks.map((task) => ({ ...task, usedTokens: used.get(task.taskId) ?? 0 })),
      leftOut,
      pipelines: pipelinesOf([...tasks, ...leftOut], pipelines),
      keptSince,
    };
  }
}

function pipelinesOf(
  tasks: readonly { readonly pipelineId: string | undefined }[],
  known: readonly { readonly id: string; readonly name: string }[],
): EstimatesAgainstUsedRead["pipelines"] {
  const names = new Map(known.map(({ id, name }) => [id, name]));
  const ids = new Set(tasks.flatMap(({ pipelineId }) => pipelineId ?? []));
  return [...ids]
    .map((id) => ({ id, name: names.get(id) }))
    .toSorted((one, other) => (one.name ?? one.id).localeCompare(other.name ?? other.id));
}
