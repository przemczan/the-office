import {
  COMMAND_TIME_LIMIT_SECONDS,
  DEFAULT_TIME_LIMIT_SECONDS,
  operationCommandSchema,
  statusFieldsSchema,
  type InstalledApp,
  type InstalledAppCommandChange,
  type InstalledAppOperation,
  type RunAs,
  type StatusFields,
} from "@the-office/contracts";

export const TIME_UNITS = [
  { value: "seconds", label: "seconds", seconds: 1 },
  { value: "minutes", label: "minutes", seconds: 60 },
] as const;
export type TimeUnit = (typeof TIME_UNITS)[number]["value"];

/** A list of texts being edited, with the one still being typed, which counts as listed. */
export interface TextsDraft {
  readonly texts: readonly string[];
  readonly typed: string;
}

/** An operation's command as its editor holds it. */
export interface CommandDraft {
  readonly line: string;
  readonly runAs: RunAs;
  readonly timeAmount: string;
  readonly timeUnit: TimeUnit;
  /** Status alone uses them. */
  readonly versionFollows: string;
  readonly healthy: TextsDraft;
  readonly unhealthy: TextsDraft;
}

export function commandDraftOf(app: InstalledApp, operation: InstalledAppOperation): CommandDraft {
  const command = app.commands[operation];
  const seconds = command?.timeLimitSeconds ?? DEFAULT_TIME_LIMIT_SECONDS[operation];
  const inMinutes = seconds % 60 === 0;
  return {
    line: command?.line ?? "",
    runAs: command?.runAs ?? "account",
    timeAmount: String(inMinutes ? seconds / 60 : seconds),
    timeUnit: inMinutes ? "minutes" : "seconds",
    versionFollows: app.statusFields.versionFollows,
    healthy: { texts: app.statusFields.healthyTexts, typed: "" },
    unhealthy: { texts: app.statusFields.unhealthyTexts, typed: "" },
  };
}

/** What an operation's editor saves over, to tell when someone else changed it meanwhile. */
export function savedCommandOf(app: InstalledApp, operation: InstalledAppOperation): string {
  return JSON.stringify([
    app.commands[operation],
    operation === "status" ? app.statusFields : null,
  ]);
}

/** The texts listed and the one typed, each once. */
export function textsOf({ texts, typed }: TextsDraft): string[] {
  const text = typed.trim();
  return text === "" || texts.includes(text) ? [...texts] : [...texts, text];
}

/** The Status fields as they stand; undefined while one can't be saved, such as too long. */
export function statusFieldsOf(draft: CommandDraft): StatusFields | undefined {
  return statusFieldsSchema.safeParse({
    versionFollows: draft.versionFollows,
    healthyTexts: textsOf(draft.healthy),
    unhealthyTexts: textsOf(draft.unhealthy),
  }).data;
}

/** What the draft saves, or the first thing to put right. */
export function commandChangeOf(
  draft: CommandDraft,
  operation: InstalledAppOperation,
): { readonly change: InstalledAppCommandChange } | { readonly problem: string } {
  if (draft.line.trim() === "") return { problem: "Type a command first." };
  const unit = TIME_UNITS.find(({ value }) => value === draft.timeUnit)?.seconds ?? 1;
  const timeLimitSeconds = Number(draft.timeAmount) * unit;
  const { min, max } = COMMAND_TIME_LIMIT_SECONDS;
  if (!Number.isInteger(timeLimitSeconds) || timeLimitSeconds < min || timeLimitSeconds > max) {
    return { problem: "A time limit is from 10 seconds to 4 hours." };
  }
  const command = operationCommandSchema.safeParse({
    line: draft.line,
    runAs: draft.runAs,
    timeLimitSeconds,
  });
  if (!command.success) {
    return { problem: command.error.issues[0]?.message ?? "The command can't be saved." };
  }
  if (operation !== "status") return { change: { command: command.data } };
  const statusFields = statusFieldsOf(draft);
  return statusFields === undefined
    ? { problem: "Each text is at most 200 characters, 20 in a list." }
    : { change: { command: command.data, statusFields } };
}
