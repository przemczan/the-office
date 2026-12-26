import type { Routine } from "@the-office/contracts";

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
