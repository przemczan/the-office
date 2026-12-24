import type {
  InstalledApp,
  InstalledAppSummary,
  NewestReading,
  RecordEntry,
  RemovedInstalledApp,
  RunningChange,
  RunWithOutput,
  StatusReading,
} from "@the-office/contracts";
import type { AppOnServer, FullAccessNeighbour } from "../../application/installed-apps.js";
import {
  setupStateOf,
  type InstalledApp as InstalledAppRecord,
  type RemovedInstalledApp as RemovedRecord,
} from "../../domain/installed-app.js";
import { fullAccessStateOf } from "../../domain/full-access.js";
import { OPERATIONS } from "../../domain/operations.js";
import { permissionFor } from "../../domain/permissions.js";
import type {
  ListedEntry,
  NewestReading as NewestReadingRecord,
  OperationEntry,
} from "../../domain/record.js";
import {
  followedUntil,
  type RunningChange as RunningChangeRecord,
} from "../../domain/running-change.js";
import { serverState } from "../../domain/server.js";
import {
  fullAccessAccountFor,
  fullAccessCommandFor,
  removalCommandFor,
  setupCommandFor,
} from "../../domain/server-setup.js";
import type { StatusReading as StatusReadingRecord } from "../../domain/status-reading.js";

/** An app's neighbours with Full access, told of any app. */
export type ReachedBy = (app: InstalledAppRecord) => readonly FullAccessNeighbour[];

export function toInstalledAppSummary(
  { app, server }: AppOnServer,
  reachedBy: ReachedBy,
): InstalledAppSummary {
  const { id, projectId, name, mark, commands, status, statusFailure, setupCheck } = app;
  const { state, outOfDate, earlierVersion } = setupStateOf(app, server);
  return {
    id,
    projectId,
    name,
    mark,
    server: {
      id: server.id,
      name: server.name,
      state: serverState(server),
      unreachableReason: server.unreachableReason,
    },
    setup: {
      state,
      outOfDate: [...outOfDate],
      earlierVersion,
      checkedAt: setupCheck?.checkedAt.toISOString() ?? null,
    },
    status: status && { ...toStatusReading(status), readAt: status.readAt.toISOString() },
    statusFailure: statusFailure && { ...statusFailure, at: statusFailure.at.toISOString() },
    runningChange: app.runningChange && toRunningChange(app.runningChange),
    operationsWithCommand: OPERATIONS.filter((operation) => commands[operation] !== undefined),
    permissions: toPermissions(app),
    fullAccess: fullAccessStateOf(app),
    reachedWithFullAccessBy: [...reachedBy(app)],
  };
}

export function toInstalledApp(found: AppOnServer, reachedBy: ReachedBy): InstalledApp {
  const { app, server } = found;
  const { account, commands, key, notes, statusFields } = app;
  return {
    ...toInstalledAppSummary(found, reachedBy),
    addedAt: app.addedAt.toISOString(),
    addedBy: app.addedBy,
    commands: toCommands(app),
    statusFields: {
      versionFollows: statusFields.versionFollows,
      healthyTexts: [...statusFields.healthyTexts],
      unhealthyTexts: [...statusFields.unhealthyTexts],
    },
    notes: { ...notes, changedAt: notes.changedAt?.toISOString() ?? null },
    textsToHide: app.textsToHide.map(({ id, name }) => ({ id, name })),
    account,
    key: {
      fingerprint: key.publicKey.fingerprint,
      madeAt: key.madeAt.toISOString(),
      madeBy: key.madeBy,
    },
    setupCommand: setupCommandFor({
      account,
      appName: app.name,
      serverName: server.name,
      publicKey: key.publicKey,
      commands,
    }),
    removalCommand: removalCommandFor(account),
    fullAccessTurnedOn: toFullAccessTurnedOn(found),
    fullAccessRemovalCommand: toFullAccessRemovalCommand(app),
  };
}

function toFullAccessTurnedOn({ app, server }: AppOnServer): InstalledApp["fullAccessTurnedOn"] {
  if (app.fullAccess === null) return null;
  const { key, check } = app.fullAccess;
  return {
    at: key.madeAt.toISOString(),
    by: key.madeBy,
    checkedAt: check?.checkedAt.toISOString() ?? null,
    setupCommand: fullAccessCommandFor({
      account: fullAccessAccountFor(app.account),
      appName: app.name,
      serverName: server.name,
      publicKey: key.publicKey,
    }),
  };
}

function toFullAccessRemovalCommand({
  account,
  hadFullAccess,
}: Pick<InstalledAppRecord, "account" | "hadFullAccess">): string | null {
  return hadFullAccess ? removalCommandFor(fullAccessAccountFor(account)) : null;
}

export function toRemovedInstalledApp(removed: RemovedRecord): RemovedInstalledApp {
  const { id, name, serverName, removedAt, removedBy, account } = removed;
  return {
    id,
    name,
    serverName,
    removedAt: removedAt.toISOString(),
    removedBy,
    removalCommand: removalCommandFor(account),
    fullAccessRemovalCommand: toFullAccessRemovalCommand(removed),
  };
}

export function toStatusReading(reading: StatusReadingRecord): StatusReading {
  const { version, versionLine, health, healthLine, healthReason } = reading;
  return { version, versionLine, health, healthLine, healthReason };
}

export function toRecordEntry(entry: ListedEntry): RecordEntry {
  if (entry.kind === "operation") return toOperationEntry(entry);
  const { kind, id, at, by, what, from, to, proposedBy } = entry;
  return { kind, id, at: at.toISOString(), by, what, from, to, proposedBy };
}

export function toRunWithOutput(run: OperationEntry): RunWithOutput {
  const { output, cutBytes } = run;
  return { ...toOperationEntry({ ...run, hasOutput: output !== null }), output, cutBytes };
}

export function toNewestReading({ run, failure }: NewestReadingRecord): NewestReading {
  return {
    run: run === undefined ? null : toRunWithOutput(run),
    failure: failure === undefined ? null : { ...failure, at: failure.at.toISOString() },
  };
}

function toOperationEntry(
  entry: Extract<ListedEntry, { kind: "operation" }>,
): Extract<RecordEntry, { kind: "operation" }> {
  return {
    kind: entry.kind,
    id: entry.id,
    at: entry.at.toISOString(),
    by: entry.by,
    operation: entry.operation,
    why: entry.why,
    commandLine: entry.commandLine,
    runAs: entry.runAs,
    endedAt: entry.endedAt?.toISOString() ?? null,
    ending: entry.ending,
    reason: entry.reason,
    exitCode: entry.exitCode,
    approvedBy: entry.approvedBy,
    backupSkippedBy: entry.backupSkippedBy,
    versionBefore: entry.versionBefore,
    versionAfter: entry.versionAfter,
    backupRunId: entry.backupRunId,
    updateRunId: entry.updateRunId,
    hasOutput: entry.hasOutput,
  };
}

function toRunningChange(change: RunningChangeRecord): RunningChange {
  const { runId, operation, by, startedAt, connectionLost, updateAfter } = change;
  return {
    runId,
    operation,
    by,
    startedAt: startedAt.toISOString(),
    followedUntil: followedUntil(change).toISOString(),
    connectionLost: connectionLost && {
      since: connectionLost.since.toISOString(),
      triedAt: connectionLost.triedAt.toISOString(),
    },
    updateRunId: updateAfter?.runId ?? null,
  };
}

function toPermissions({ permissions }: InstalledAppRecord): InstalledAppSummary["permissions"] {
  return {
    status: permissionFor(permissions, "status"),
    logs: permissionFor(permissions, "logs"),
    restart: permissionFor(permissions, "restart"),
    "back-up": permissionFor(permissions, "back-up"),
    update: permissionFor(permissions, "update"),
    "any-command": permissionFor(permissions, "any-command"),
  };
}

function toCommands({ commands }: InstalledAppRecord): InstalledApp["commands"] {
  return {
    status: commands.status ?? null,
    logs: commands.logs ?? null,
    restart: commands.restart ?? null,
    "back-up": commands["back-up"] ?? null,
    update: commands.update ?? null,
  };
}
