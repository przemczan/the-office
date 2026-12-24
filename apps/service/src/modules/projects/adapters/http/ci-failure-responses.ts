import type { CiRunFailure, TaskCiFailure } from "@the-office/contracts";
import type { CiFailuresOfTask } from "../../application/ci-failures.js";
import type { CiFailure } from "../../domain/ci-failure-record.js";

export function toCiRunFailureResponse({ outcome, taskId, notTheCodes }: CiFailure): CiRunFailure {
  return { outcome, taskId, notTheCodes };
}

export function toTaskCiFailureResponse({ runs, passedSince }: CiFailuresOfTask): TaskCiFailure {
  const [first] = runs;
  return {
    projectId: first.projectId,
    workflow: first.workflow,
    runs: runs.map((run) => ({
      runId: run.runId,
      number: run.runNumber,
      attempt: run.attempt,
      branch: run.branch,
      commit: run.commit,
      url: run.url,
      jobs:
        run.jobs?.map(({ name, failedSteps }) => ({ name, failedSteps: [...failedSteps] })) ?? null,
      recordedAt: run.recordedAt.toISOString(),
    })),
    passedSince: passedSince && {
      number: passedSince.number,
      at: passedSince.at.toISOString(),
    },
    notTheCodes: first.notTheCodes,
  };
}
