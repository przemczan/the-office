import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, gt, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { ThreadCount, TokenSource, UsedByEntry } from "../../domain/tool-tokens.js";
import { ToolTokensRepository, type StartedTask } from "../../ports/tool-tokens-repository.js";
import {
  shelfToolDayUse,
  shelfToolQuestions,
  shelfToolStartedTasks,
  shelfToolThreadCounts,
  shelfTools,
} from "./shelf-tools.schema.js";
import type { Transaction } from "./stored-data.js";

/** What a Thread counts toward, and since when; undefined `since` is from the Thread's start. */
interface Counted {
  readonly toolId: string;
  readonly source: TokenSource["kind"];
  readonly sourceId: string;
  readonly since?: Date;
}

@Injectable()
export class PostgresToolTokensRepository extends ToolTokensRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  count(count: ThreadCount, day: string): Promise<string | undefined> {
    const { threadId, startedAt, endedTurns, soFar } = count;
    return this.database.transaction(async (transaction) => {
      const counted = await countedAs(transaction, count.source);
      if (!counted) return undefined;
      const { since, ...toward } = counted;
      // A Stage may go on in a Thread older than the Task's Start here, whose turns before don't count.
      const before = since && startedAt < since ? endedTurns : 0;
      // Added first and then held, so two first counts at once never both start from nothing.
      await transaction
        .insert(shelfToolThreadCounts)
        .values({ threadId, ...toward, endedTurns: before, soFar: before })
        .onConflictDoNothing();
      const [last] = await transaction
        .select()
        .from(shelfToolThreadCounts)
        .where(eq(shelfToolThreadCounts.threadId, threadId))
        .for("update");
      // One of a turn that a later count ended already comes too late.
      if (!last || endedTurns < last.endedTurns) return undefined;
      const grown = soFar - last.soFar;
      await transaction
        .update(shelfToolThreadCounts)
        .set({ endedTurns, soFar })
        .where(eq(shelfToolThreadCounts.threadId, threadId));
      if (grown !== 0) {
        await transaction
          .insert(shelfToolDayUse)
          .values({ ...toward, day, used: grown })
          .onConflictDoUpdate({
            target: [shelfToolDayUse.toolId, shelfToolDayUse.day, shelfToolDayUse.sourceId],
            set: { used: sql`${shelfToolDayUse.used} + ${grown}` },
          });
      }
      return toward.toolId;
    });
  }

  usedOn(toolId: string, day: string): Promise<number> {
    return usedOn(this.database, toolId, day);
  }

  async usedBy(toolId: string, day: string): Promise<readonly UsedByEntry[]> {
    const rows = await this.database
      .select({
        source: shelfToolDayUse.source,
        id: shelfToolDayUse.sourceId,
        tokens: shelfToolDayUse.used,
        question: shelfToolQuestions,
        taskStartedAt: shelfToolStartedTasks.startedAt,
      })
      .from(shelfToolDayUse)
      .leftJoin(shelfToolQuestions, eq(shelfToolQuestions.id, shelfToolDayUse.sourceId))
      .leftJoin(
        shelfToolStartedTasks,
        and(
          eq(shelfToolStartedTasks.toolId, shelfToolDayUse.toolId),
          eq(shelfToolStartedTasks.taskId, shelfToolDayUse.sourceId),
        ),
      )
      .where(
        and(
          eq(shelfToolDayUse.toolId, toolId),
          eq(shelfToolDayUse.day, day),
          gt(shelfToolDayUse.used, 0),
        ),
      )
      .orderBy(desc(shelfToolDayUse.used), desc(shelfToolDayUse.sourceId));
    return rows.flatMap(({ id, tokens, question, taskStartedAt }): UsedByEntry[] => {
      if (question) {
        const { roleKey, threadId, at, allowedAt } = question;
        const startedAt = allowedAt ?? at;
        const words = question.question;
        return [
          {
            kind: "question",
            questionId: id,
            question: words,
            roleKey,
            threadId,
            tokens,
            startedAt,
          },
        ];
      }
      return taskStartedAt ? [{ kind: "task", taskId: id, tokens, startedAt: taskStartedAt }] : [];
    });
  }

  async startTask({ at, ...task }: StartedTask): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [counting] = await transaction
        .select({ taskId: shelfToolStartedTasks.taskId })
        .from(shelfToolStartedTasks)
        .where(countsNow(task.taskId));
      if (counting) return;
      const started = { ...task, startedAt: at, endedAt: null };
      await transaction
        .insert(shelfToolStartedTasks)
        .values(started)
        .onConflictDoUpdate({
          target: [shelfToolStartedTasks.toolId, shelfToolStartedTasks.taskId],
          set: started,
        });
    });
  }

  async taskRuns(taskId: string): Promise<void> {
    await this.database
      .update(shelfToolStartedTasks)
      .set({ queued: false })
      .where(countsNow(taskId));
  }

  async forgetQueued(taskId: string): Promise<void> {
    await this.database
      .delete(shelfToolStartedTasks)
      .where(and(countsNow(taskId), eq(shelfToolStartedTasks.queued, true)));
  }

  async endTask(taskId: string, at: Date): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const ended = await transaction
        .update(shelfToolStartedTasks)
        .set({ endedAt: at })
        .where(countsNow(taskId))
        .returning({ taskId: shelfToolStartedTasks.taskId });
      // Started here again later, its Threads count from then, not from where they stand now.
      if (ended.length > 0) {
        await transaction
          .delete(shelfToolThreadCounts)
          .where(eq(shelfToolThreadCounts.sourceId, taskId));
      }
    });
  }

  async markLimitTold(toolId: string, day: string): Promise<boolean> {
    const marked = await this.database
      .update(shelfTools)
      .set({ limitToldOn: day })
      .where(
        and(
          eq(shelfTools.id, toolId),
          or(isNull(shelfTools.limitToldOn), lt(shelfTools.limitToldOn, day)),
        ),
      )
      .returning({ id: shelfTools.id });
    return marked.length > 0;
  }

  async deleteBefore(day: string, time: Date): Promise<void> {
    await this.database.delete(shelfToolDayUse).where(lt(shelfToolDayUse.day, day));
    await this.database
      .delete(shelfToolStartedTasks)
      .where(lt(shelfToolStartedTasks.endedAt, time));
    await this.database
      .delete(shelfToolThreadCounts)
      .where(
        and(
          eq(shelfToolThreadCounts.source, "question"),
          notExists(
            this.database
              .select({ id: shelfToolQuestions.id })
              .from(shelfToolQuestions)
              .where(eq(shelfToolQuestions.id, shelfToolThreadCounts.sourceId)),
          ),
        ),
      );
  }
}

/** What the tool used of the day, a source below 0 left out as its list leaves it out. */
export async function usedOn(
  database: Pick<Database, "select">,
  toolId: string,
  day: string,
): Promise<number> {
  const [sum] = await database
    .select({ used: sql<string>`coalesce(sum(greatest(${shelfToolDayUse.used}, 0)), 0)` })
    .from(shelfToolDayUse)
    .where(and(eq(shelfToolDayUse.toolId, toolId), eq(shelfToolDayUse.day, day)));
  return Number(sum?.used ?? 0);
}

function countsNow(taskId: string) {
  return and(eq(shelfToolStartedTasks.taskId, taskId), isNull(shelfToolStartedTasks.endedAt));
}

async function countedAs(
  transaction: Transaction,
  source: TokenSource,
): Promise<Counted | undefined> {
  switch (source.kind) {
    case "question": {
      const [question] = await transaction
        .select({ toolId: shelfToolQuestions.toolId, sourceId: shelfToolQuestions.id })
        .from(shelfToolQuestions)
        .where(eq(shelfToolQuestions.id, source.id));
      return question && { ...question, source: "question" };
    }
    case "task": {
      const [task] = await transaction
        .select({
          toolId: shelfToolStartedTasks.toolId,
          sourceId: shelfToolStartedTasks.taskId,
          since: shelfToolStartedTasks.startedAt,
        })
        .from(shelfToolStartedTasks)
        .where(countsNow(source.id));
      return task && { ...task, source: "task" };
    }
    case "consultation": {
      const { toolId, source: kind, sourceId } = shelfToolThreadCounts;
      const [asker] = await transaction
        .select({ toolId, source: kind, sourceId })
        .from(shelfToolThreadCounts)
        .where(eq(shelfToolThreadCounts.threadId, source.askerThreadId));
      return asker;
    }
  }
}
