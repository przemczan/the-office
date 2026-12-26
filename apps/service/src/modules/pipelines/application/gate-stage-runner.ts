import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { AutoModeGates } from "./auto-mode-gates.js";
import { asFlow } from "../domain/flow.js";
import { GATE_REACHED } from "../domain/gate.js";
import type { StageOutcome } from "../domain/stage-run.js";
import { GateReached } from "../domain/stage-run-events.js";
import type { StageRunner, StageWork } from "./stage-runner.js";
import { StageRunners } from "./stage-runners.js";
import { NOTHING_TO_LET_THROUGH } from "../domain/wait-before-publishing.js";
import { WaitsBeforePublishing } from "./waits-before-publishing.js";

/**
 * Runs Gates (spec §2.3): the run ends as the Task reaches the Gate, and the walk then waits for
 * what the user does there, which `GateService` keeps on the run. In Auto mode its choice is put
 * to a person first (`AutoModeGates`), whose answer the interpreter turns into that action. The wait
 * before publishing is the user's alone, and ends at once with nothing for them to let through.
 */
@Injectable()
export class GateStageRunner implements StageRunner<"gate">, OnModuleInit {
  constructor(
    private readonly runners: StageRunners,
    private readonly events: EventBus,
    private readonly autoModeGates: AutoModeGates,
    private readonly waits: WaitsBeforePublishing,
  ) {}

  onModuleInit(): void {
    this.runners.register("gate", this);
  }

  async run({ run, stage, stages, earlierRuns }: StageWork<"gate">): Promise<StageOutcome> {
    const flow = asFlow(stages);
    const isTheUsersWait = await this.waits.isAt(run.taskId, flow, stage.key);
    if (
      isTheUsersWait &&
      !(await this.waits.hasSomethingToLetThrough(run.taskId, flow, earlierRuns))
    ) {
      return NOTHING_TO_LET_THROUGH;
    }
    const opened = isTheUsersWait ? undefined : await this.autoModeGates.open(run, stage, stages);
    await this.events.publish(
      new GateReached(run.taskId, run.id, run.stageKey, opened?.putTo, opened !== undefined),
    );
    return GATE_REACHED;
  }
}
