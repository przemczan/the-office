import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  startedRecordOf,
  type GitStateOperationEnd,
  type GitStateOperationRecord,
  type GitStateOperationStart,
} from "../../domain/git-state-operation.js";
import { GitStateOperationRepository } from "../../ports/git-state-operation-repository.js";
import { gitStateOperations } from "./git-state-operations.schema.js";

type Row = typeof gitStateOperations.$inferSelect;

@Injectable()
export class PostgresGitStateOperationRepository extends GitStateOperationRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async start(start: GitStateOperationStart): Promise<GitStateOperationRecord> {
    const record = startedRecordOf(start);
    await this.database.insert(gitStateOperations).values(toRow(record));
    return record;
  }

  async end(
    id: string,
    end: GitStateOperationEnd,
    endedAt: Date,
  ): Promise<GitStateOperationRecord | undefined> {
    const [row] = await this.database
      .update(gitStateOperations)
      .set({
        outcome: end.outcome,
        after: end.outcome === "done" ? end.after : null,
        detail: end.outcome === "failed" ? end.detail : null,
        endedAt,
      })
      .where(and(eq(gitStateOperations.id, id), eq(gitStateOperations.outcome, "started")))
      .returning();
    return row === undefined ? undefined : toRecord(row);
  }

  async markStartedInterrupted(endedAt: Date): Promise<readonly GitStateOperationRecord[]> {
    const rows = await this.database
      .update(gitStateOperations)
      .set({ outcome: "interrupted", endedAt })
      .where(eq(gitStateOperations.outcome, "started"))
      .returning();
    return rows.map(toRecord);
  }

  async find(id: string): Promise<GitStateOperationRecord | undefined> {
    const [row] = await this.database
      .select()
      .from(gitStateOperations)
      .where(eq(gitStateOperations.id, id));
    return row === undefined ? undefined : toRecord(row);
  }

  async newest(projectId: string, limit: number): Promise<readonly GitStateOperationRecord[]> {
    const rows = await this.database
      .select()
      .from(gitStateOperations)
      .where(eq(gitStateOperations.projectId, projectId))
      .orderBy(desc(gitStateOperations.startedAt))
      .limit(limit);
    return rows.map(toRecord);
  }

  async ofTask(taskId: string): Promise<readonly GitStateOperationRecord[]> {
    const rows = await this.database
      .select()
      .from(gitStateOperations)
      .where(eq(gitStateOperations.taskId, taskId))
      .orderBy(asc(gitStateOperations.startedAt));
    return rows.map(toRecord);
  }
}

function toRow(record: GitStateOperationRecord): Row {
  return { ...record };
}

function toRecord(row: Row): GitStateOperationRecord {
  return { ...row };
}
