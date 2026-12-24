import { Injectable } from "@nestjs/common";
import { PASSED_OVER_AS_WORKER } from "../../people/index.domain.js";
import { definitionOfDoneStandings } from "../domain/definition-of-done-reports.js";
import { autoModeGateDecision, lastAgentStageBefore } from "../domain/gate-decision.js";
import type { Stage } from "../domain/stage.js";
import type { StageRun } from "../domain/stage-run.js";
import { runsOfLatestStart } from "../domain/start-over.js";
import { keepDecision } from "../domain/stage-run-changes.js";
import { walkDecisionId } from "../domain/walk-decisions.js";
import { KnownPeople } from "../ports/known-people.js";
import { StageDecisions } from "../ports/stage-decisions.js";
import { StageRunRepository } from "../ports/stage-run-repository.js";
import { TaskGit } from "../ports/task-git.js";
import { TaskRecords } from "../ports/task-records.js";

/**
 * Puts the choice at a Gate to a person in the user's place when the Task is in Auto mode (spec
 * §2.3.3): the holder of Reviews, else of Answers for the user in Auto mode, passing over everyone
 * who worked a Stage of the Task. Auto mode is read as the Gate is reached, so a Gate already
 * waiting stays the user's.
 */
@Injectable()
export class AutoModeGates {
  constructor(
    private readonly records: TaskRecords,
    private readonly people: KnownPeople,
    private readonly decisions: StageDecisions,
    private readonly runs: StageRunRepository,
    private readonly git: TaskGit,
  ) {}

  /**
   * Opens the Gate's Decision and keeps it on the run, with whom it was put to: `putTo` is the Role
   * it is put to, undefined when nobody could decide, which leaves the Decision to the user. Nothing
   * opens when Auto mode is off. Its id is the run's, so a walk reaching the Gate again after a
   * restart opens none twice.
   */
  async open(
    run: StageRun,
    gate: Stage,
    stages: readonly Stage[],
  ): Promise<OpenedGate | undefined> {
    const record = await this.records.read(run.taskId);
    if (!record.autoMode) return undefined;
    const allRuns = await this.runs.list(run.taskId);
    const workers = workersOf(allRuns);
    const { answer, passedOver } = await this.people.answererInAutoMode(
      "review-and-quality",
      workers.map((roleKey) => ({ roleKey, why: PASSED_OVER_AS_WORKER })),
    );
    const changes = await this.git.changesSoFar(record.project.id, run.taskId);
    const decision = autoModeGateDecision(stages, gate, {
      definitionOfDone: definitionOfDoneStandings(
        record.definitionOfDone,
        runsOfLatestStart(allRuns),
      ),
      changes,
      worktreePath: record.worktree.path,
      baseBranch: record.targetBranch ?? record.initiativeBranch ?? record.project.baseBranch,
      attachmentLines: record.attachmentLines,
      attachmentIds: record.attachmentIds,
    });
    const { id, putTo } = await this.decisions.open({
      id: walkDecisionId(run.id, "gate"),
      taskId: run.taskId,
      threadId: allRuns.findLast((each) => each.threadId !== undefined)?.threadId,
      draft: decision.draft,
      ...(answer && { putTo: answer.roleKey }),
      autoMode: {
        topic: "review-and-quality",
        ...(answer && { duty: answer.duty }),
        fellBack: answer?.fellBack ?? false,
        passedOver,
        excluding: workers,
      },
    });
    const kept = {
      id,
      kind: decision.kind,
      options: decision.options,
      answer: undefined,
      routing: { putTo, wordsGoTo: lastAgentStageBefore(stages, gate.key), passedOver },
    };
    await this.runs.update(run.id, (held) => keepDecision(held, kept));
    return { putTo };
  }
}

/** The Gate's Decision, opened in Auto mode. */
export interface OpenedGate {
  readonly putTo: string | undefined;
}

/** The Roles that worked an Agent Stage of the Task, in any start of it. */
function workersOf(runs: readonly StageRun[]): string[] {
  return [...new Set(runs.flatMap(({ roleKey }) => (roleKey === undefined ? [] : [roleKey])))];
}
