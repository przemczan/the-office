import type {
  ShelfToolRecordAccess,
  ShelfToolRecordEntry,
  ShelfToolRecordFiles,
  ShelfToolRecordNotification,
  ShelfToolRecordRefusedSite,
  ShelfToolRecordRun,
  ShelfToolRecordSecret,
  ShelfToolRun,
} from "@the-office/contracts";
import type { RecordEntry } from "../../application/tool-record.js";
import type { RefusedSiteEntry } from "../../domain/refused-site.js";
import type { ToolRun, WholeToolRun } from "../../domain/background-run.js";
import type { ToolFilesEntry } from "../../domain/tool-folder.js";
import type { ToolNotificationEntry } from "../../domain/tool-notification.js";
import type { SecretUseEntry } from "../../domain/tool-secret.js";
import type { AccessGivenEntry } from "../../ports/access-given-repository.js";
import { toGiver, toRowProjects } from "./shelf-tool-responses.js";
import { toRecordCreate } from "./shelf-tool-create-responses.js";
import { toRecordQuestion } from "./shelf-tool-question-responses.js";
import { toRecordWorkChange } from "./shelf-tool-work-change-responses.js";

/** The record's entries as the web and the Agents both read them. */
export function toRecordEntry(entry: RecordEntry): ShelfToolRecordEntry {
  switch (entry.kind) {
    case "access":
      return toRecordAccess(entry.given);
    case "create":
      return toRecordCreate(entry.create);
    case "refused-site":
      return toRecordRefusedSite(entry.refusedSite);
    case "files":
      return toRecordFiles(entry.changes);
    case "notification":
      return toRecordNotification(entry.notification);
    case "question":
      return toRecordQuestion(entry.question);
    case "run":
      return toRecordRun(entry.run);
    case "secret":
      return toRecordSecret(entry.use);
    case "work-change":
      return toRecordWorkChange(entry.workChange);
  }
}

function toRecordAccess(given: AccessGivenEntry): ShelfToolRecordAccess {
  const { id, at, by, version, allowedVersion, rows, sites } = given;
  return {
    kind: "access",
    id,
    at: at.toISOString(),
    givenBy: toGiver(by),
    version,
    allowedVersion,
    rows: rows.map(({ projects, installedApps, people, ...row }) => ({
      ...row,
      projects: projects && toRowProjects(projects),
      installedApps: installedApps && [...installedApps],
      people: people && [...people],
    })),
    sites: sites === "whole-internet" ? sites : [...sites],
  };
}

function toRecordSecret(use: SecretUseEntry): ShelfToolRecordSecret {
  return {
    ...use,
    kind: "secret",
    openedBy: use.openedBy.name,
    at: use.at.toISOString(),
    firstAt: use.firstAt.toISOString(),
  };
}

function toRecordRefusedSite(refused: RefusedSiteEntry): ShelfToolRecordRefusedSite {
  return {
    ...refused,
    kind: "refused-site",
    openedBy: refused.openedBy.name,
    at: refused.at.toISOString(),
    firstAt: refused.firstAt.toISOString(),
  };
}

function toRecordFiles(changes: ToolFilesEntry): ShelfToolRecordFiles {
  const { id, version, openedBy, at, firstAt, files } = changes;
  return {
    kind: "files",
    id,
    version,
    openedBy: openedBy.name,
    at: at.toISOString(),
    firstAt: firstAt.toISOString(),
    files,
  };
}

function toRecordNotification(sent: ToolNotificationEntry): ShelfToolRecordNotification {
  const { id, text, opens, version, openedBy, at } = sent;
  return {
    kind: "notification",
    id,
    text,
    opens,
    version,
    openedBy: openedBy?.name ?? null,
    at: at.toISOString(),
  };
}

export function toWholeRun(run: WholeToolRun): ShelfToolRun {
  return { ...toRecordRun(run), log: [...run.log] };
}

function toRecordRun(run: ToolRun): ShelfToolRecordRun {
  return {
    kind: "run",
    id: run.id,
    version: run.version,
    state: run.state,
    at: run.startedAt.toISOString(),
    endedAt: run.endedAt?.toISOString() ?? null,
    events: [...run.events],
    eventCount: run.eventCount,
    error: run.error,
    read: run.reads,
    repositories: [...run.repositories],
    installedApps: [...run.installedApps],
    requests: run.requests.map((request) => ({ ...request, refused: request.refused ?? 0 })),
    secrets: [...run.secrets],
    files: run.files,
    logLines: run.logLines,
    logLinesLeftOut: run.logLinesLeftOut,
    eventsSkipped: run.eventsSkipped,
    eventsDropped: run.eventsDropped,
    eventsLeftOut: run.eventsLeftOut,
  };
}
