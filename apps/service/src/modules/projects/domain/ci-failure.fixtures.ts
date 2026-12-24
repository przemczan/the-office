import { randomUUID } from "node:crypto";
import type { CiFailure } from "./ci-failure-record.js";

/** CI run `runNumber` of the Workflow "Verify" on `main`, failed and claimed for a Task. */
export function aCiFailure(runNumber: number, fields: Partial<CiFailure> = {}): CiFailure {
  return {
    id: randomUUID(),
    projectId: "tools",
    workflowId: "workflow-verify",
    branchGroup: "base-branch",
    runId: 1000 + runNumber,
    attempt: 1,
    runNumber,
    workflow: "Verify",
    branch: "main",
    commit: String(runNumber).padStart(40, "0"),
    url: `https://github.com/office/tools/actions/runs/${1000 + runNumber}`,
    jobs: null,
    outcome: "claimed",
    taskId: randomUUID(),
    notTheCodes: null,
    recordedAt: new Date(Date.parse("2026-12-01T10:00:00Z") + runNumber * 60_000),
    ...fields,
  };
}
