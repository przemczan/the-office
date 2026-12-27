import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  min,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { RequestOutcome } from "../../domain/shelf-tool-events.js";
import {
  EVENT_TRIES,
  FAILED_RUNS_IN_A_ROW,
  WAITING_EVENTS,
} from "../../domain/background-limits.js";
import {
  LISTED_EVENTS,
  type RecentRuns,
  type RunEvent,
  type ToolRun,
  type WholeToolRun,
} from "../../domain/background-run.js";
import type { BackgroundPart } from "../../domain/declaration.js";
import { runsInBackground, runsOnSchedule, type ShelfTool } from "../../domain/shelf-tool.js";
import type { RecordPlace } from "../../domain/tool-create.js";
import { mayStartRun, SCHEDULE_DUE, type OfficeEvent } from "../../domain/tool-event.js";
import { dueSince } from "../../domain/tool-schedule.js";
import {
  BackgroundRepository,
  type EndedRun,
  type RunningTool,
  type RunToStart,
  type StartedRun,
  type WaitingTool,
} from "../../ports/background-repository.js";
import {
  shelfToolEvents,
  shelfToolRuns,
  shelfTools,
  shelfToolVersions,
} from "./shelf-tools.schema.js";
import type { Transaction } from "./stored-data.js";
import { declarationOf, toolOf } from "./tool-rows.js";

type EventRow = typeof shelfToolEvents.$inferSelect;
type RunRow = typeof shelfToolRuns.$inferSelect;

/** What becomes of a run's events as it ends. */
type Afterwards = "gone" | "given-once-more" | "as-if-never-given";

const AFTERWARDS: Readonly<Record<EndedRun["state"], Afterwards>> = {
  done: "gone",
  "switched-off": "gone",
  failed: "given-once-more",
  "stopped-by-alarm": "as-if-never-given",
};

const { log: _log, events: _events, ...LISTED_COLUMNS } = getTableColumns(shelfToolRuns);

@Injectable()
export class PostgresBackgroundRepository extends BackgroundRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async keep(toolId: string, event: OfficeEvent): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const tool = await heldTool(transaction, toolId);
      if (!tool || !runsInBackground(tool)) return;
      await transaction
        .insert(shelfToolEvents)
        .values({ ...event, toolId })
        .onConflictDoNothing();
      await settleWaiting(transaction, toolId);
    });
  }

  async keepDueTimes(now: Date): Promise<readonly string[]> {
    const due = await this.database
      .select({ id: shelfTools.id })
      .from(shelfTools)
      .where(lte(shelfTools.scheduleNextDueAt, now));
    const kept: string[] = [];
    for (const { id } of due) if (await this.keepDueTimesOf(id, now)) kept.push(id);
    return kept;
  }

  private keepDueTimesOf(toolId: string, now: Date): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      const tool = await heldTool(transaction, toolId);
      if (!tool?.scheduleNextDueAt || tool.scheduleNextDueAt > now) return false;
      const { schedule, scheduleNextDueAt } = tool;
      // The release before knows no schedule, so one it switched off or changed may still have a time.
      const due =
        schedule && runsOnSchedule(tool) ? dueSince(schedule, scheduleNextDueAt, now) : undefined;
      await transaction
        .update(shelfTools)
        .set({ scheduleNextDueAt: due?.next ?? null })
        .where(eq(shelfTools.id, toolId));
      if (!due) return false;
      await transaction.insert(shelfToolEvents).values({
        id: randomUUID(),
        toolId,
        kind: SCHEDULE_DUE,
        record: toolId,
        at: due.last,
        dueTimes: due.count,
        projectIds: [],
      });
      await settleWaiting(transaction, toolId);
      return true;
    });
  }

  async countLeftOut(toolId: string): Promise<void> {
    await this.database
      .update(shelfTools)
      .set({ eventsLeftOut: sql`${shelfTools.eventsLeftOut} + 1` })
      .where(eq(shelfTools.id, toolId));
  }

  async waiting(): Promise<readonly WaitingTool[]> {
    const tools = await this.database
      .select({ toolId: shelfToolEvents.toolId })
      .from(shelfToolEvents)
      .where(isNull(shelfToolEvents.runId))
      .groupBy(shelfToolEvents.toolId)
      .orderBy(asc(min(shelfToolEvents.place)));
    return Promise.all(
      tools.map(async ({ toolId }) => {
        const [last] = await this.database
          .select({ startedAt: shelfToolRuns.startedAt })
          .from(shelfToolRuns)
          .where(eq(shelfToolRuns.toolId, toolId))
          .orderBy(desc(shelfToolRuns.startedAt))
          .limit(1);
        return { toolId, lastStartedAt: last?.startedAt ?? null };
      }),
    );
  }

  start({ id, toolId, at }: RunToStart): Promise<StartedRun | undefined> {
    return this.database.transaction(async (transaction) => {
      const tool = await heldTool(transaction, toolId);
      if (!tool) return undefined;
      const { versionInUse: version } = tool;
      const background = version === null ? null : await backgroundOf(transaction, toolId, version);
      const waiting = await transaction
        .select()
        .from(shelfToolEvents)
        .where(and(eq(shelfToolEvents.toolId, toolId), isNull(shelfToolEvents.runId)))
        .orderBy(asc(shelfToolEvents.place));
      const isTold = (event: EventRow): boolean =>
        background !== null && mayStartRun(tool, background, event);
      const given = waiting.filter(isTold);
      await deleteEvents(
        transaction,
        toolId,
        waiting.filter((event) => !isTold(event)),
      );
      if (version === null || background === null || given.length === 0) return undefined;
      const [counts] = await transaction
        .select({ dropped: shelfTools.eventsDropped, leftOut: shelfTools.eventsLeftOut })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId));
      await transaction.insert(shelfToolRuns).values({
        id,
        toolId,
        version,
        state: "running",
        startedAt: at,
        events: given.map((event) => ({
          // The answer stays in its Thread, not in the record.
          ...eventOf({ ...event, answer: null }),
          at: event.at.toISOString(),
          tries: event.tries + 1,
        })),
        eventsDropped: counts?.dropped ?? 0,
        eventsLeftOut: counts?.leftOut ?? 0,
      });
      await transaction
        .update(shelfTools)
        .set({ eventsDropped: 0, eventsLeftOut: 0 })
        .where(eq(shelfTools.id, toolId));
      await transaction
        .update(shelfToolEvents)
        .set({ runId: id, tries: sql`${shelfToolEvents.tries} + 1` })
        .where(eventsAre(toolId, given));
      return {
        tool,
        version,
        background,
        events: given.map((event) => ({
          ...eventOf(event),
          projectIds: event.projectIds,
          causes: event.causes,
        })),
      };
    });
  }

  async takeBack(runId: string): Promise<void> {
    await this.changeRun(runId, async (transaction, { toolId, eventsDropped, eventsLeftOut }) => {
      await settleEvents(transaction, toolId, runId, "as-if-never-given");
      await transaction.delete(shelfToolRuns).where(eq(shelfToolRuns.id, runId));
      await transaction
        .update(shelfTools)
        .set({
          eventsDropped: sql`${shelfTools.eventsDropped} + ${eventsDropped}`,
          eventsLeftOut: sql`${shelfTools.eventsLeftOut} + ${eventsLeftOut}`,
        })
        .where(eq(shelfTools.id, toolId));
    });
  }

  async end(runId: string, { state, at, error, work }: EndedRun): Promise<void> {
    await this.changeRun(runId, async (transaction, { toolId }) => {
      const eventsSkipped = await settleEvents(transaction, toolId, runId, AFTERWARDS[state]);
      await transaction
        .update(shelfToolRuns)
        .set({ state, endedAt: at, error, ...work, logLines: work.log.length, eventsSkipped })
        .where(eq(shelfToolRuns.id, runId));
    });
  }

  async cut(runId: string, at: Date): Promise<void> {
    await this.changeRun(runId, async (transaction, { toolId }) => {
      const eventsSkipped = await settleEvents(transaction, toolId, runId, "given-once-more");
      await transaction
        .update(shelfToolRuns)
        .set({ state: "cut", endedAt: at, eventsSkipped })
        .where(eq(shelfToolRuns.id, runId));
    });
  }

  async cutRunning(at: Date): Promise<void> {
    const left = await this.database
      .select({ id: shelfToolRuns.id })
      .from(shelfToolRuns)
      .where(eq(shelfToolRuns.state, "running"));
    for (const { id } of left) await this.cut(id, at);
  }

  async dropWaiting(toolId: string, which: "due-times" | "events"): Promise<void> {
    const ofKind = which === "due-times" ? eq : ne;
    await this.database
      .delete(shelfToolEvents)
      .where(
        and(
          eq(shelfToolEvents.toolId, toolId),
          isNull(shelfToolEvents.runId),
          ofKind(shelfToolEvents.kind, SCHEDULE_DUE),
        ),
      );
  }

  async recent(toolId: string, hourBefore: Date, since: Date | null): Promise<RecentRuns> {
    const counted = and(
      eq(shelfToolRuns.toolId, toolId),
      since ? gt(shelfToolRuns.startedAt, since) : undefined,
    );
    // Neither a run the alarm or a restart ended, nor one switched off, says whether the tool fails.
    const last = await this.database
      .select({ state: shelfToolRuns.state })
      .from(shelfToolRuns)
      .where(and(counted, inArray(shelfToolRuns.state, ["done", "failed"])))
      .orderBy(desc(shelfToolRuns.startedAt), desc(shelfToolRuns.id))
      .limit(FAILED_RUNS_IN_A_ROW);
    const [runs] = await this.database
      .select({ withinTheHour: count() })
      .from(shelfToolRuns)
      .where(and(counted, gte(shelfToolRuns.startedAt, hourBefore)));
    const lastDone = last.findIndex(({ state }) => state === "done");
    return {
      failedInARow: lastDone === -1 ? last.length : lastDone,
      withinTheHour: runs?.withinTheHour ?? 0,
    };
  }

  running(): Promise<readonly RunningTool[]> {
    return this.database
      .select({
        runId: shelfToolRuns.id,
        toolId: shelfToolRuns.toolId,
        name: shelfTools.name,
        startedAt: shelfToolRuns.startedAt,
      })
      .from(shelfToolRuns)
      .innerJoin(shelfTools, eq(shelfTools.id, shelfToolRuns.toolId))
      .where(eq(shelfToolRuns.state, "running"))
      .orderBy(asc(shelfToolRuns.startedAt), asc(shelfToolRuns.id));
  }

  newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolRun[]> {
    const { events, startedAt, id } = shelfToolRuns;
    return this.database
      .select({
        ...LISTED_COLUMNS,
        // Cut here, as a run may have a thousand.
        events: sql<
          readonly RunEvent[]
        >`jsonb_path_query_array(${events}, ${`$[0 to ${LISTED_EVENTS - 1}]`}::jsonpath)`,
        eventCount: sql<number>`jsonb_array_length(${events})`,
      })
      .from(shelfToolRuns)
      .where(
        and(
          eq(shelfToolRuns.toolId, toolId),
          after && or(lt(startedAt, after.at), and(eq(startedAt, after.at), lt(id, after.id))),
        ),
      )
      .orderBy(desc(startedAt), desc(id))
      .limit(limit);
  }

  async run(toolId: string, runId: string): Promise<WholeToolRun | undefined> {
    const [row] = await this.database
      .select()
      .from(shelfToolRuns)
      .where(and(eq(shelfToolRuns.id, runId), eq(shelfToolRuns.toolId, toolId)));
    return row && { ...row, eventCount: row.events.length };
  }

  async deleteRunsBefore(time: Date): Promise<void> {
    await this.database
      .delete(shelfToolRuns)
      .where(and(lt(shelfToolRuns.startedAt, time), isNotNull(shelfToolRuns.endedAt)));
  }

  /** Changes a run still running, its tool held first as every other change here does. */
  private async changeRun(
    runId: string,
    change: (transaction: Transaction, run: RunRow) => Promise<void>,
  ): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [run] = await transaction
        .select()
        .from(shelfToolRuns)
        .where(and(eq(shelfToolRuns.id, runId), eq(shelfToolRuns.state, "running")));
      if (!run || !(await heldTool(transaction, run.toolId))) return;
      await change(transaction, run);
    });
  }
}

/** The tool, held from everyone else until the transaction ends. */
async function heldTool(transaction: Transaction, toolId: string): Promise<ShelfTool | undefined> {
  const [row] = await transaction
    .select()
    .from(shelfTools)
    .where(eq(shelfTools.id, toolId))
    .for("update");
  return row && toolOf(row);
}

async function backgroundOf(
  transaction: Transaction,
  toolId: string,
  number: number,
): Promise<BackgroundPart | null> {
  const [version] = await transaction
    .select({ declaration: shelfToolVersions.declaration })
    .from(shelfToolVersions)
    .where(and(eq(shelfToolVersions.toolId, toolId), eq(shelfToolVersions.number, number)));
  return version ? declarationOf(version.declaration).background : null;
}

/** Settles the events of a run that ended; answers how many are never given again though it failed. */
async function settleEvents(
  transaction: Transaction,
  toolId: string,
  runId: string,
  afterwards: Afterwards,
): Promise<number> {
  const ofRun = eq(shelfToolEvents.runId, runId);
  if (afterwards === "gone") {
    await transaction.delete(shelfToolEvents).where(ofRun);
    return 0;
  }
  const skipped =
    afterwards === "given-once-more"
      ? await transaction
          .delete(shelfToolEvents)
          .where(and(ofRun, gte(shelfToolEvents.tries, EVENT_TRIES)))
          .returning({ id: shelfToolEvents.id })
      : [];
  await transaction
    .update(shelfToolEvents)
    .set({
      runId: null,
      ...(afterwards === "as-if-never-given" && { tries: sql`${shelfToolEvents.tries} - 1` }),
    })
    .where(ofRun);
  await settleWaiting(transaction, toolId);
  return skipped.length;
}

/** Leaves of the events that wait one `schedule.due`, and no more than may wait. */
async function settleWaiting(transaction: Transaction, toolId: string): Promise<void> {
  await joinDueTimes(transaction, toolId);
  await dropPastLimit(transaction, toolId);
}

/** Makes the newest `schedule.due` that waits stand for the others, which go. */
async function joinDueTimes(transaction: Transaction, toolId: string): Promise<void> {
  const [newest, ...others] = await transaction
    .select({ id: shelfToolEvents.id, dueTimes: shelfToolEvents.dueTimes })
    .from(shelfToolEvents)
    .where(
      and(
        eq(shelfToolEvents.toolId, toolId),
        eq(shelfToolEvents.kind, SCHEDULE_DUE),
        isNull(shelfToolEvents.runId),
      ),
    )
    .orderBy(desc(shelfToolEvents.place));
  if (!newest || others.length === 0) return;
  const dueTimes = [newest, ...others].reduce((sum, event) => sum + (event.dueTimes ?? 1), 0);
  await deleteEvents(transaction, toolId, others);
  await transaction
    .update(shelfToolEvents)
    .set({ dueTimes })
    .where(eventsAre(toolId, [newest]));
}

/** Drops the oldest events past those that may wait, counted on the tool, which is held. */
async function dropPastLimit(transaction: Transaction, toolId: string): Promise<void> {
  const tooMany = await transaction
    .select({ id: shelfToolEvents.id })
    .from(shelfToolEvents)
    .where(and(eq(shelfToolEvents.toolId, toolId), isNull(shelfToolEvents.runId)))
    .orderBy(desc(shelfToolEvents.place))
    .offset(WAITING_EVENTS);
  if (tooMany.length === 0) return;
  await deleteEvents(transaction, toolId, tooMany);
  await transaction
    .update(shelfTools)
    .set({ eventsDropped: sql`${shelfTools.eventsDropped} + ${tooMany.length}` })
    .where(eq(shelfTools.id, toolId));
}

async function deleteEvents(
  transaction: Transaction,
  toolId: string,
  events: readonly Pick<EventRow, "id">[],
): Promise<void> {
  if (events.length > 0) {
    await transaction.delete(shelfToolEvents).where(eventsAre(toolId, events));
  }
}

function eventsAre(toolId: string, events: readonly Pick<EventRow, "id">[]) {
  return and(
    eq(shelfToolEvents.toolId, toolId),
    inArray(
      shelfToolEvents.id,
      events.map(({ id }) => id),
    ),
  );
}

/** The event as a tool gets it, without the fields its kind has none of. */
function eventOf(row: EventRow) {
  const { id, kind, record, at, from, to, outcome, answer, dueTimes } = row;
  return {
    id,
    kind,
    record,
    at,
    ...(from !== null && { from }),
    ...(to !== null && { to }),
    ...(kind === "request.answered" && requestOutcomeOf(row)),
    ...(outcome !== null && { outcome }),
    ...(answer !== null && { answer }),
    ...(dueTimes !== null && { dueTimes }),
  };
}

/** The release before kept creates alone, with no `request`. */
function requestOutcomeOf({ request, created, about }: EventRow): RequestOutcome {
  return request === null || request === "create"
    ? { request: "create", created }
    : { request, about };
}
