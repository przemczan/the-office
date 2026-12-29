import { Injectable } from "@nestjs/common";
import { taskTimeline, timelineStages, type TaskTimeline } from "../domain/task-timeline.js";
import { StageRunRepository } from "../ports/stage-run-repository.js";
import { StartedTasks } from "../ports/started-tasks.js";
import { TaskStagesRepository } from "../ports/task-stages-repository.js";
import { TimelineDecisions } from "../ports/timeline-decisions.js";
import { TimelineTimes } from "../ports/timeline-times.js";

/** A Task's Timeline (spec §2.1.8), worked out as it is read from what each module keeps. */
@Injectable()
export class TaskTimelines {
  constructor(
    private readonly tasks: StartedTasks,
    private readonly taskStages: TaskStagesRepository,
    private readonly runs: StageRunRepository,
    private readonly times: TimelineTimes,
    private readonly decisions: TimelineDecisions,
  ) {}

  /** Undefined when The Office has no such Task. */
  async of(taskId: string): Promise<TaskTimeline | undefined> {
    if (!(await this.tasks.find(taskId))) return undefined;
    const [own, runs, times, decisions] = await Promise.all([
      this.taskStages.find(taskId),
      this.runs.list(taskId),
      this.times.timesOf(taskId),
      this.decisions.timesOn(taskId),
    ]);
    const stages = own?.stages ?? [];
    // After the reads, so nothing they answer is later than now.
    const starts = taskTimeline({ stages, runs, times, decisions, now: new Date() });
    return { stages: timelineStages(stages, runs), starts };
  }
}
