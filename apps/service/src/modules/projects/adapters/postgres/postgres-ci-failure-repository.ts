import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { NO_CI_WORKFLOW_STANDING, type CiWorkflowStanding } from "../../domain/ci-failure.js";
import type {
  CiFailure,
  CiFailureOutcome,
  CiWorkflowOnBranch,
  NotTheCodes,
} from "../../domain/ci-failure-record.js";
import type { FailedCiJob } from "../../domain/ci-failure-task.js";
import {
  CiFailureRepository,
  type KeptWorkflowStanding,
} from "../../ports/ci-failure-repository.js";
import { ciFailures, ciWorkflowStandings } from "./ci-failures.schema.js";

type CiFailureRow = typeof ciFailures.$inferSelect;
type StandingRow = typeof ciWorkflowStandings.$inferSelect;

/** The outcomes of the failure a Task was made for, not of those that joined it. */
const MADE_A_TASK: CiFailureOutcome[] = ["claimed", "opened"];

@Injectable()
export class PostgresCiFailureRepository extends CiFailureRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  record(failure: CiFailure, standing: CiWorkflowStanding): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      // The unique run and attempt decide: the same failure again inserts nothing.
      const rows = await transaction
        .insert(ciFailures)
        .values(toRow(failure))
        .onConflictDoNothing({
          target: [ciFailures.projectId, ciFailures.runId, ciFailures.attempt],
        })
        .returning({ id: ciFailures.id });
      if (rows.length === 0) return false;
      await upsertStanding(transaction, failure, standing);
      return true;
    });
  }

  async release(failure: CiFailure): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const released = await transaction
        .delete(ciFailures)
        .where(and(eq(ciFailures.id, failure.id), eq(ciFailures.outcome, "claimed")))
        .returning({ id: ciFailures.id });
      if (released.length === 0) return;
      if (failure.taskId !== null) {
        await transaction.delete(ciFailures).where(eq(ciFailures.taskId, failure.taskId));
      }
      await transaction
        .update(ciWorkflowStandings)
        .set({ tasksSincePass: sql`greatest(0, ${ciWorkflowStandings.tasksSincePass} - 1)` })
        .where(isStandingOf(failure));
    });
  }

  async markOpened(id: string, jobs: readonly FailedCiJob[] | null): Promise<void> {
    await this.database
      .update(ciFailures)
      .set({ jobs, outcome: "opened" })
      .where(eq(ciFailures.id, id));
  }

  async markNotTheCodes(taskId: string, { reason, toDo }: NotTheCodes): Promise<void> {
    await this.database
      .update(ciFailures)
      .set({ notTheCodesReason: reason, notTheCodesToDo: toDo })
      .where(and(eq(ciFailures.taskId, taskId), inArray(ciFailures.outcome, MADE_A_TASK)));
  }

  async claimed(projectId: string): Promise<readonly CiFailure[]> {
    const rows = await this.database
      .select()
      .from(ciFailures)
      .where(and(eq(ciFailures.projectId, projectId), eq(ciFailures.outcome, "claimed")))
      .orderBy(asc(ciFailures.recordedAt), asc(ciFailures.runNumber));
    return rows.map(toFailure);
  }

  async ofRuns(projectId: string, runIds: readonly number[]): Promise<readonly CiFailure[]> {
    return this.ofRunsInProjects(new Map([[projectId, runIds]]));
  }

  async ofRunsInProjects(
    runIds: ReadonlyMap<string, readonly number[]>,
  ): Promise<readonly CiFailure[]> {
    const asked = [...runIds].filter(([, ids]) => ids.length > 0);
    if (asked.length === 0) return [];
    const rows = await this.database
      .select()
      .from(ciFailures)
      .where(
        or(
          ...asked.map(([projectId, ids]) =>
            and(eq(ciFailures.projectId, projectId), inArray(ciFailures.runId, [...ids])),
          ),
        ),
      );
    return rows.map(toFailure);
  }

  async ofTask(taskId: string): Promise<readonly CiFailure[]> {
    const rows = await this.database
      .select()
      .from(ciFailures)
      .where(eq(ciFailures.taskId, taskId))
      .orderBy(asc(ciFailures.recordedAt), asc(ciFailures.runNumber), asc(ciFailures.attempt));
    return rows.map(toFailure);
  }

  async lastWithTask(workflow: CiWorkflowOnBranch): Promise<CiFailure | undefined> {
    const [row] = await this.database
      .select()
      .from(ciFailures)
      .where(
        and(
          eq(ciFailures.projectId, workflow.projectId),
          eq(ciFailures.workflowId, workflow.workflowId),
          eq(ciFailures.branchGroup, workflow.branchGroup),
          inArray(ciFailures.outcome, MADE_A_TASK),
        ),
      )
      .orderBy(desc(ciFailures.recordedAt), desc(ciFailures.runNumber))
      .limit(1);
    return row && toFailure(row);
  }

  async standingOf(workflow: CiWorkflowOnBranch): Promise<CiWorkflowStanding> {
    const [row] = await this.database
      .select()
      .from(ciWorkflowStandings)
      .where(isStandingOf(workflow));
    return row ? toStanding(row) : NO_CI_WORKFLOW_STANDING;
  }

  async standingsOf(projectId: string): Promise<readonly KeptWorkflowStanding[]> {
    const rows = await this.database
      .select()
      .from(ciWorkflowStandings)
      .where(eq(ciWorkflowStandings.projectId, projectId));
    return rows.map((row) => ({
      workflow: { projectId, workflowId: row.workflowId, branchGroup: row.branchGroup },
      standing: toStanding(row),
    }));
  }

  saveStanding(workflow: CiWorkflowOnBranch, standing: CiWorkflowStanding): Promise<void> {
    return upsertStanding(this.database, workflow, standing);
  }
}

function isStandingOf({ projectId, workflowId, branchGroup }: CiWorkflowOnBranch) {
  return and(
    eq(ciWorkflowStandings.projectId, projectId),
    eq(ciWorkflowStandings.workflowId, workflowId),
    eq(ciWorkflowStandings.branchGroup, branchGroup),
  );
}

async function upsertStanding(
  database: Pick<Database, "insert">,
  { projectId, workflowId, branchGroup }: CiWorkflowOnBranch,
  { lastPassed, lastFailed, tasksSincePass, limitNotifiedAt }: CiWorkflowStanding,
): Promise<void> {
  const fields = {
    passedRunNumber: lastPassed?.number ?? null,
    passedAttempt: lastPassed?.attempt ?? null,
    passedCommit: lastPassed?.commit ?? null,
    passedAt: lastPassed?.at ?? null,
    failedRunNumber: lastFailed?.number ?? null,
    failedAttempt: lastFailed?.attempt ?? null,
    tasksSincePass,
    limitNotifiedAt,
  };
  await database
    .insert(ciWorkflowStandings)
    .values({ projectId, workflowId, branchGroup, ...fields })
    .onConflictDoUpdate({
      target: [
        ciWorkflowStandings.projectId,
        ciWorkflowStandings.workflowId,
        ciWorkflowStandings.branchGroup,
      ],
      set: fields,
    });
}

function toStanding(row: StandingRow): CiWorkflowStanding {
  const { passedRunNumber, passedAttempt, passedCommit, passedAt } = row;
  const { failedRunNumber, failedAttempt, tasksSincePass, limitNotifiedAt } = row;
  return {
    lastPassed:
      passedRunNumber === null ||
      passedAttempt === null ||
      passedCommit === null ||
      passedAt === null
        ? null
        : { number: passedRunNumber, attempt: passedAttempt, commit: passedCommit, at: passedAt },
    lastFailed:
      failedRunNumber === null || failedAttempt === null
        ? null
        : { number: failedRunNumber, attempt: failedAttempt },
    tasksSincePass,
    limitNotifiedAt,
  };
}

function toRow({ notTheCodes, ...failure }: CiFailure): CiFailureRow {
  return {
    ...failure,
    notTheCodesReason: notTheCodes?.reason ?? null,
    notTheCodesToDo: notTheCodes?.toDo ?? null,
  };
}

function toFailure({ notTheCodesReason, notTheCodesToDo, ...row }: CiFailureRow): CiFailure {
  return {
    ...row,
    notTheCodes:
      notTheCodesReason === null || notTheCodesToDo === null
        ? null
        : { reason: notTheCodesReason, toDo: notTheCodesToDo },
  };
}
