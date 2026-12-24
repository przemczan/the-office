import { InstalledAppRefused } from "./installed-app-refused.js";
import type { InstalledApp } from "./installed-app.js";
import { fingerprintOf, OPERATION_LABELS, type Operation } from "./operations.js";
import { permissionFor } from "./permissions.js";
import type { Approver, OperationEntry, RecordAuthor } from "./record.js";
import type { UserMention } from "./server.js";

/** One operation as an Agent calls it; `skipBackup` is for Update alone. */
export interface AgentCall {
  readonly operation: Operation;
  readonly skipBackup: boolean;
}

/** Who asks for a run, and for an Agent's call who approved it and what it was ruled on. */
export interface RunAsked {
  readonly by: RecordAuthor;
  readonly approvedBy: Approver | null;
  /** `ruledOn` as it was when the call was ruled; undefined for the user, whom no permission rules. */
  readonly ruledOn?: string | undefined;
}

export function askedByUser(user: UserMention): RunAsked {
  return { by: { kind: "user", ...user }, approvedBy: null };
}

/** Whether the call updates Production without the backup before it. */
export function skipsProductionBackup(
  { mark }: InstalledApp,
  { operation, skipBackup }: AgentCall,
): boolean {
  return operation === "update" && mark === "production" && skipBackup;
}

/** Whether the app itself has the call wait on the user (spec §2.18, "Approvals"). */
export function needsTheUser(app: InstalledApp, call: AgentCall): boolean {
  return (
    permissionFor(app.permissions, call.operation) !== "allowed" || skipsProductionBackup(app, call)
  );
}

/** Everything of the app a call is ruled on: once any of it changes, the ruling counts no more. */
export function ruledOn(app: InstalledApp, call: AgentCall): string {
  const { operation } = call;
  const backsUpFirst = backsUpFirstForAgents(app, call);
  const commands = backsUpFirst ? (["back-up", operation] as const) : [operation];
  return JSON.stringify([
    operation,
    permissionFor(app.permissions, operation),
    app.mark,
    backsUpFirst,
    ...commands.map((each) => {
      const command = app.commands[each];
      return command === undefined ? null : [fingerprintOf(command), command.timeLimitSeconds];
    }),
  ]);
}

export function backsUpFirstForAgents(app: InstalledApp, call: AgentCall): boolean {
  return (
    call.operation === "update" && app.mark === "production" && !skipsProductionBackup(app, call)
  );
}

/** Refuses an Agent's call ruled on something that changed since, or not ruled at all. */
export function refuseIfRuledOtherwise(app: InstalledApp, call: AgentCall, asked: RunAsked): void {
  if (asked.by.kind !== "person" || asked.ruledOn === ruledOn(app, call)) return;
  throw new InstalledAppRefused([
    `${OPERATION_LABELS[call.operation]}'s command, its permission, or Production or Test changed since the call was ruled. Call again.`,
  ]);
}

/** What a refused call asked for: an operation, or any command. */
export type RefusedCall = Operation | { readonly command: string; readonly why: string };

/** The entry of an Agent's call that was refused before anything ran. */
export function refusedCall(
  app: InstalledApp,
  call: RefusedCall,
  refused: {
    readonly id: string;
    readonly by: RecordAuthor;
    readonly at: Date;
    readonly reason: string;
  },
): OperationEntry {
  return {
    ...askedFor(app, call),
    kind: "operation",
    id: refused.id,
    installedAppId: app.id,
    at: refused.at,
    by: refused.by,
    endedAt: refused.at,
    ending: "refused",
    reason: refused.reason,
    exitCode: null,
    approvedBy: null,
    backupSkippedBy: null,
    versionBefore: null,
    versionAfter: null,
    backupRunId: null,
    updateRunId: null,
    output: null,
    cutBytes: 0,
  };
}

function askedFor(
  app: InstalledApp,
  call: RefusedCall,
): Pick<OperationEntry, "operation" | "why" | "commandLine" | "runAs"> {
  if (typeof call !== "string") {
    const { command, why } = call;
    return { operation: "any-command", why, commandLine: command, runAs: "root" };
  }
  const command = app.commands[call];
  return {
    operation: call,
    why: null,
    commandLine: command?.line ?? "No command yet",
    runAs: command?.runAs ?? "account",
  };
}
