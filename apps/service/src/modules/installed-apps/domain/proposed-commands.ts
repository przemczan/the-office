import {
  commandSettingLabel,
  commandSettings,
  type CommandChanges,
  type InstalledApp,
} from "./installed-app.js";
import { OPERATIONS, type Operation, type OperationCommand } from "./operations.js";
import type { StatusFields } from "./status-reading.js";

/** A command an Agent proposes, with the file of the Project it was worked out from. */
export interface ProposedCommand {
  readonly command: OperationCommand;
  readonly source: string;
}

/** Commands proposed all at once (spec §2.18, "Setting commands"); null clears one. */
export interface ProposedCommands {
  readonly commands: Readonly<Partial<Record<Operation, ProposedCommand | null>>>;
  readonly statusFields: StatusFields | undefined;
}

/** One thing the Proposal changes, as its card lists it. */
export interface ProposedSetting {
  readonly label: string;
  readonly before: string | null;
  readonly after: string | null;
}

export function changesOf({ commands }: ProposedCommands): CommandChanges {
  const changes: Partial<Record<Operation, OperationCommand | null>> = {};
  for (const operation of OPERATIONS) {
    const proposed = commands[operation];
    if (proposed !== undefined) changes[operation] = proposed?.command ?? null;
  }
  return changes;
}

/** What differs from the app as it is now, in the words its record will keep; empty for nothing. */
export function proposedSettings(
  app: InstalledApp,
  proposed: ProposedCommands,
): readonly ProposedSetting[] {
  const sources = new Map(
    OPERATIONS.map((operation) => [
      commandSettingLabel(operation),
      proposed.commands[operation]?.source,
    ]),
  );
  return commandSettings(app, changesOf(proposed), proposed.statusFields).map(
    ([what, before, after]) => {
      const source = sources.get(what);
      return { label: source === undefined ? what : `${what}, from ${source}`, before, after };
    },
  );
}

/** What the Proposal would replace: another value here later makes it out of date. */
export function replacedBy(app: InstalledApp, { commands, statusFields }: ProposedCommands) {
  return {
    commands: Object.fromEntries(
      OPERATIONS.filter((operation) => commands[operation] !== undefined).map((operation) => [
        operation,
        app.commands[operation] ?? null,
      ]),
    ),
    statusFields: statusFields === undefined ? null : app.statusFields,
  };
}
