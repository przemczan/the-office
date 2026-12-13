import type {
  Wait as WaitResponse,
  WaitRecord as WaitRecordResponse,
  Waits as WaitsResponse,
} from "@the-office/contracts";
import { stateChangeCauseWords } from "../../domain/state-change.js";
import { holds, type RecordWait, type WaitRecord } from "../../domain/waits-for.js";
import type { EveryWait } from "../../ports/wait-repository.js";

/**
 * A wait as GET /waits and the wait actions answer it: the two records, whether what it waits for
 * still holds it back, and who added it, worded as a record words it after "by".
 */
export function toWaitResponse(
  wait: RecordWait,
  waiting: WaitRecord,
  waitsFor: WaitRecord,
): WaitResponse {
  return {
    waiting: toWaitRecordResponse(waiting),
    waitsFor: toWaitRecordResponse(waitsFor),
    holds: holds(waitsFor),
    addedAt: wait.addedAt.toISOString(),
    addedBy: stateChangeCauseWords(wait.addedBy),
  };
}

/** Every wait whose two records are both there, the oldest added first. */
export function toWaitsResponse({ waits, records }: EveryWait): WaitsResponse {
  return {
    waits: waits.flatMap((wait) => {
      const waiting = records.get(wait.waiting.id);
      const waitsFor = records.get(wait.waitsFor.id);
      return waiting && waitsFor ? [toWaitResponse(wait, waiting, waitsFor)] : [];
    }),
  };
}

function toWaitRecordResponse(record: WaitRecord): WaitRecordResponse {
  return {
    kind: record.kind,
    id: record.id,
    name: record.name,
    state: record.state,
    projectIds: [...record.projectIds],
    archived: record.archived,
  };
}
