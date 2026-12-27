import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, count, desc, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type {
  NewToolCreate,
  OldestAnswerable,
  RecordPlace,
  RefusedCreate,
  ToolCreateEntry,
  WaitingCreate,
} from "../../domain/tool-create.js";
import {
  ToolCreatesRepository,
  type AnsweredCreate,
  type CreateAnswer,
  type CreateLimit,
  type UnfinishedCreate,
  type UntoldCreate,
} from "../../ports/tool-creates-repository.js";
import { shelfToolCreates, shelfTools, shelfToolWorkChanges } from "./shelf-tools.schema.js";
import type { Transaction } from "./stored-data.js";

type CreateRow = typeof shelfToolCreates.$inferSelect;

@Injectable()
export class PostgresToolCreatesRepository extends ToolCreatesRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  addWithin({ creates, since }: CreateLimit, create: NewToolCreate): Promise<boolean> {
    const { id, toolId, version, openedBy, causes, content, state, recordId, at } = create;
    return this.oneAtATime(toolId, async (transaction) => {
      const [counted] = await transaction
        .select({ creates: count() })
        .from(shelfToolCreates)
        .where(
          and(
            eq(shelfToolCreates.toolId, toolId),
            ne(shelfToolCreates.state, "refused"),
            gt(shelfToolCreates.at, since),
          ),
        );
      if ((counted?.creates ?? 0) >= creates) return false;
      await transaction.insert(shelfToolCreates).values({
        id,
        toolId,
        version,
        openedBy,
        causes,
        record: content.record,
        title: content.title,
        content: state === "asked" ? content : null,
        state,
        recordId,
        at,
        firstAt: at,
        unsettled: state === "asked" ? null : "being-made",
      });
      return true;
    });
  }

  refuse(refused: RefusedCreate, joinedSince: Date): Promise<boolean> {
    const { toolId, version, openedBy, record, title, code, refusal, at } = refused;
    const latest = { version, openedBy, record, title, refusal, at };
    return this.oneAtATime(toolId, async (transaction) => {
      const [last] = await transaction
        .select({ id: shelfToolCreates.id })
        .from(shelfToolCreates)
        .where(
          and(
            eq(shelfToolCreates.toolId, toolId),
            eq(shelfToolCreates.state, "refused"),
            // The limit is one for Ideas and Tasks together, so its refusals are one too.
            code === "limit" ? undefined : eq(shelfToolCreates.record, record),
            eq(shelfToolCreates.refusalCode, code),
            gt(shelfToolCreates.at, joinedSince),
            // One the user allowed keeps its own entry, as it holds their answer.
            isNull(shelfToolCreates.answeredAt),
          ),
        )
        .orderBy(desc(shelfToolCreates.at))
        .limit(1);
      if (last) {
        await transaction
          .update(shelfToolCreates)
          .set({ ...latest, times: sql`${shelfToolCreates.times} + 1` })
          .where(eq(shelfToolCreates.id, last.id));
        return false;
      }
      await transaction.insert(shelfToolCreates).values({
        ...latest,
        id: randomUUID(),
        toolId,
        state: "refused",
        firstAt: at,
        refusalCode: code,
      });
      return true;
    });
  }

  answer(
    toolId: string,
    createId: string,
    { ofPage, inBackground }: OldestAnswerable,
    { recordId, by, at }: CreateAnswer,
  ): Promise<AnsweredCreate | undefined> {
    return this.database.transaction(async (transaction) => {
      const [asked] = await transaction
        .select()
        .from(shelfToolCreates)
        .where(
          and(
            eq(shelfToolCreates.id, createId),
            eq(shelfToolCreates.toolId, toolId),
            eq(shelfToolCreates.state, "asked"),
            or(
              gt(shelfToolCreates.at, ofPage),
              and(isNull(shelfToolCreates.openedBy), gt(shelfToolCreates.at, inBackground)),
            ),
          ),
        )
        .for("update");
      if (!asked?.content) return undefined;
      await transaction
        .update(shelfToolCreates)
        .set({
          state: recordId === null ? "declined" : "created",
          recordId,
          answeredBy: by,
          answeredAt: at,
          content: null,
          unsettled: recordId !== null ? "being-made" : asked.openedBy === null ? "untold" : null,
        })
        .where(eq(shelfToolCreates.id, createId));
      const { id, version, openedBy, causes, content } = asked;
      return { id, toolId, version, openedBy, causes, content };
    });
  }

  async turnToRefused(
    createId: string,
    { code, refusal }: Pick<RefusedCreate, "code" | "refusal">,
  ): Promise<void> {
    await this.database
      .update(shelfToolCreates)
      .set({
        state: "refused",
        recordId: null,
        refusalCode: code,
        refusal,
        unsettled: untoldIfAnswered(shelfToolCreates),
      })
      .where(eq(shelfToolCreates.id, createId));
  }

  async markMade(createId: string): Promise<void> {
    await this.database
      .update(shelfToolCreates)
      .set({ unsettled: untoldIfAnswered(shelfToolCreates) })
      .where(eq(shelfToolCreates.id, createId));
  }

  async unfinished(): Promise<readonly UnfinishedCreate[]> {
    const { id, toolId, record, recordId, unsettled } = shelfToolCreates;
    const rows = await this.database
      .select({ id, toolId, record, recordId })
      .from(shelfToolCreates)
      .where(eq(unsettled, "being-made"));
    return rows.flatMap(({ recordId: made, ...row }) =>
      made === null ? [] : [{ ...row, recordId: made }],
    );
  }

  async untold(): Promise<readonly UntoldCreate[]> {
    const { id, toolId, causes, state, recordId, answeredAt, unsettled } = shelfToolCreates;
    const rows = await this.database
      .select({ id, toolId, causes, state, recordId, answeredAt })
      .from(shelfToolCreates)
      .where(eq(unsettled, "untold"))
      .orderBy(asc(answeredAt), asc(id));
    return rows.flatMap(({ state: ended, recordId: made, answeredAt: at, ...row }) =>
      at === null ? [] : [{ ...row, created: ended === "created" ? made : null, answeredAt: at }],
    );
  }

  async markTold(createId: string): Promise<void> {
    await this.database
      .update(shelfToolCreates)
      .set({ unsettled: null })
      .where(eq(shelfToolCreates.id, createId));
  }

  async newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolCreateEntry[]> {
    const rows = await this.database
      .select()
      .from(shelfToolCreates)
      .where(
        and(
          eq(shelfToolCreates.toolId, toolId),
          after &&
            or(
              lt(shelfToolCreates.at, after.at),
              and(eq(shelfToolCreates.at, after.at), lt(shelfToolCreates.id, after.id)),
            ),
        ),
      )
      .orderBy(desc(shelfToolCreates.at), desc(shelfToolCreates.id))
      .limit(limit);
    return rows.map(entryOf);
  }

  async waitingInBackground(since: Date, toolId?: string): Promise<readonly WaitingCreate[]> {
    const rows = await this.database
      .select()
      .from(shelfToolCreates)
      .where(
        and(
          eq(shelfToolCreates.state, "asked"),
          isNull(shelfToolCreates.openedBy),
          gt(shelfToolCreates.at, since),
          toolId === undefined ? undefined : eq(shelfToolCreates.toolId, toolId),
        ),
      )
      .orderBy(asc(shelfToolCreates.at), asc(shelfToolCreates.id));
    return rows.flatMap(({ toolId: tool, id, content, at }) =>
      content ? [{ toolId: tool, id, content, askedAt: at }] : [],
    );
  }

  async causesOf(recordId: string): Promise<readonly string[]> {
    const rows = await this.database
      .select({ toolId: shelfToolCreates.toolId, causes: shelfToolCreates.causes })
      .from(shelfToolCreates)
      .where(eq(shelfToolCreates.recordId, recordId));
    return rows.flatMap(({ toolId, causes }) => [toolId, ...causes]);
  }

  async deleteRefusalsBefore(time: Date): Promise<void> {
    await this.database
      .delete(shelfToolCreates)
      .where(and(eq(shelfToolCreates.state, "refused"), lt(shelfToolCreates.at, time)));
  }

  /** Runs `work` under the tool's row lock, so two calls at once never both take the last place. */
  private oneAtATime(
    toolId: string,
    work: (transaction: Transaction) => Promise<boolean>,
  ): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      const [tool] = await transaction
        .select({ id: shelfTools.id })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      return tool ? work(transaction) : false;
    });
  }
}

/** What is left once a request ended: telling a tool that asked it in the background, as no call waits. */
export function untoldIfAnswered({
  openedBy,
  answeredAt,
}: Pick<typeof shelfToolCreates | typeof shelfToolWorkChanges, "openedBy" | "answeredAt">) {
  return sql<
    "untold" | null
  >`case when ${openedBy} is null and ${answeredAt} is not null then 'untold' end`;
}

function entryOf(row: CreateRow): ToolCreateEntry {
  const { answeredBy, answeredAt } = row;
  return {
    id: row.id,
    record: row.record,
    title: row.title,
    state: row.state,
    recordId: row.recordId,
    version: row.version,
    openedBy: row.openedBy,
    at: row.at,
    firstAt: row.firstAt,
    times: row.times,
    answered: answeredBy && answeredAt ? { by: answeredBy, at: answeredAt } : null,
    refusal: row.refusal,
  };
}
