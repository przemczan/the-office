import { refuseIfRuledOtherwise, type RunAsked } from "./agent-calls.js";
import { hasStarted, runAnswerIn, type Answered, type GuardExchange } from "./guard-answers.js";
import { InstalledAppRefused } from "./installed-app-refused.js";
import type { InstalledApp, InstalledAppChange } from "./installed-app.js";
import { exchangeFailure } from "./look.js";
import {
  OPERATION_LABELS,
  sameCommand,
  timeLimitWords,
  type ChangeOperation,
  type OperationCommand,
} from "./operations.js";
import { permissionFor, type AgentPermission } from "./permissions.js";
import type { Approver, OperationEntry, RecordAuthor } from "./record.js";
import {
  didNotStart,
  endedWith,
  keptOutput,
  keptOutputSoFar,
  type RunResult,
} from "./run-result.js";
import type { UserMention } from "./server.js";

/** A Restart, Back up or Update that runs now (spec §2.18, "Changing an app"). */
export interface RunningChange {
  /** Its entry's id, and what the Server knows the run by. */
  readonly runId: string;
  readonly operation: ChangeOperation;
  /** The command as it was when the user asked. */
  readonly command: OperationCommand;
  readonly by: RecordAuthor;
  /** Who approved an Agent's call; it covers the update after a backup too. */
  readonly approvedBy: Approver | null;
  readonly startedAt: Date;
  /** When the Server was asked to start it; null while nothing can run there yet. */
  readonly askedAt: Date | null;
  /** Whether the Server said that it runs. */
  readonly begun: boolean;
  readonly connectionLost: ConnectionLost | null;
  readonly versionBefore: string | null;
  readonly backupSkippedBy: UserMention | null;
  /** The backup that ran before this update. */
  readonly backupRunId: string | null;
  /** The update that starts once this backup succeeded. */
  readonly updateAfter: UpdateAfter | null;
}

/** Since when The Office can't follow a change, and when it last tried. */
export interface ConnectionLost {
  readonly since: Date;
  readonly triedAt: Date;
}

export interface UpdateAfter {
  readonly runId: string;
  readonly command: OperationCommand;
  /** Update's permission as an Agent's call was ruled on; undefined for the user, whom none rules. */
  readonly permission?: AgentPermission | undefined;
}

/** What is asked for; the backup's two are for Update alone. */
export interface ChangeAsked extends RunAsked {
  readonly operation: ChangeOperation;
  /** On Production: update without the backup, this once. */
  readonly skipBackup: boolean;
  /** On Test: back up first all the same. */
  readonly backUpFirst: boolean;
  readonly at: Date;
  readonly newId: () => string;
}

/** Starts a change, or the backup before it; refused while another one runs. */
export function startChange(app: InstalledApp, asked: ChangeAsked): InstalledAppChange {
  const { operation, at, newId } = asked;
  if (app.runningChange !== null) throw new InstalledAppRefused([busyWords(app.runningChange)]);
  const command = app.commands[operation];
  if (command === undefined) throw new InstalledAppRefused(["No command yet."]);
  refuseIfRuledOtherwise(app, asked, asked);
  const isProductionUpdate = operation === "update" && app.mark === "production";
  const backsUpFirst =
    operation === "update" && (isProductionUpdate ? !asked.skipBackup : asked.backUpFirst);
  if (!backsUpFirst) {
    const backupSkippedBy = isProductionUpdate ? userWhoSkips(asked) : null;
    return running(app, {
      ...newRun(newId(), operation, command, asked, at),
      backupSkippedBy,
    });
  }
  const backup = app.commands["back-up"];
  if (backup === undefined) {
    throw new InstalledAppRefused([
      `${app.name} has no Back up command, so nothing backs it up first. Set one, or update without a backup.`,
    ]);
  }
  return running(app, {
    ...newRun(newId(), "back-up", backup, asked, at),
    updateAfter: {
      runId: newId(),
      command,
      ...(asked.by.kind === "person" && { permission: permissionFor(app.permissions, operation) }),
    },
  });
}

/** Skipping the backup before a Production update is always a user's own click. */
function userWhoSkips({ by, approvedBy }: RunAsked): UserMention {
  const user = [by, approvedBy].find((each) => each?.kind === "user");
  if (user?.kind !== "user") {
    throw new InstalledAppRefused([
      "Only the user lets an update of Production run without a backup.",
    ]);
  }
  return { userId: user.userId, name: user.name };
}

/** Why a second change is refused: the one running, and who started it. */
export function busyWords({ operation, by }: RunningChange): string {
  const starter = by.kind === "office" ? "The Office" : by.name;
  return `${OPERATION_LABELS[operation]} is running, started by ${starter}.`;
}

/** When The Office stops following it: its time limit, from the moment the Server was asked. */
export function followedUntil({ askedAt, startedAt, command }: RunningChange): Date {
  return new Date((askedAt ?? startedAt).getTime() + command.timeLimitSeconds * 1000);
}

/** The Server is about to be asked to start it: from here on it may run there. */
export function askingServer(
  app: InstalledApp,
  change: RunningChange,
  versionBefore: string | null,
  askedAt: Date,
): InstalledAppChange {
  return running(app, { ...change, versionBefore, askedAt });
}

/**
 * What the Server printed so far, masked by a mask for an output still coming; it also says the
 * connection holds.
 */
export function withOutputSoFar(
  app: InstalledApp,
  change: RunningChange,
  soFar: Answered,
  hideProjectSecrets: (output: string) => string,
): InstalledAppChange {
  if (!hasStarted(soFar)) return { app, entries: [] };
  const answer = runAnswerIn(soFar);
  const output = "output" in answer ? answer.output : "";
  const next = { ...change, begun: true, connectionLost: null };
  const kept = keptOutputSoFar(app, { output, cutBytes: soFar.cutBytes }, hideProjectSecrets);
  return {
    app: { ...app, runningChange: next },
    entries: [{ ...entryOf(app, next), ...kept }],
  };
}

export function withConnectionLost(
  app: InstalledApp,
  change: RunningChange,
  triedAt: Date,
): InstalledAppChange {
  const since = change.connectionLost?.since ?? triedAt;
  return {
    app: { ...app, runningChange: { ...change, connectionLost: { since, triedAt } } },
    entries: [],
  };
}

/** What an exchange about a change came to: its end, or a connection lost before The Office knew. */
export type ChangeOutcome =
  { readonly kind: "ended"; readonly result: RunResult } | { readonly kind: "lost" };

const LOST: ChangeOutcome = { kind: "lost" };

/** What the exchange that asked the Server to start the change came to. */
export function outcomeOfStart(
  exchange: GuardExchange,
  change: RunningChange,
  serverName: string,
): ChangeOutcome {
  // Cut off without a word, the Server may have started it all the same: following it tells.
  if (exchange.kind === "unreachable") return LOST;
  if (exchange.kind !== "answered") {
    return ended(didNotStart(exchangeFailure(exchange, serverName)));
  }
  const answer = runAnswerIn(exchange);
  if (answer.kind !== "refused") return outcomeOf(answer, exchange.cutBytes, change);
  switch (answer.why) {
    case "no-run":
      return LOST;
    case "busy":
      return ended(didNotStart("Another change of this app is still running on the Server."));
    case "not-started":
      return ended(didNotStart("The Server couldn't start it. Run the setup again."));
    default:
      return ended(didNotStart("The Server refused it. Run the setup again."));
  }
}

/** What the exchange that asked how the change goes on came to. */
export function outcomeOfFollowing(exchange: GuardExchange, change: RunningChange): ChangeOutcome {
  if (exchange.kind !== "answered") return LOST;
  const answer = runAnswerIn(exchange);
  if (answer.kind !== "refused") return outcomeOf(answer, exchange.cutBytes, change);
  if (answer.why !== "no-run") return LOST;
  return ended(
    change.begun
      ? notKnown("The Server no longer has this run. The command may still be running there.")
      : didNotStart("The connection was lost before the Server started it."),
  );
}

/** The end of a change The Office couldn't follow until its time limit. */
export function lostForGood(): RunResult {
  return notKnown(
    "The connection was lost, and didn't come back within its time limit. The command may still be running on the Server.",
  );
}

/**
 * Ends the change. After a backup asked for by an update, the update starts in the same write, or
 * its entry says why it didn't; `updateRefusal` is what else stands in its way, such as the alarm.
 */
export function endChange(
  app: InstalledApp,
  change: RunningChange,
  result: RunResult,
  endedAt: Date,
  hideProjectSecrets: (output: string) => string,
  updateRefusal?: string,
): InstalledAppChange {
  const { ending, reason, exitCode } = result;
  const entry = {
    ...entryOf(app, change),
    endedAt,
    ending,
    reason,
    exitCode,
    ...keptOutput(app, result, hideProjectSecrets),
  };
  const { updateAfter } = change;
  if (updateAfter === null) return { app: { ...app, runningChange: null }, entries: [entry] };
  const update: RunningChange = {
    ...newRun(updateAfter.runId, "update", updateAfter.command, change, endedAt),
    backupRunId: change.runId,
  };
  const refusal =
    backupFailure(result) ?? updateRefusal ?? updateTooLate(app, change, updateAfter, endedAt);
  if (refusal === undefined) {
    return { app: { ...app, runningChange: update }, entries: [entry, entryOf(app, update)] };
  }
  const refused = { ...entryOf(app, update), ...didNotStart(refusal), endedAt };
  return { app: { ...app, runningChange: null }, entries: [entry, refused] };
}

/** Ends what runs as its app is removed: the Server's command goes on, and nobody follows it. */
export function endOnRemoval(app: InstalledApp, at: Date): readonly OperationEntry[] {
  const change = app.runningChange;
  if (change === null) return [];
  const result =
    change.askedAt === null
      ? didNotStart("The app was removed before it started.")
      : notKnown(
          "The app was removed while it ran. The command may still be running on the Server.",
        );
  const { entries } = endChange(app, change, result, at, (output) => output);
  return entries.filter((entry) => entry.kind === "operation");
}

function backupFailure({ ending, exitCode, reason }: RunResult): string | undefined {
  switch (ending) {
    case "succeeded":
      return undefined;
    case "failed":
      return `The backup failed with exit code ${exitCode}.`;
    case "did-not-start":
      return `The backup didn't start: ${reason}`;
    default:
      return `Whether the backup ended well isn't known: ${reason}`;
  }
}

function updateTooLate(
  app: InstalledApp,
  backup: RunningChange,
  { command, permission }: UpdateAfter,
  endedAt: Date,
): string | undefined {
  if (!sameCommand(app.commands.update, command)) {
    return "The Update command changed while the backup ran. Start the update again.";
  }
  if (permission !== undefined && permissionFor(app.permissions, "update") !== permission) {
    return "What Agents may do with Update changed while the backup ran.";
  }
  if (endedAt > followedUntil(backup)) {
    return "The backup ended while The Office couldn't follow it. Start the update again.";
  }
  return undefined;
}

function outcomeOf(
  answer: Exclude<ReturnType<typeof runAnswerIn>, { kind: "refused" }>,
  cutBytes: number,
  { command }: RunningChange,
): ChangeOutcome {
  switch (answer.kind) {
    case "ended":
      return ended(endedWith(answer, cutBytes));
    case "gone":
      return ended(
        notKnown(
          "The Server no longer runs it, and can't say how it ended: it was stopped there, or the Server restarted.",
          answer.output,
          cutBytes,
        ),
      );
    case "timed-out":
      return ended(
        notKnown(
          `It ran past its time limit of ${timeLimitWords(command.timeLimitSeconds)}, and The Office stopped following it. The command may still be running on the Server.`,
          answer.output,
          cutBytes,
        ),
      );
    case "lost":
      return LOST;
  }
}

function ended(result: RunResult): ChangeOutcome {
  return { kind: "ended", result };
}

function notKnown(reason: string, output: string | null = null, cutBytes = 0): RunResult {
  return { ending: "not-known", reason, exitCode: null, output, cutBytes };
}

function newRun(
  runId: string,
  operation: ChangeOperation,
  command: OperationCommand,
  { by, approvedBy }: Pick<RunAsked, "by" | "approvedBy">,
  startedAt: Date,
): RunningChange {
  return {
    runId,
    operation,
    command,
    by,
    approvedBy,
    startedAt,
    askedAt: null,
    begun: false,
    connectionLost: null,
    versionBefore: null,
    backupSkippedBy: null,
    backupRunId: null,
    updateAfter: null,
  };
}

function running(app: InstalledApp, change: RunningChange): InstalledAppChange {
  return { app: { ...app, runningChange: change }, entries: [entryOf(app, change)] };
}

/** The change's entry while it runs; the output kept before stays while this one has none. */
function entryOf(app: InstalledApp, change: RunningChange): OperationEntry {
  return {
    kind: "operation",
    id: change.runId,
    installedAppId: app.id,
    at: change.startedAt,
    by: change.by,
    operation: change.operation,
    why: null,
    commandLine: change.command.line,
    runAs: change.command.runAs,
    endedAt: null,
    ending: null,
    reason: null,
    exitCode: null,
    approvedBy: change.approvedBy,
    backupSkippedBy: change.backupSkippedBy,
    versionBefore: change.versionBefore,
    versionAfter: null,
    backupRunId: change.backupRunId,
    updateRunId: change.updateAfter?.runId ?? null,
    output: null,
    cutBytes: 0,
  };
}
