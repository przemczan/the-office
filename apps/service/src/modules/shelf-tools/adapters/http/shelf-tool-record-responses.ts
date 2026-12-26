import type {
  ShelfToolRecordEntry,
  ShelfToolRecordRefusedSite,
  ShelfToolRecordRun,
  ShelfToolRun,
} from "@the-office/contracts";
import type { RecordEntry } from "../../application/tool-record.js";
import type { RefusedSiteEntry } from "../../domain/refused-site.js";
import type { ToolRun, WholeToolRun } from "../../domain/background-run.js";
import { toRecordCreate } from "./shelf-tool-create-responses.js";

/** The record's entries as the web and the Agents both read them. */
export function toRecordEntry(entry: RecordEntry): ShelfToolRecordEntry {
  switch (entry.kind) {
    case "create":
      return toRecordCreate(entry.create);
    case "refused-site":
      return toRecordRefusedSite(entry.refusedSite);
    case "run":
      return toRecordRun(entry.run);
  }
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
    requests: run.requests.map((request) => ({ ...request, refused: request.refused ?? 0 })),
    logLines: run.logLines,
    logLinesLeftOut: run.logLinesLeftOut,
    eventsSkipped: run.eventsSkipped,
    eventsDropped: run.eventsDropped,
    eventsLeftOut: run.eventsLeftOut,
  };
}
