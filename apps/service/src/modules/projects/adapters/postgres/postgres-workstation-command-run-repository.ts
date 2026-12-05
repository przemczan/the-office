import { Inject, Injectable } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { WorkstationCommandRunRecord } from "../../domain/workstation-command-run.js";
import { WorkstationCommandRunRepository } from "../../ports/workstation-command-run-repository.js";
import { workstationCommandRuns } from "./workstation-command-runs.schema.js";

type Row = typeof workstationCommandRuns.$inferSelect;

@Injectable()
export class PostgresWorkstationCommandRunRepository extends WorkstationCommandRunRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async save(run: WorkstationCommandRunRecord): Promise<void> {
    await this.database.insert(workstationCommandRuns).values(toRow(run));
  }

  async newest(projectId: string, limit: number): Promise<readonly WorkstationCommandRunRecord[]> {
    const rows = await this.database
      .select()
      .from(workstationCommandRuns)
      .where(eq(workstationCommandRuns.projectId, projectId))
      .orderBy(desc(workstationCommandRuns.startedAt))
      .limit(limit);
    return rows.map(toRecord);
  }
}

function toRow(run: WorkstationCommandRunRecord): Row {
  return {
    id: run.id,
    projectId: run.projectId,
    commandLine: run.commandLine,
    why: run.why,
    askedByRoleKey: run.askedBy.roleKey,
    askedByName: run.askedBy.name,
    approvedBy: run.approvedBy ?? null,
    threadId: run.threadId,
    taskId: run.taskId ?? null,
    startedAt: run.startedAt,
    durationMs: run.durationMs,
    outcome: run.outcome,
    exitCode: run.exitCode ?? null,
    output: run.output,
  };
}

function toRecord(row: Row): WorkstationCommandRunRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    commandLine: row.commandLine,
    why: row.why,
    askedBy: { roleKey: row.askedByRoleKey, name: row.askedByName },
    approvedBy: row.approvedBy ?? undefined,
    threadId: row.threadId,
    taskId: row.taskId ?? undefined,
    startedAt: row.startedAt,
    durationMs: row.durationMs,
    outcome: row.outcome,
    exitCode: row.exitCode ?? undefined,
    output: row.output,
  };
}
