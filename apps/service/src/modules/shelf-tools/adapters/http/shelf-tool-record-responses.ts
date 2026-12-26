import type { ShelfToolRecordEntry, ShelfToolRecordRun, ShelfToolRun } from "@the-office/contracts";
import type { RecordEntry } from "../../application/tool-record.js";
import type { ToolRun, WholeToolRun } from "../../domain/background-run.js";
import { toRecordCreate } from "./shelf-tool-create-responses.js";

/** The record's entries as the web and the Agents both read them. */
export function toRecordEntry(entry: RecordEntry): ShelfToolRecordEntry {
  return entry.kind === "create" ? toRecordCreate(entry.create) : toRecordRun(entry.run);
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
    requests: [...run.requests],
    logLines: run.logLines,
    logLinesLeftOut: run.logLinesLeftOut,
    eventsSkipped: run.eventsSkipped,
    eventsDropped: run.eventsDropped,
    eventsLeftOut: run.eventsLeftOut,
  };
}
