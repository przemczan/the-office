import type { RunAsked } from "./agent-calls.js";
import { fullAccessStateOf } from "./full-access.js";
import { runAnswerIn, type GuardExchange } from "./guard-answers.js";
import { InstalledAppRefused } from "./installed-app-refused.js";
import type { InstalledApp, SetupCheck } from "./installed-app.js";
import { exchangeFailure } from "./look.js";
import { timeLimitWords } from "./operations.js";
import { permissionFor } from "./permissions.js";
import type { OperationEntry } from "./record.js";
import { didNotStart, endedWith, keptOutput, type RunResult } from "./run-result.js";

/** Any command as an Agent asks for it, with why, in its own words (spec §2.18, "Full access"). */
export interface CommandAsked {
  readonly command: string;
  readonly why: string;
  readonly timeLimitSeconds: number;
}

/** Said of every command cut off: it ran inside the connection, which is all The Office can end. */
export const MAY_STILL_RUN = "It may still be running on the Server.";

export const FULL_ACCESS_NOT_ON_SERVER =
  "Full access isn't on on the Server. The user turns it on there with the command the app's page shows.";

/** What a command's line can't hold: another line, or what the user who approves it can't see. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** Whether the line reads on the approval card exactly as it runs. */
export function isOneVisibleLine(command: string): boolean {
  return command.trim() !== "" && !UNSEEN.test(command);
}

/** Everything a call of any command is ruled on: once any of it changes, the ruling counts no more. */
export function commandRuledOn(app: InstalledApp, asked: CommandAsked): string {
  return JSON.stringify([
    "any-command",
    asked.command,
    asked.timeLimitSeconds,
    permissionFor(app.permissions, "any-command"),
    app.mark,
    // Turned off and on again, it is another Full access, with another key.
    app.fullAccess?.key.publicKey.key ?? null,
  ]);
}

/** The command's entry as it starts; refused unless Full access is on and the ruling still holds. */
export function startCommand(
  app: InstalledApp,
  { command, why, timeLimitSeconds }: CommandAsked,
  { by, approvedBy, ruledOn }: RunAsked,
  { id, at }: { readonly id: string; readonly at: Date },
): OperationEntry {
  if (fullAccessStateOf(app) !== "on") throw new InstalledAppRefused([FULL_ACCESS_NOT_ON_SERVER]);
  if (ruledOn !== commandRuledOn(app, { command, why, timeLimitSeconds })) {
    throw new InstalledAppRefused([
      "Full access, its permission, or Production or Test changed since the call was ruled. Call again.",
    ]);
  }
  return {
    kind: "operation",
    id,
    installedAppId: app.id,
    at,
    by,
    operation: "any-command",
    why,
    commandLine: command,
    runAs: "root",
    endedAt: null,
    ending: null,
    reason: null,
    exitCode: null,
    approvedBy,
    backupSkippedBy: null,
    versionBefore: null,
    versionAfter: null,
    backupRunId: null,
    updateRunId: null,
    output: null,
    cutBytes: 0,
  };
}

/** Why the Server's second account lets nothing run now; undefined when it does. */
export function commandCheckFailure({ answer }: SetupCheck): string | undefined {
  return answer.kind === "checked" ? undefined : FULL_ACCESS_NOT_ON_SERVER;
}

/** What the exchange that ran it came to; `stoppedBy` says why The Office ended the connection. */
export function commandResultOf(
  exchange: GuardExchange,
  timeLimitSeconds: number,
  serverName: string,
  stoppedBy: string | undefined,
): RunResult {
  if (exchange.kind !== "answered") {
    return stoppedBy === undefined
      ? didNotStart(exchangeFailure(exchange, serverName))
      : cutOff(stoppedBy, null, 0);
  }
  const { cutBytes } = exchange;
  const answer = runAnswerIn(exchange);
  switch (answer.kind) {
    case "refused":
      return didNotStart("The Server refused it. Turn on Full access there again.");
    case "ended":
      return endedWith(answer, cutBytes);
    case "timed-out":
      return cutOff(
        `It ran past its time limit of ${timeLimitWords(timeLimitSeconds)}.`,
        answer.output,
        cutBytes,
      );
    case "gone":
    case "lost":
      return cutOff(
        stoppedBy ?? "The connection was lost before it ended.",
        answer.output,
        cutBytes,
      );
  }
}

/** The entry once it is over, its output masked whole before it is cut. */
export function endCommand(
  app: InstalledApp,
  entry: OperationEntry,
  result: RunResult,
  endedAt: Date,
  hideProjectSecrets: (output: string) => string,
): OperationEntry {
  const { ending, reason, exitCode } = result;
  const kept = keptOutput(app, result, hideProjectSecrets);
  return { ...entry, ...kept, endedAt, ending, reason, exitCode };
}

function cutOff(why: string, output: string | null, cutBytes: number): RunResult {
  const reason = `${why} ${MAY_STILL_RUN}`;
  return { ending: "not-known", reason, exitCode: null, output, cutBytes };
}
