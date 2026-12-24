import { runAnswerIn, setupAnswerIn, type GuardExchange } from "./guard-answers.js";
import {
  isOnServer,
  type InstalledApp,
  type InstalledAppChange,
  type SetupCheck,
} from "./installed-app.js";
import {
  isChange,
  sameCommand,
  timeLimitWords,
  type LookOperation,
  type Operation,
  type OperationCommand,
} from "./operations.js";
import type { Approver, OperationEntry, RecordAuthor } from "./record.js";
import { didNotStart, endedWith, keptOutput, type RunResult } from "./run-result.js";
import { readStatus } from "./status-reading.js";

/** One Status or Logs, from its asking to its end. */
export interface Look {
  readonly id: string;
  readonly operation: LookOperation;
  readonly command: OperationCommand;
  readonly by: RecordAuthor;
  readonly approvedBy: Approver | null;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly result: RunResult;
}

/** The app after a Status or Logs, with the entry that records it. */
export interface KeptLook extends InstalledAppChange {
  readonly entry: OperationEntry;
}

/** What a reading that gave nothing says when its entry has no reason of its own. */
export const DID_NOT_FINISH = "It didn't finish.";
/** The setup whose guard keeps a change running apart from its connection. */
const FIRST_VERSION_WITH_CHANGES = 2;
const SETUP_MISSING = "Run the setup on the Server first.";

/** What `check` said of the setup; undefined when the Server didn't get to say. */
export function setupCheckIn(exchange: GuardExchange, checkedAt: Date): SetupCheck | undefined {
  if (exchange.kind === "answered") return { answer: setupAnswerIn(exchange), checkedAt };
  if (exchange.kind === "not-let-in") return { answer: { kind: "no-setup" }, checkedAt };
  return undefined;
}

/** Why the exchange itself let nothing run; undefined when the guard answered. */
export function exchangeFailure(
  exchange: Exclude<GuardExchange, { kind: "answered" }>,
  serverName: string,
): string {
  switch (exchange.kind) {
    case "unreachable":
      return exchange.reason;
    case "host-key-changed":
      return `${serverName} answers with another host key than the confirmed one.`;
    case "not-let-in":
      return SETUP_MISSING;
  }
}

/** Why the operation can't run with the setup the Server has; undefined when it can. */
export function setupFailure(
  app: InstalledApp,
  operation: Operation,
  { answer }: SetupCheck,
): string | undefined {
  if (answer.kind === "no-setup") return SETUP_MISSING;
  if (isChange(operation) && answer.version < FIRST_VERSION_WITH_CHANGES) {
    return "The setup on the Server is from an earlier version of The Office. Run the setup again.";
  }
  if (isOnServer(app, operation, answer)) return undefined;
  return answer.fingerprints[operation] === undefined
    ? "The Server doesn't have this command yet. Run the setup again."
    : "The Server still has the earlier command. Run the setup again.";
}

/** What the exchange that ran the command came to. */
export function lookResultOf(
  exchange: GuardExchange,
  command: OperationCommand,
  serverName: string,
): RunResult {
  if (exchange.kind !== "answered") return didNotStart(exchangeFailure(exchange, serverName));
  const { cutBytes } = exchange;
  const answer = runAnswerIn(exchange);
  switch (answer.kind) {
    case "refused":
      return didNotStart("The Server refused it. Run the setup again.");
    case "ended":
      return endedWith(answer, cutBytes);
    case "timed-out":
      return cutOff(
        `It ran past its time limit of ${timeLimitWords(command.timeLimitSeconds)}.`,
        answer.output,
        cutBytes,
      );
    case "gone":
    case "lost":
      return cutOff("The connection was lost before it ended.", answer.output, cutBytes);
  }
}

function cutOff(reason: string, output: string, cutBytes: number): RunResult {
  return { ending: "did-not-finish", reason, exitCode: null, output, cutBytes };
}

/**
 * Keeps a Status or Logs in the app and its record, its output masked whole before it is cut. A
 * status that never ran leaves the version and health as last read (spec §2.18, "Version and
 * health"), and so does one of a command changed since.
 */
export function keepLook(
  app: InstalledApp,
  look: Look,
  hideProjectSecrets: (output: string) => string,
): KeptLook {
  const { result, operation, command, endedAt } = look;
  const kept = keptOutput(app, result, hideProjectSecrets);
  const entry: OperationEntry = {
    kind: "operation",
    id: look.id,
    installedAppId: app.id,
    at: look.startedAt,
    by: look.by,
    operation,
    why: null,
    commandLine: command.line,
    runAs: command.runAs,
    endedAt,
    ending: result.ending,
    reason: result.reason,
    exitCode: result.exitCode,
    approvedBy: look.approvedBy,
    backupSkippedBy: null,
    versionBefore: null,
    versionAfter: null,
    backupRunId: null,
    updateRunId: null,
    ...kept,
  };
  const isOfCommandNow = operation === "status" && sameCommand(app.commands.status, command);
  return {
    app: isOfCommandNow ? withStatus(app, entry, endedAt) : app,
    entries: [entry],
    entry,
  };
}

function withStatus(
  app: InstalledApp,
  { output, exitCode, reason }: OperationEntry,
  readAt: Date,
): InstalledApp {
  if (output === null || exitCode === null) {
    return { ...app, statusFailure: { at: readAt, reason: reason ?? DID_NOT_FINISH } };
  }
  // Read from the part kept, so the lines it names are lines of the output the page shows.
  const reading = readStatus(output, exitCode, app.statusFields);
  return { ...app, status: { ...reading, readAt }, statusFailure: null };
}
