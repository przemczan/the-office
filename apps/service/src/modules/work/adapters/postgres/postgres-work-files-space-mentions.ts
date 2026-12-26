import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { WorkMention } from "../../domain/files-space-mentions.js";
import { WorkFilesSpaceMentions } from "../../ports/work-files-space-mentions.js";
import { workFilesSpaceMentions } from "./files-space-links.schema.js";
import { creatorOf } from "./author-rows.js";
import { canBeRowId, isAnyUuid } from "./work-rows.js";
import { mentionRow } from "./work-text-mentions.js";

/** The Handover notes' Mentions in `work_files_space_mentions`, and every Mention for Linked from. */
@Injectable()
export class PostgresWorkFilesSpaceMentions extends WorkFilesSpaceMentions {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async recordedStageRuns(taskId: string): Promise<ReadonlySet<string>> {
    if (!canBeRowId(taskId)) return new Set();
    const rows = await this.database
      .selectDistinct({ stageRunId: workFilesSpaceMentions.stageRunId })
      .from(workFilesSpaceMentions)
      .where(
        and(
          eq(workFilesSpaceMentions.recordKind, "handover-note"),
          eq(workFilesSpaceMentions.recordId, taskId),
          isNotNull(workFilesSpaceMentions.stageRunId),
        ),
      );
    return new Set(rows.flatMap(({ stageRunId }) => stageRunId ?? []));
  }

  async addHandoverNoteMentions(mentions: readonly WorkMention[]): Promise<void> {
    const ofRuns = mentions.filter(
      ({ text }) =>
        text.stageRunId !== undefined && canBeRowId(text.stageRunId) && canBeRowId(text.recordId),
    );
    const taskIds = [...new Set(ofRuns.map(({ text }) => text.recordId))].toSorted();
    if (taskIds.length === 0) return;
    await this.database.transaction(async (transaction) => {
      // One writer of a Task's Handover notes' Mentions at a time, so each run's are kept once.
      for (const taskId of taskIds) {
        await transaction.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`handover-note-mentions:${taskId}`}))`,
        );
      }
      const runIds = [...new Set(ofRuns.flatMap(({ text }) => text.stageRunId ?? []))];
      const recorded = await transaction
        .selectDistinct({ stageRunId: workFilesSpaceMentions.stageRunId })
        .from(workFilesSpaceMentions)
        .where(
          and(
            eq(workFilesSpaceMentions.recordKind, "handover-note"),
            inArray(workFilesSpaceMentions.stageRunId, runIds),
          ),
        );
      const done = new Set(recorded.flatMap(({ stageRunId }) => stageRunId ?? []));
      const rows = ofRuns
        .filter(({ text }) => text.stageRunId !== undefined && !done.has(text.stageRunId))
        .map(mentionRow);
      if (rows.length > 0) await transaction.insert(workFilesSpaceMentions).values(rows);
    });
  }

  async mentioning(entryIds: readonly string[]): Promise<readonly WorkMention[]> {
    const ids = [...new Set(entryIds.filter(canBeRowId))];
    if (ids.length === 0) return [];
    const rows = await this.database
      .select()
      .from(workFilesSpaceMentions)
      .where(isAnyUuid(workFilesSpaceMentions.entryId, ids))
      .orderBy(asc(workFilesSpaceMentions.mentionedAt));
    return rows.map(toMention);
  }
}

function toMention(row: typeof workFilesSpaceMentions.$inferSelect): WorkMention {
  return {
    filesSpaceId: row.filesSpaceId,
    entryId: row.entryId,
    text: {
      kind: row.recordKind,
      recordId: row.recordId,
      ...(row.stageRunId === null ? {} : { stageRunId: row.stageRunId }),
    },
    mentionedBy: creatorOf(row.mentionedBy),
    mentionedAt: row.mentionedAt,
  };
}
