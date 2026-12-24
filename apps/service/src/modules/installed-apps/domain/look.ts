import { runAnswerIn, setupAnswerIn, type GuardExchange, type RunAnswer } from "./guard-answers.js";
import {
  isOnServer,
  type InstalledApp,
  type InstalledAppChange,
  type SetupCheck,
} from "./installed-app.js";
import {
  sameCommand,
  timeLimitWords,
  type LookOperation,
  type OperationCommand,
} from "./operations.js";
import { hideSecretLookalikes, hideTexts, newestPart, printable } from "./output-masking.js";
import {
  questionHintFor,
  type OperationEntry,
  type RecordAuthor,
  type RunEnding,
} from "./record.js";
import { readStatus } from "./status-reading.js";

/** How one Status or Logs ended, its output still as the Server printed it. */
export interface LookResult {
  readonly ending: RunEnding;
  readonly reason: string | null;
  readonly exitCode: number | null;
  readonly output: string | null;
  /** What the connection already left out of the output's start. */
  readonly cutBytes: number;
}

/** One Status or Logs, from its asking to its end. */
export interface Look {
  readonly id: string;
  readonly operation: LookOperation;
  readonly command: OperationCommand;
  readonly by: RecordAuthor;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly result: LookResult;
}

/** The app after a Status or Logs, with the entry that records it. */
export interface KeptLook extends InstalledAppChange {
  readonly entry: OperationEntry;
}

/** What a reading that gave nothing says when its entry has no reason of its own. */
export const DID_NOT_FINISH = "It didn't finish.";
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
  operation: LookOperation,
  { answer }: SetupCheck,
): string | undefined {
  if (answer.kind === "no-setup") return SETUP_MISSING;
  if (isOnServer(app, operation, answer)) return undefined;
  return answer.fingerprints[operation] === undefined
    ? "The Server doesn't have this command yet. Run the setup again."
    : "The Server still has the earlier command. Run the setup again.";
}

export function didNotStart(reason: string): LookResult {
  return { ending: "did-not-start", reason, exitCode: null, output: null, cutBytes: 0 };
}

/** What the exchange that ran the command came to. */
export function lookResultOf(
  exchange: GuardExchange,
  command: OperationCommand,
  serverName: string,
): LookResult {
  if (exchange.kind !== "answered") return didNotStart(exchangeFailure(exchange, serverName));
  const { cutBytes } = exchange;
  const answer = runAnswerIn(exchange);
  switch (answer.kind) {
    case "refused":
      return didNotStart("The Server refused it. Run the setup again.");
    case "ended":
      return { ...endedWith(answer), cutBytes };
    case "timed-out":
      return cutOff(
        `It ran past its time limit of ${timeLimitWords(command.timeLimitSeconds)}.`,
        answer.output,
        cutBytes,
      );
    case "lost":
      return cutOff("The connection was lost before it ended.", answer.output, cutBytes);
  }
}

function endedWith({
  exitCode,
  output,
}: Extract<RunAnswer, { kind: "ended" }>): Omit<LookResult, "cutBytes"> {
  if (exitCode === 0) return { ending: "succeeded", reason: null, exitCode, output };
  return { ending: "failed", reason: questionHintFor(output) ?? null, exitCode, output };
}

function cutOff(reason: string, output: string, cutBytes: number): LookResult {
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
  const kept = result.output === null ? null : maskedPart(app, result.output, hideProjectSecrets);
  const entry: OperationEntry = {
    kind: "operation",
    id: look.id,
    installedAppId: app.id,
    at: look.startedAt,
    by: look.by,
    operation,
    commandLine: command.line,
    runAs: command.runAs,
    endedAt,
    ending: result.ending,
    reason: result.reason,
    exitCode: result.exitCode,
    approvedBy: null,
    backupSkippedBy: null,
    versionBefore: null,
    versionAfter: null,
    output: kept && kept.output,
    cutBytes: result.cutBytes + (kept?.cutBytes ?? 0),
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

function maskedPart(
  app: InstalledApp,
  output: string,
  hideProjectSecrets: (output: string) => string,
): { readonly output: string; readonly cutBytes: number } {
  const masked = hideTexts(hideProjectSecrets(printable(output)), app.textsToHide);
  return newestPart(hideSecretLookalikes(masked));
}
