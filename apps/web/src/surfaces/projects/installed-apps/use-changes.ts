import { useMutation, type UseMutationResult } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { ChangeOperation, ChangeRequest, InstalledApp } from "@the-office/contracts";
import {
  startInstalledAppChange,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { durationWords } from "../../../shell/time.ts";
import { useClock } from "../../../shell/use-clock.ts";
import { useUserName } from "../../../shell/use-user-name.ts";
import { operationLabel } from "./installed-app-words.ts";
import { starterWords } from "./record-words.ts";
import { useHeldConnection } from "./use-readings.ts";

export const NO_COMMAND_YET = "No command yet.";

/** Why an operation can't run until its command is set or put on the Server, whatever else holds it. */
export function heldByItsCommand(
  { commands, setup }: InstalledApp,
  operation: ChangeOperation,
): string | undefined {
  if (commands[operation] === null) return NO_COMMAND_YET;
  if (setup.outOfDate.includes(operation)) {
    return "The Server still has the earlier command. Run the setup again.";
  }
  return undefined;
}

/** Why Restart, Back up or Update can't run now, by operation; undefined for one that can. */
export function useHeldChanges(
  app: InstalledApp,
): (operation: ChangeOperation) => string | undefined {
  const heldConnection = useHeldConnection(app);
  const userName = useUserName();
  const now = useClock();
  const { runningChange, server, setup } = app;
  return (operation) => {
    if (app.commands[operation] === null) return NO_COMMAND_YET;
    if (runningChange !== null) {
      const since = durationWords(now.getTime() - Date.parse(runningChange.startedAt));
      const starter = starterWords(runningChange.by, userName);
      return `${operationLabel(runningChange.operation)} is running, started by ${starter} ${since} ago.`;
    }
    if (heldConnection !== undefined) return heldConnection;
    if (server.state === "unreachable") return `${server.name} can't be reached.`;
    if (setup.state === "not-set-up") return "Run the setup on the Server first.";
    if (setup.earlierVersion) {
      return "The setup on the Server is from an earlier version of The Office. Run the setup again.";
    }
    return heldByItsCommand(app, operation);
  };
}

export interface ChangeToStart {
  readonly operation: ChangeOperation;
  readonly backup?: Partial<ChangeRequest>;
}

/** Starts a change on the Server, then opens its run over the page. */
export function useStartChange(
  app: InstalledApp,
  onStarted: () => void,
): UseMutationResult<InstalledApp, Error, ChangeToStart> {
  const takeAnswered = useTakeAnsweredInstalledApp();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: ({ operation, backup }: ChangeToStart) =>
      startInstalledAppChange(app.id, operation, {
        skipBackup: false,
        backUpFirst: false,
        ...backup,
      }),
    onSuccess: async (answered) => {
      onStarted();
      const run = answered.runningChange?.runId;
      if (run !== undefined) await navigate({ to: ".", search: { run } });
      await takeAnswered(answered);
    },
  });
}
