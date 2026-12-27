import type { UserMention } from "../domain/shelf-tool.js";
import { ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import type { AppReading } from "../domain/installed-app-read.js";
import type { OfficeInstalledApps } from "../ports/office-installed-apps.js";
import type { SessionMakers } from "../ports/session-makers.js";
import type { MadeIn } from "./shelf-tools.js";

/**
 * Who an Agent's change is by: the session's person, with the user who asked them and the user who
 * allowed a held call; refused when nobody keeps the session.
 */
export async function madeInSession(
  makers: SessionMakers,
  installedApps: OfficeInstalledApps,
  sessionId: string,
  allowedBy: UserMention | undefined,
): Promise<MadeIn> {
  const maker = await makers.makerIn(sessionId);
  if (maker === undefined) {
    throw new ShelfToolRefused(["The Office doesn't know whose session this is."]);
  }
  const { roleKey, askedBy, threadId } = maker;
  const apps = await installedApps.list();
  const closedTo = (reading: AppReading): string[] =>
    apps.filter(({ openToAgents }) => !openToAgents[reading]).map(({ id }) => id);
  return {
    author: {
      kind: "person",
      roleKey,
      ...(askedBy && { askedBy }),
      ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
    },
    threadId: threadId ?? null,
    rights: {
      web: maker.mayUseWeb,
      anyCommand: maker.mayRunAnything,
      captureIdeas: maker.mayCaptureIdeas,
      createTasks: maker.mayCreateTasks,
      changeWork: maker.mayChangeWork,
      moveWork: maker.mayMoveWork,
      readFiles: maker.mayReadFiles,
      writeFiles: maker.mayWriteFiles,
      lookAtApps: maker.mayLookAtApps,
      closedApps: { status: closedTo("status"), logs: closedTo("logs") },
    },
  };
}

/** Refuses a session whose person's permission profile lacks Web. */
export async function refuseWithoutWeb(makers: SessionMakers, sessionId: string): Promise<void> {
  if ((await makers.makerIn(sessionId))?.mayUseWeb) return;
  throw new ShelfToolRefused(["Your Role card doesn't give you Web, which fetching a file needs."]);
}
