import type { Routine, RoutineRun } from "@the-office/contracts";

/** A Routine of the Project "admin-panel", confirmed and On unless `fields` says otherwise. */
export function aRoutine(fields: Partial<Routine> = {}): Routine {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    projectId: "admin-panel",
    title: "Update the dependencies",
    description: "Keep them new.",
    kind: "chore",
    priority: "normal",
    plan: "Run the update.",
    filesToChange: ["package.json"],
    definitionOfDone: ["The tests pass."],
    pipelineId: "chore",
    pipelineName: "Chore",
    schedule: { kind: "days-of-the-week", weekdays: [1], everyWeeks: 1, time: "06:00" },
    usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
    publishing: "waits-for-you",
    autoMode: true,
    on: true,
    confirmed: { by: { userId: "u1", name: "Ann Lee" }, at: "2026-11-03T10:14:00.000Z" },
    confirmablePartsSavedAt: "2026-11-03T10:00:00.000Z",
    nextDue: ["2099-12-14T06:00:00.000Z"],
    switchOnProblems: [],
    cannotRun: [],
    engines: [
      {
        engineId: "claude",
        name: "Claude Code",
        measure: { kind: "usage-windows", fiveHour: 56, sevenDay: 38 },
      },
    ],
    lastRun: null,
    openRun: null,
    ...fields,
  };
}

/** A run that came due and published by merge, unless `fields` says otherwise. */
export function aRoutineRun(fields: Partial<RoutineRun> = {}): RoutineRun {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    number: 12,
    dueAt: "2026-12-14T06:00:00.000Z",
    dueTimes: 1,
    ranBy: null,
    task: { id: "00000000-0000-4000-8000-000000000201", title: "Update the dependencies" },
    result: {
      kind: "published",
      published: { kind: "merged", commit: "4f1c2ab9d0", pullRequestUrl: null },
    },
    findings: [],
    startedAt: "2026-12-14T06:00:05.000Z",
    endedAt: "2026-12-14T06:24:05.000Z",
    tokens: 182_000,
    ...fields,
  };
}

export const NOT_CONFIRMED = aRoutine({
  id: "00000000-0000-4000-8000-000000000002",
  title: "Remove unused code",
  on: false,
  confirmed: null,
  nextDue: [],
  switchOnProblems: [
    {
      reason: "Its Plan, Definition of Done and Pipeline aren't confirmed: confirm them first.",
      settledIn: "routine",
    },
  ],
});
