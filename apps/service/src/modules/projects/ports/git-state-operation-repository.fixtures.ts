import {
  startedRecordOf,
  type GitStateOperationEnd,
  type GitStateOperationRecord,
  type GitStateOperationStart,
} from "../domain/git-state-operation.js";
import { GitStateOperationRepository } from "./git-state-operation-repository.js";

/** The git-state operations in memory, for tests that keep their Projects in memory too. */
export class InMemoryGitStateOperationRepository extends GitStateOperationRepository {
  /** Every row, in the order started. */
  readonly rows: GitStateOperationRecord[] = [];

  async start(start: GitStateOperationStart): Promise<GitStateOperationRecord> {
    const record = startedRecordOf(start);
    this.rows.push(record);
    return record;
  }

  async end(
    id: string,
    end: GitStateOperationEnd,
    endedAt: Date,
  ): Promise<GitStateOperationRecord | undefined> {
    const at = this.rows.findIndex((row) => row.id === id && row.outcome === "started");
    if (at < 0) return undefined;
    const ended: GitStateOperationRecord = {
      ...this.rows[at]!,
      outcome: end.outcome,
      after: end.outcome === "done" ? end.after : null,
      detail: end.outcome === "failed" ? end.detail : null,
      endedAt,
    };
    this.rows[at] = ended;
    return ended;
  }

  async markStartedInterrupted(endedAt: Date): Promise<readonly GitStateOperationRecord[]> {
    const marked: GitStateOperationRecord[] = [];
    this.rows.forEach((row, at) => {
      if (row.outcome !== "started") return;
      const interrupted = { ...row, outcome: "interrupted" as const, endedAt };
      this.rows[at] = interrupted;
      marked.push(interrupted);
    });
    return marked;
  }

  async find(id: string): Promise<GitStateOperationRecord | undefined> {
    return this.rows.find((row) => row.id === id);
  }

  async newest(projectId: string, limit: number): Promise<readonly GitStateOperationRecord[]> {
    return this.rows
      .filter((row) => row.projectId === projectId)
      .toSorted((one, other) => other.startedAt.getTime() - one.startedAt.getTime())
      .slice(0, limit);
  }

  async ofTask(taskId: string): Promise<readonly GitStateOperationRecord[]> {
    return this.rows
      .filter((row) => row.taskId === taskId)
      .toSorted((one, other) => one.startedAt.getTime() - other.startedAt.getTime());
  }
}
