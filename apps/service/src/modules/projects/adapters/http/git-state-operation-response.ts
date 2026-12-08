import type { GitStateOperation, NamedGitStateOperation } from "@the-office/contracts";
import type {
  GitStateOperationRecord,
  NamedGitStateOperationRecord,
} from "../../domain/git-state-operation.js";

/** A recorded git-state operation with its users named, as the Project's list answers it. */
export function toNamedGitStateOperationResponse(
  record: NamedGitStateOperationRecord,
): NamedGitStateOperation {
  const { madeByName, askedByName, allowedByName, ...recorded } = record;
  return {
    ...toGitStateOperationResponse(recorded),
    madeByName,
    askedByName,
    allowedByName,
  };
}

/** A recorded git-state operation as its route answers it. */
export function toGitStateOperationResponse(record: GitStateOperationRecord): GitStateOperation {
  return {
    ...record,
    madeBy: { ...record.madeBy },
    before: snapshotResponse(record.before),
    after: record.after === null ? null : snapshotResponse(record.after),
    startedAt: record.startedAt.toISOString(),
    endedAt: record.endedAt?.toISOString() ?? null,
  };
}

function snapshotResponse(
  snapshot: GitStateOperationRecord["before"],
): GitStateOperation["before"] {
  return {
    head: snapshot.head,
    branch: snapshot.branch,
    ...(snapshot.paths !== undefined && { paths: [...snapshot.paths] }),
  };
}
