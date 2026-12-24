import { createHash } from "node:crypto";

/** The five operations of an Installed app (spec §2.18), in the page's order. */
export const OPERATIONS = ["status", "logs", "restart", "back-up", "update"] as const;
export type Operation = (typeof OPERATIONS)[number];

/** The operations that look and change nothing. */
export type LookOperation = Extract<Operation, "status" | "logs">;

/** The operations that change the app, one at a time. */
export const CHANGE_OPERATIONS = ["restart", "back-up", "update"] as const satisfies Operation[];
export type ChangeOperation = (typeof CHANGE_OPERATIONS)[number];

export function isChange(operation: Operation): operation is ChangeOperation {
  return CHANGE_OPERATIONS.some((change) => change === operation);
}

export const OPERATION_LABELS: Readonly<Record<Operation, string>> = {
  status: "Status",
  logs: "Logs",
  restart: "Restart",
  "back-up": "Back up",
  update: "Update",
};

/** What runs on the Server: an operation, or any command with Full access. */
export const RUN_KINDS = [...OPERATIONS, "any-command"] as const;
export type RunKind = (typeof RUN_KINDS)[number];

export const RUN_LABELS: Readonly<Record<RunKind, string>> = {
  ...OPERATION_LABELS,
  "any-command": "Any command",
};

export type RunAs = "account" | "root";

/** What an operation runs: one line of bash, exactly as set. */
export interface OperationCommand {
  readonly line: string;
  readonly runAs: RunAs;
  readonly timeLimitSeconds: number;
}

/** Each operation's command; one with none is off. */
export type Commands = Readonly<Partial<Record<Operation, OperationCommand>>>;

/**
 * What the Server and The Office compare a command by: its line and whom it runs as. The guard
 * works out the same from the files the setup wrote (`server-setup.ts`).
 */
export function fingerprintOf({ line, runAs }: OperationCommand): string {
  return createHash("sha256").update(`${runAs}\n${line}`).digest("hex");
}

export function sameCommand(
  one: OperationCommand | undefined,
  other: OperationCommand | undefined,
): boolean {
  return (
    one?.line === other?.line &&
    one?.runAs === other?.runAs &&
    one?.timeLimitSeconds === other?.timeLimitSeconds
  );
}

/** A command as the record keeps it. */
export function commandWords({ line, runAs, timeLimitSeconds }: OperationCommand): string {
  const as = runAs === "root" ? "as root" : "as the app's account";
  return `${line} (${as}, at most ${timeLimitWords(timeLimitSeconds)})`;
}

export function timeLimitWords(seconds: number): string {
  if (seconds % 60 !== 0) return `${seconds} seconds`;
  const minutes = seconds / 60;
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}
