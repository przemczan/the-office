import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { afterCursor, newestFirst } from "../../../../platform/database/page-sql.js";
import { appNameTaken } from "../../domain/installed-app-refused.js";
import type {
  AppKey,
  InstalledApp,
  InstalledAppChange,
  RemovedInstalledApp,
  SetupCheck,
} from "../../domain/installed-app.js";
import {
  CHANGE_OPERATIONS,
  type LookOperation,
  type Operation,
  type RunKind,
} from "../../domain/operations.js";
import type {
  ListedEntry,
  OperationEntry,
  RecordAuthor,
  RecordEntry,
  RecordShows,
  RunEnding,
} from "../../domain/record.js";
import type { RunningChange } from "../../domain/running-change.js";
import {
  InstalledAppRepository,
  type InstalledAppRemoval,
} from "../../ports/installed-app-repository.js";
import {
  installedAppRecordEntries,
  installedApps,
  type StoredKey,
  type StoredRunningChange,
  type StoredSetupCheck,
} from "./installed-apps.schema.js";
import { isUniqueViolation } from "./postgres-errors.js";

type AppRow = typeof installedApps.$inferSelect;
type EntryRow = typeof installedAppRecordEntries.$inferSelect;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const LOOKS: readonly LookOperation[] = ["status", "logs"];
/** The endings of a run whose command ended by itself, which say what the app is like. */
const ENDED: readonly RunEnding[] = ["succeeded", "failed"];

const {
  output: _output,
  cutBytes: _cutBytes,
  ...listedColumns
} = getTableColumns(installedAppRecordEntries);

@Injectable()
export class PostgresInstalledAppRepository extends InstalledAppRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async list(projectId?: string): Promise<readonly InstalledApp[]> {
    const ofProject = projectId === undefined ? undefined : eq(installedApps.projectId, projectId);
    const rows = await this.database
      .select()
      .from(installedApps)
      .where(and(isNull(installedApps.removedAt), ofProject))
      .orderBy(asc(installedApps.addedAt), asc(installedApps.id));
    return rows.map(appOf);
  }

  async removed(projectId: string): Promise<readonly RemovedInstalledApp[]> {
    const rows = await this.database
      .select()
      .from(installedApps)
      .where(and(eq(installedApps.projectId, projectId), isNotNull(installedApps.removedAt)))
      .orderBy(desc(installedApps.removedAt), desc(installedApps.id));
    return rows.map(removedAppOf);
  }

  async get(id: string): Promise<InstalledApp | undefined> {
    const [row] = await this.database.select().from(installedApps).where(stillThere(id));
    return row && appOf(row);
  }

  async isKnown(id: string): Promise<boolean> {
    const rows = await this.database
      .select({ id: installedApps.id })
      .from(installedApps)
      .where(eq(installedApps.id, id));
    return rows.length > 0;
  }

  async add({ app, entries }: InstalledAppChange): Promise<void> {
    await this.refusingNameTaken(app.name, async (transaction) => {
      await transaction.insert(installedApps).values({ id: app.id, ...columnsOf(app) });
      await addEntries(transaction, entries);
    });
  }

  async update(
    id: string,
    change: (app: InstalledApp) => InstalledAppChange,
  ): Promise<InstalledApp | undefined> {
    let name = "";
    return this.refusingNameTaken(
      () => name,
      async (transaction) => {
        const [row] = await transaction
          .select()
          .from(installedApps)
          .where(stillThere(id))
          .for("update");
        if (row === undefined) return undefined;
        const { app, entries, maskKept } = change(appOf(row));
        name = app.name;
        await transaction.update(installedApps).set(columnsOf(app)).where(eq(installedApps.id, id));
        if (maskKept) await maskKeptOutputs(transaction, id, maskKept);
        await addEntries(transaction, entries);
        return app;
      },
    );
  }

  async setVersionAfter(id: string, runId: string, versionAfter: string): Promise<void> {
    const { installedAppId, id: entryId } = installedAppRecordEntries;
    await this.database
      .update(installedAppRecordEntries)
      .set({ versionAfter })
      .where(and(eq(installedAppId, id), eq(entryId, runId)));
  }

  async remove(
    id: string,
    { serverName, removedAt, removedBy, entriesOf }: InstalledAppRemoval,
  ): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      const [row] = await transaction
        .select()
        .from(installedApps)
        .where(stillThere(id))
        .for("update");
      if (row === undefined) return false;
      await transaction
        .update(installedApps)
        .set({
          serverId: null,
          serverName,
          removedAt,
          removedBy,
          commands: {},
          notes: "",
          permissions: {},
          fullAccess: null,
          textsToHide: [],
          runningChange: null,
        })
        .where(eq(installedApps.id, id));
      await addEntries(transaction, entriesOf(appOf(row)));
      return true;
    });
  }

  endRunOfRemoved(run: OperationEntry): Promise<void> {
    return this.database.transaction((transaction) => addRun(transaction, run));
  }

  async endCommandsLeft(endedAt: Date, reason: string): Promise<void> {
    const { operation, ending } = installedAppRecordEntries;
    await this.database
      .update(installedAppRecordEntries)
      .set({ endedAt, ending: "not-known", reason })
      .where(and(eq(operation, "any-command"), isNull(ending)));
  }

  async entries(
    id: string,
    shows: RecordShows,
    after: { readonly at: Date; readonly id: string } | undefined,
    limit: number,
  ): Promise<readonly ListedEntry[]> {
    const { at, id: entryId } = installedAppRecordEntries;
    const rows = await this.database
      .select({
        ...listedColumns,
        hasOutput: sql<boolean>`${installedAppRecordEntries.output} is not null`,
      })
      .from(installedAppRecordEntries)
      .where(and(shown(id, shows), afterCursor(after, at, entryId)))
      .orderBy(...newestFirst(at, entryId))
      .limit(limit);
    return rows.map(({ hasOutput, ...row }) => {
      const entry = entryOf({ ...row, output: null, cutBytes: 0 });
      if (entry.kind === "setting") return entry;
      const { output: _none, cutBytes: _notRead, ...run } = entry;
      return { ...run, hasOutput };
    });
  }

  async countEntries(id: string, shows: RecordShows): Promise<number> {
    const [row] = await this.database
      .select({ total: count() })
      .from(installedAppRecordEntries)
      .where(shown(id, shows));
    return row?.total ?? 0;
  }

  async run(id: string, entryId: string): Promise<OperationEntry | undefined> {
    const [row] = await this.database
      .select()
      .from(installedAppRecordEntries)
      .where(
        and(
          eq(installedAppRecordEntries.installedAppId, id),
          eq(installedAppRecordEntries.id, entryId),
        ),
      );
    return row && runOf(row);
  }

  newestEnded(id: string, operation: LookOperation): Promise<OperationEntry | undefined> {
    const ended = inArray(installedAppRecordEntries.ending, [...ENDED]);
    return this.newestRun(and(ofOperation(id, operation), ended));
  }

  newestOfTool(
    id: string,
    operation: LookOperation,
    toolId: string,
  ): Promise<OperationEntry | undefined> {
    return this.newestRun(and(ofOperation(id, operation), isOfTool(toolId)));
  }

  newestAsked(id: string, operation: Operation): Promise<OperationEntry | undefined> {
    return this.newestRun(ofOperation(id, operation));
  }

  async forgetOld({
    looks,
    outputs,
  }: {
    readonly looks: Date;
    readonly outputs: Date;
  }): Promise<void> {
    const entries = installedAppRecordEntries;
    // The newest that ended of each app still there stays: its page goes on showing it.
    const shownNow = this.database
      .selectDistinctOn([entries.installedAppId, entries.operation], { id: entries.id })
      .from(entries)
      .innerJoin(installedApps, eq(installedApps.id, entries.installedAppId))
      .where(
        and(
          isNull(installedApps.removedAt),
          inArray(entries.operation, [...LOOKS]),
          inArray(entries.ending, [...ENDED]),
        ),
      )
      .orderBy(entries.installedAppId, entries.operation, desc(entries.at), desc(entries.id));
    await this.database
      .delete(entries)
      .where(
        and(
          inArray(entries.operation, [...LOOKS]),
          lt(entries.at, looks),
          notInArray(entries.id, shownNow),
        ),
      );
    await this.database
      .update(entries)
      .set({ output: null })
      .where(
        and(
          isNotNull(entries.output),
          notInArray(entries.operation, [...LOOKS]),
          lt(entries.at, outputs),
        ),
      );
  }

  private async newestRun(among: SQL | undefined): Promise<OperationEntry | undefined> {
    const { at, id } = installedAppRecordEntries;
    const [row] = await this.database
      .select()
      .from(installedAppRecordEntries)
      .where(among)
      .orderBy(...newestFirst(at, id))
      .limit(1);
    return row && runOf(row);
  }

  /** Two users giving one name at once both pass the check before; the unique index tells. */
  private async refusingNameTaken<Result>(
    name: string | (() => string),
    write: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> {
    try {
      return await this.database.transaction(write);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw appNameTaken(typeof name === "string" ? name : name());
      }
      throw error;
    }
  }
}

async function addEntries(
  transaction: Transaction,
  entries: readonly RecordEntry[],
): Promise<void> {
  for (const entry of entries) {
    if (entry.kind === "operation") await addRun(transaction, entry);
    else
      await transaction
        .insert(installedAppRecordEntries)
        .values({ ...entry, ...storedAuthor(entry.by) });
  }
}

/** The release before knows no tool as an author, so its own column says which one it was. */
function storedAuthor(by: RecordAuthor): Pick<EntryRow, "by" | "tool"> {
  return by.kind === "tool"
    ? { by: { kind: "office" }, tool: { id: by.toolId, name: by.name } }
    : { by, tool: null };
}

/** Adds a run, or goes on with its entry while it hasn't ended; an ended one never changes here. */
async function addRun(transaction: Transaction, run: OperationEntry): Promise<void> {
  await forgetEarlierOutputs(transaction, run);
  const { endedAt, ending, reason, exitCode, versionBefore, output, cutBytes } = run;
  await transaction
    .insert(installedAppRecordEntries)
    .values({ ...run, ...storedAuthor(run.by) })
    .onConflictDoUpdate({
      target: installedAppRecordEntries.id,
      set: {
        endedAt,
        ending,
        reason,
        exitCode,
        versionBefore,
        // What was printed before stays when the end came without an output.
        ...(output !== null && { output, cutBytes }),
      },
      setWhere: isNull(installedAppRecordEntries.ending),
    });
}

/**
 * Of Status and Logs only the newest output is kept (spec §2.18, "How long the record is kept").
 * One cut off replaces only one cut off before it, as the page still shows the last that ended. A
 * Shelf tool's stays until that tool reads again, as it is answered with it meanwhile.
 */
async function forgetEarlierOutputs(
  transaction: Transaction,
  { installedAppId, operation, by, ending, output }: OperationEntry,
): Promise<void> {
  if (!LOOKS.some((look) => look === operation) || output === null) return;
  const { ending: earlierEnding, tool: earlierTool } = installedAppRecordEntries;
  const replaced = ENDED.some((ended) => ended === ending)
    ? undefined
    : or(isNull(earlierEnding), notInArray(earlierEnding, [...ENDED]));
  await transaction
    .update(installedAppRecordEntries)
    .set({ output: null })
    .where(
      and(
        ofOperation(installedAppId, operation),
        isNotNull(installedAppRecordEntries.output),
        by.kind === "tool" ? or(isNull(earlierTool), isOfTool(by.toolId)) : isNull(earlierTool),
        replaced,
      ),
    );
}

async function maskKeptOutputs(
  transaction: Transaction,
  installedAppId: string,
  mask: (output: string) => string,
): Promise<void> {
  const { id, output } = installedAppRecordEntries;
  const rows = await transaction
    .select({ id, output })
    .from(installedAppRecordEntries)
    .where(and(eq(installedAppRecordEntries.installedAppId, installedAppId), isNotNull(output)));
  for (const row of rows) {
    const masked = row.output && mask(row.output);
    if (masked === row.output) continue;
    await transaction
      .update(installedAppRecordEntries)
      .set({ output: masked })
      .where(eq(id, row.id));
  }
}

function stillThere(id: string): SQL | undefined {
  return and(eq(installedApps.id, id), isNull(installedApps.removedAt));
}

function isOfTool(toolId: string): SQL {
  return sql`${installedAppRecordEntries.tool}->>'id' = ${toolId}`;
}

function ofOperation(installedAppId: string, operation: RunKind): SQL | undefined {
  return and(
    eq(installedAppRecordEntries.installedAppId, installedAppId),
    eq(installedAppRecordEntries.operation, operation),
  );
}

function shown(installedAppId: string, shows: RecordShows): SQL | undefined {
  const { kind, operation } = installedAppRecordEntries;
  const narrowed: Readonly<Record<RecordShows, SQL | undefined>> = {
    all: undefined,
    changes: inArray(operation, [...CHANGE_OPERATIONS]),
    "any-command": eq(operation, "any-command"),
    "status-and-logs": inArray(operation, [...LOOKS]),
    settings: eq(kind, "setting"),
  };
  return and(eq(installedAppRecordEntries.installedAppId, installedAppId), narrowed[shows]);
}

function columnsOf(app: InstalledApp): Omit<typeof installedApps.$inferInsert, "id"> {
  const {
    id: _id,
    notes,
    key,
    fullAccess,
    setupCheck,
    status,
    statusFailure,
    runningChange,
    ...columns
  } = app;
  return {
    ...columns,
    notes: notes.text,
    notesChangedAt: notes.changedAt,
    notesChangedBy: notes.changedBy,
    key: storedKeyOf(key),
    fullAccess: fullAccess && {
      key: storedKeyOf(fullAccess.key),
      check: fullAccess.check && storedCheckOf(fullAccess.check),
    },
    setupCheck: setupCheck && storedCheckOf(setupCheck),
    status: status && { ...status, readAt: status.readAt.toISOString() },
    statusFailure: statusFailure && { ...statusFailure, at: statusFailure.at.toISOString() },
    runningChange: runningChange && storedChangeOf(runningChange),
  };
}

function appOf(row: AppRow): InstalledApp {
  const { key, fullAccess, setupCheck, status, statusFailure, runningChange } = row;
  return {
    id: row.id,
    projectId: row.projectId,
    serverId: required(row.serverId, "server_id"),
    name: row.name,
    mark: row.mark,
    commands: row.commands,
    statusFields: row.statusFields,
    notes: { text: row.notes, changedAt: row.notesChangedAt, changedBy: row.notesChangedBy },
    permissions: row.permissions,
    textsToHide: row.textsToHide,
    account: row.account,
    key: keyOf(key),
    fullAccess: fullAccess && {
      key: keyOf(fullAccess.key),
      check: fullAccess.check && checkOf(fullAccess.check),
    },
    hadFullAccess: row.hadFullAccess,
    setupCheck: setupCheck && checkOf(setupCheck),
    status: status && { ...status, readAt: new Date(status.readAt) },
    statusFailure: statusFailure && { ...statusFailure, at: new Date(statusFailure.at) },
    runningChange: runningChange && changeOf(runningChange),
    addedAt: row.addedAt,
    addedBy: row.addedBy,
  };
}

function storedKeyOf(key: AppKey): StoredKey {
  return { ...key, madeAt: key.madeAt.toISOString() };
}

function keyOf(stored: StoredKey): AppKey {
  return { ...stored, madeAt: new Date(stored.madeAt) };
}

function storedCheckOf(check: SetupCheck): StoredSetupCheck {
  return { ...check, checkedAt: check.checkedAt.toISOString() };
}

function checkOf(stored: StoredSetupCheck): SetupCheck {
  return { ...stored, checkedAt: new Date(stored.checkedAt) };
}

function storedChangeOf(change: RunningChange): StoredRunningChange {
  const { startedAt, askedAt, connectionLost } = change;
  return {
    ...change,
    startedAt: startedAt.toISOString(),
    askedAt: askedAt && askedAt.toISOString(),
    connectionLost: connectionLost && {
      since: connectionLost.since.toISOString(),
      triedAt: connectionLost.triedAt.toISOString(),
    },
  };
}

function changeOf(stored: StoredRunningChange): RunningChange {
  const { startedAt, askedAt, connectionLost } = stored;
  return {
    ...stored,
    // One that ran as The Office was updated may have been kept before approvals were.
    approvedBy: stored.approvedBy ?? null,
    startedAt: new Date(startedAt),
    askedAt: askedAt === null ? null : new Date(askedAt),
    connectionLost: connectionLost && {
      since: new Date(connectionLost.since),
      triedAt: new Date(connectionLost.triedAt),
    },
  };
}

function removedAppOf(row: AppRow): RemovedInstalledApp {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    serverName: required(row.serverName, "server_name"),
    account: row.account,
    hadFullAccess: row.hadFullAccess,
    removedAt: required(row.removedAt, "removed_at"),
    removedBy: required(row.removedBy, "removed_by"),
  };
}

function entryOf(row: EntryRow): RecordEntry {
  const { id, installedAppId, at, kind, tool } = row;
  const by: RecordAuthor = tool ? { kind: "tool", toolId: tool.id, name: tool.name } : row.by;
  const base = { id, installedAppId, at, by };
  if (kind === "setting") {
    const { from, to, proposedBy } = row;
    return { ...base, kind, what: required(row.what, "what"), from, to, proposedBy };
  }
  return {
    ...base,
    kind,
    operation: required(row.operation, "operation"),
    why: row.why,
    commandLine: required(row.commandLine, "command_line"),
    runAs: required(row.runAs, "run_as"),
    endedAt: row.endedAt,
    ending: row.ending,
    reason: row.reason,
    exitCode: row.exitCode,
    approvedBy: row.approvedBy,
    backupSkippedBy: row.backupSkippedBy,
    versionBefore: row.versionBefore,
    versionAfter: row.versionAfter,
    backupRunId: row.backupRunId,
    updateRunId: row.updateRunId,
    output: row.output,
    cutBytes: row.cutBytes,
  };
}

function runOf(row: EntryRow): OperationEntry | undefined {
  const entry = entryOf(row);
  return entry.kind === "operation" ? entry : undefined;
}

/** A column only the other kind of row leaves empty. */
function required<Value>(value: Value | null, column: string): Value {
  if (value === null) throw new Error(`An Installed app's record has no ${column}.`);
  return value;
}
