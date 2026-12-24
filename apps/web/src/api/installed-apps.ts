import { queryOptions, useQueryClient } from "@tanstack/react-query";
import {
  commandsChatSchema,
  installedAppSchema,
  installedAppWebEventSchema,
  newestReadingSchema,
  notesChangeAnswerSchema,
  projectInstalledAppsSchema,
  recordPageSchema,
  runWithOutputSchema,
  serverInstalledAppListSchema,
  statusFieldTrialSchema,
  type ChangeOperation,
  type ChangeRequest,
  type CommandsChat,
  type InstalledApp,
  type InstalledAppChange,
  type InstalledAppCommandChange,
  type InstalledAppOperation,
  type InstalledAppPermissionsChange,
  type InstalledAppWebEvent,
  type LookOperation,
  type NewestReading,
  type NewInstalledApp,
  type NewTextToHide,
  type NotesChangeAnswer,
  type RecordShows,
  type StatusFields,
} from "@the-office/contracts";
import { deleteFromApi, deleteFromApiReturning, getFromApi, sendToApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { pagedQueryOptions } from "./pages.ts";

/** How often a run's output is read while it runs: nothing says when it printed more. */
const RUNNING_OUTPUT_EVERY_MS = 1000;

/** Every Installed app read; a Server's changes make it stale too, as its state shows in them. */
export const INSTALLED_APPS = ["installed-apps"] as const;

const everywhereKey = [...INSTALLED_APPS, "everywhere"] as const;
const projectKey = (projectId: string) => [...INSTALLED_APPS, "project", projectId] as const;
const appKey = (id: string) => [...INSTALLED_APPS, "app", id] as const;

export const installedAppQueries = {
  /** Every Project's apps, for the Servers they are on. */
  everywhere: () =>
    queryOptions({
      queryKey: everywhereKey,
      queryFn: ({ signal }) => getFromApi("/installed-apps", serverInstalledAppListSchema, signal),
    }),
  ofProject: (projectId: string) =>
    queryOptions({
      queryKey: projectKey(projectId),
      queryFn: ({ signal }) =>
        getFromApi(projectAppsPath(projectId), projectInstalledAppsSchema, signal),
    }),
  one: (id: string) =>
    queryOptions({
      queryKey: [...appKey(id), "itself"],
      queryFn: ({ signal }) => getFromApi(appPath(id), installedAppSchema, signal),
    }),
  /** The newest Status or Logs that ended, with its masked output. */
  newestReading: (id: string, operation: LookOperation) =>
    queryOptions({
      queryKey: [...appKey(id), "reading", operation],
      queryFn: ({ signal }) =>
        getFromApi(`${appPath(id)}/readings/${operation}`, newestReadingSchema, signal),
    }),
  record: (id: string, show: RecordShows) =>
    pagedQueryOptions(
      [...appKey(id), "record", show],
      `${appPath(id)}/record?show=${show}`,
      recordPageSchema,
    ),
  run: (id: string, entryId: string) =>
    queryOptions({
      queryKey: [...appKey(id), "run", entryId],
      queryFn: ({ signal }) =>
        getFromApi(
          `${appPath(id)}/record/${encodeURIComponent(entryId)}`,
          runWithOutputSchema,
          signal,
        ),
      refetchInterval: ({ state }) =>
        state.data?.ending === null ? RUNNING_OUTPUT_EVERY_MS : false,
    }),
  /** What these Status fields read from the last status, before they are saved. */
  statusFieldTrial: (id: string, fields: StatusFields) =>
    queryOptions({
      queryKey: [...appKey(id), "status-field-trial", fields],
      queryFn: () =>
        sendToApi("POST", `${appPath(id)}/status-field-trials`, fields, statusFieldTrialSchema),
    }),
};

export function addInstalledApp(projectId: string, given: NewInstalledApp): Promise<InstalledApp> {
  return sendToApi("POST", projectAppsPath(projectId), given, installedAppSchema);
}

export function changeInstalledApp(id: string, given: InstalledAppChange): Promise<InstalledApp> {
  return sendToApi("PUT", appPath(id), given, installedAppSchema);
}

export function removeInstalledApp(id: string): Promise<void> {
  return deleteFromApi(appPath(id));
}

export function changeInstalledAppCommand(
  id: string,
  operation: InstalledAppOperation,
  given: InstalledAppCommandChange,
): Promise<InstalledApp> {
  return sendToApi("PUT", `${appPath(id)}/commands/${operation}`, given, installedAppSchema);
}

/** What Agents may do on the app, every operation's setting at once. */
export function changeInstalledAppPermissions(
  id: string,
  change: InstalledAppPermissionsChange,
): Promise<InstalledApp> {
  return sendToApi("PUT", `${appPath(id)}/permissions`, change, installedAppSchema);
}

/** Check it: asks the Server whether Full access is on there too. */
export function checkFullAccess(id: string): Promise<InstalledApp> {
  return sendToApi("POST", `${appPath(id)}/full-access/check`, {}, installedAppSchema);
}

/** Turn it off: at once in The Office; its account stays on the Server until its command runs. */
export function turnOffFullAccess(id: string): Promise<InstalledApp> {
  return deleteFromApiReturning(`${appPath(id)}/full-access`, installedAppSchema);
}

/** Saves the Notes, or holds them once, naming the line that looks like a secret. */
export function changeInstalledAppNotes(
  id: string,
  text: string,
  evenWithSecret: boolean,
): Promise<NotesChangeAnswer> {
  return sendToApi(
    "PUT",
    `${appPath(id)}/notes`,
    { text, evenWithSecret },
    notesChangeAnswerSchema,
  );
}

export function addTextToHide(id: string, given: NewTextToHide): Promise<InstalledApp> {
  return sendToApi("POST", `${appPath(id)}/texts-to-hide`, given, installedAppSchema);
}

export function removeTextToHide(id: string, textId: string): Promise<InstalledApp> {
  return deleteFromApiReturning(
    `${appPath(id)}/texts-to-hide/${encodeURIComponent(textId)}`,
    installedAppSchema,
  );
}

/** Make a new key: the old one is deleted at once. */
export function replaceInstalledAppKey(id: string): Promise<InstalledApp> {
  return sendToApi("POST", `${appPath(id)}/key`, {}, installedAppSchema);
}

/** Asks the Server which setup it has; answers once it did, which can take 10 seconds or more. */
export function checkInstalledAppSetup(id: string): Promise<InstalledApp> {
  return sendToApi("POST", `${appPath(id)}/setup-check`, {}, installedAppSchema);
}

/** Runs Status or Logs on the Server; `onlyIfOld` only when the last one is too old. */
export function readInstalledApp(
  id: string,
  operation: LookOperation,
  onlyIfOld: boolean,
): Promise<NewestReading> {
  return sendToApi(
    "POST",
    `${appPath(id)}/readings/${operation}`,
    { onlyIfOld },
    newestReadingSchema,
  );
}

/** Starts Restart, Back up or Update on the Server; the app answered names the run. */
export function startInstalledAppChange(
  id: string,
  operation: ChangeOperation,
  given: ChangeRequest,
): Promise<InstalledApp> {
  return sendToApi("POST", `${appPath(id)}/changes/${operation}`, given, installedAppSchema);
}

/** Opens a chat with whoever onboards Projects, for them to propose the app's commands. */
export function askForInstalledAppCommands(id: string): Promise<CommandsChat> {
  return sendToApi("POST", `${appPath(id)}/commands-chat`, {}, commandsChatSchema);
}

/** Shows an app as the service just answered it, then reads everything of the apps again. */
export function useTakeAnsweredInstalledApp(): (answered: InstalledApp) => Promise<void> {
  const queryClient = useQueryClient();
  return async (answered) => {
    queryClient.setQueryData(installedAppQueries.one(answered.id).queryKey, answered);
    await queryClient.invalidateQueries({ queryKey: INSTALLED_APPS });
  };
}

export const installedAppEventInvalidations: Readonly<
  Record<InstalledAppWebEvent["type"], EventInvalidations[string]>
> = {
  "installed-app.changed": (event) => {
    const changed = installedAppWebEventSchema.safeParse(event);
    if (!changed.success) return [INSTALLED_APPS];
    const { installedAppId, projectId } = changed.data;
    return [everywhereKey, projectKey(projectId), appKey(installedAppId)];
  },
};

function projectAppsPath(projectId: string): `/${string}` {
  return `/projects/${encodeURIComponent(projectId)}/installed-apps`;
}

function appPath(id: string): `/${string}` {
  return `/installed-apps/${encodeURIComponent(id)}`;
}
