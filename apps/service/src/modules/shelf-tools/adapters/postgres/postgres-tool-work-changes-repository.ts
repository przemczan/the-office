import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, count, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { OldestAnswerable, RecordPlace } from "../../domain/tool-create.js";
import type {
  NewWorkChange,
  RefusedWorkChange,
  WaitingWorkChange,
  WorkChangeContent,
  WorkChangeEntry,
  WorkChangeKind,
} from "../../domain/tool-work-change.js";
import {
  ToolWorkChangesRepository,
  type AnsweredWorkChange,
  type UntoldWorkChange,
  type WorkChangeAnswer,
  type WorkChangeLimit,
} from "../../ports/tool-work-changes-repository.js";
import { untoldIfAnswered } from "./postgres-tool-creates-repository.js";
import { usedOn } from "./postgres-tool-tokens-repository.js";
import { shelfTools, shelfToolWorkChanges } from "./shelf-tools.schema.js";

type WorkChangeRow = typeof shelfToolWorkChanges.$inferSelect;

@Injectable()
export class PostgresToolWorkChangesRepository extends ToolWorkChangesRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  addWithin(
    { records, most, since, tokensOf }: WorkChangeLimit,
    { content, at, ...change }: NewWorkChange,
  ): Promise<"added" | "too-many" | "no-tokens"> {
    const { toolId } = change;
    return this.database.transaction(async (transaction) => {
      // Under the tool's row lock, so two at once never both take the last place.
      const [tool] = await transaction
        .select({ tokenLimit: shelfTools.tokenLimit })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      if (!tool) return "too-many";
      const [counted] = await transaction
        .select({ changes: count() })
        .from(shelfToolWorkChanges)
        .where(
          and(
            eq(shelfToolWorkChanges.toolId, toolId),
            inArray(shelfToolWorkChanges.record, [...records]),
            ne(shelfToolWorkChanges.state, "refused"),
            gt(shelfToolWorkChanges.at, since),
          ),
        );
      if ((counted?.changes ?? 0) >= most) return "too-many";
      if (tokensOf !== null) {
        const used = await usedOn(transaction, toolId, tokensOf);
        if (used >= (tool.tokenLimit ?? 0)) return "no-tokens";
      }
      await transaction.insert(shelfToolWorkChanges).values({
        ...change,
        record: content.record,
        of: content.of,
        recordId: content.id,
        title: content.title,
        projectId: content.projectId,
        change: content.record === "change" ? content.change : null,
        at,
        firstAt: at,
        unsettled: change.state === "asked" ? null : "being-made",
      });
      return "added";
    });
  }

  async refuse(
    { causes: _causes, code, ...refused }: RefusedWorkChange,
    joined: readonly WorkChangeKind[],
    joinedSince: Date,
  ): Promise<void> {
    const { toolId, record, of, at } = refused;
    await this.database.transaction(async (transaction) => {
      const [tool] = await transaction
        .select({ id: shelfTools.id })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      if (!tool) return;
      const [last] = await transaction
        .select({ id: shelfToolWorkChanges.id })
        .from(shelfToolWorkChanges)
        .where(
          and(
            eq(shelfToolWorkChanges.toolId, toolId),
            eq(shelfToolWorkChanges.state, "refused"),
            // A limit is one for all its kinds, so its refusals are one too.
            code === "limit"
              ? inArray(shelfToolWorkChanges.record, [...joined])
              : and(eq(shelfToolWorkChanges.record, record), eq(shelfToolWorkChanges.of, of)),
            eq(shelfToolWorkChanges.refusalCode, code),
            gt(shelfToolWorkChanges.at, joinedSince),
            // One the user allowed keeps its own entry, as it holds their answer.
            isNull(shelfToolWorkChanges.answeredAt),
            // So does one made at once that Work refused after all, as it holds what it would change.
            isNull(shelfToolWorkChanges.change),
          ),
        )
        .orderBy(desc(shelfToolWorkChanges.at))
        .limit(1);
      if (last) {
        await transaction
          .update(shelfToolWorkChanges)
          .set({ ...refused, times: sql`${shelfToolWorkChanges.times} + 1` })
          .where(eq(shelfToolWorkChanges.id, last.id));
        return;
      }
      await transaction.insert(shelfToolWorkChanges).values({
        ...refused,
        id: randomUUID(),
        state: "refused",
        firstAt: at,
        refusalCode: code,
      });
    });
  }

  answer(
    toolId: string,
    changeId: string,
    { ofPage, inBackground }: OldestAnswerable,
    { allow, by, at }: WorkChangeAnswer,
  ): Promise<AnsweredWorkChange | undefined> {
    return this.database.transaction(async (transaction) => {
      const [asked] = await transaction
        .select()
        .from(shelfToolWorkChanges)
        .where(
          and(
            eq(shelfToolWorkChanges.id, changeId),
            eq(shelfToolWorkChanges.toolId, toolId),
            eq(shelfToolWorkChanges.state, "asked"),
            or(
              gt(shelfToolWorkChanges.at, ofPage),
              and(isNull(shelfToolWorkChanges.openedBy), gt(shelfToolWorkChanges.at, inBackground)),
            ),
          ),
        )
        .for("update");
      if (!asked) return undefined;
      await transaction
        .update(shelfToolWorkChanges)
        .set({
          state: allow ? "made" : "declined",
          answeredBy: by,
          answeredAt: at,
          unsettled: allow ? "being-made" : asked.openedBy === null ? "untold" : null,
        })
        .where(eq(shelfToolWorkChanges.id, changeId));
      const { id, version, openedBy, causes } = asked;
      return { id, toolId, version, openedBy, causes, content: contentOf(asked) };
    });
  }

  async turnToRefused(
    changeId: string,
    { code, refusal }: Pick<RefusedWorkChange, "code" | "refusal">,
  ): Promise<void> {
    await this.database
      .update(shelfToolWorkChanges)
      .set({
        state: "refused",
        refusalCode: code,
        refusal,
        unsettled: untoldIfAnswered(shelfToolWorkChanges),
      })
      .where(eq(shelfToolWorkChanges.id, changeId));
  }

  async markMade(changeId: string): Promise<void> {
    await this.database
      .update(shelfToolWorkChanges)
      .set({ unsettled: untoldIfAnswered(shelfToolWorkChanges) })
      .where(eq(shelfToolWorkChanges.id, changeId));
  }

  unfinished(): Promise<readonly { readonly id: string; readonly toolId: string }[]> {
    const { id, toolId, unsettled } = shelfToolWorkChanges;
    return this.database
      .select({ id, toolId })
      .from(shelfToolWorkChanges)
      .where(eq(unsettled, "being-made"));
  }

  async untold(): Promise<readonly UntoldWorkChange[]> {
    const { id, toolId, causes, record, recordId, state, answeredAt, unsettled } =
      shelfToolWorkChanges;
    const rows = await this.database
      .select({ id, toolId, causes, record, recordId, state, answeredAt })
      .from(shelfToolWorkChanges)
      .where(eq(unsettled, "untold"))
      .orderBy(asc(answeredAt), asc(id));
    return rows.flatMap(({ state: ended, recordId: about, answeredAt: at, ...row }) =>
      at === null ? [] : [{ ...row, about: ended === "made" ? about : null, answeredAt: at }],
    );
  }

  async markTold(changeId: string): Promise<void> {
    await this.database
      .update(shelfToolWorkChanges)
      .set({ unsettled: null })
      .where(eq(shelfToolWorkChanges.id, changeId));
  }

  async newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly WorkChangeEntry[]> {
    const rows = await this.database
      .select()
      .from(shelfToolWorkChanges)
      .where(
        and(
          eq(shelfToolWorkChanges.toolId, toolId),
          after &&
            or(
              lt(shelfToolWorkChanges.at, after.at),
              and(eq(shelfToolWorkChanges.at, after.at), lt(shelfToolWorkChanges.id, after.id)),
            ),
        ),
      )
      .orderBy(desc(shelfToolWorkChanges.at), desc(shelfToolWorkChanges.id))
      .limit(limit);
    return rows.map(entryOf);
  }

  async waitingInBackground(since: Date, toolId?: string): Promise<readonly WaitingWorkChange[]> {
    const rows = await this.database
      .select()
      .from(shelfToolWorkChanges)
      .where(
        and(
          eq(shelfToolWorkChanges.state, "asked"),
          isNull(shelfToolWorkChanges.openedBy),
          gt(shelfToolWorkChanges.at, since),
          toolId === undefined ? undefined : eq(shelfToolWorkChanges.toolId, toolId),
        ),
      )
      .orderBy(asc(shelfToolWorkChanges.at), asc(shelfToolWorkChanges.id));
    return rows.map((row) => ({
      toolId: row.toolId,
      id: row.id,
      content: contentOf(row),
      askedAt: row.at,
    }));
  }

  async deleteRefusalsBefore(time: Date): Promise<void> {
    await this.database
      .delete(shelfToolWorkChanges)
      .where(and(eq(shelfToolWorkChanges.state, "refused"), lt(shelfToolWorkChanges.at, time)));
  }
}

function contentOf(row: WorkChangeRow): WorkChangeContent {
  const { record, of, recordId: id, projectId } = row;
  const found = { id, title: row.title ?? "", projectId };
  if (record === "change") return { ...found, record, of, change: row.change ?? {} };
  if (record === "drop") return { ...found, record, of };
  return { ...found, record, of: "task" };
}

function entryOf(row: WorkChangeRow): WorkChangeEntry {
  const { answeredBy, answeredAt } = row;
  return {
    id: row.id,
    record: row.record,
    of: row.of,
    recordId: row.recordId,
    title: row.title,
    change: row.change,
    state: row.state,
    version: row.version,
    openedBy: row.openedBy,
    at: row.at,
    firstAt: row.firstAt,
    times: row.times,
    answered: answeredBy && answeredAt ? { by: answeredBy, at: answeredAt } : null,
    refusal: row.refusal,
  };
}
