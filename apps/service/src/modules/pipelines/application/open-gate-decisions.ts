import { Injectable } from "@nestjs/common";
import type { StageRun } from "../domain/stage-run.js";
import { StageDecisions } from "../ports/stage-decisions.js";

/**
 * Closes the Gate Decision a Task in Auto mode has open (spec §2.3.3) once something ends the wait
 * at the Gate: the user's or a person's own Gate action, Restart from…, Start over or the Task's
 * Drop. An answer given after is refused, and changes nothing.
 */
@Injectable()
export class OpenGateDecisions {
  constructor(private readonly decisions: StageDecisions) {}

  /** Closes the unanswered Gate Decisions on `runs`, as `reason` says. */
  async close(runs: readonly StageRun[], reason: string): Promise<void> {
    for (const run of runs) {
      for (const { id, kind, answer } of run.decisions) {
        if (kind === "gate" && !answer) await this.decisions.close(id, reason);
      }
    }
  }
}
