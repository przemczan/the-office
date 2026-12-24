import { describe, expect, it } from "vitest";
import type { TaskLinks } from "./linked-records.js";
import {
  ideaRecordText,
  initiativeRecordText,
  taskRecordText,
  type TaskRecordParts,
} from "./record-words.js";
import { BY_THE_DAILY_RUN } from "./author.js";
import { ANN_LEE, anIdea, anInitiative, aTask, BEN_ITO } from "./work.fixtures.js";
import type { Task } from "./task.js";
import type { WaitChange, WaitRecord } from "./waits-for.js";

const NO_LINKS: TaskLinks = {
  waitsFor: [],
  waitingForIt: [],
  idea: undefined,
  initiative: undefined,
};

const NOTHING: TaskRecordParts = {
  attachments: [],
  links: NO_LINKS,
  stageResults: { lines: [], handoverNotes: [] },
  stateChanges: [],
  decisionsWaiting: [],
  connectedDeviceLines: [],
};

const ARCHIVED_AT = new Date("2026-11-01T10:00:00.000Z");

/** The lines of one part of a record, from its heading to the blank line after it. */
/** The record's lines of its last Restore and its Archive. */
function archiveLines(task: Task): string[] {
  return taskRecordText(task, NOTHING)
    .split("\n")
    .filter((line) => line.startsWith("- Archived") || line.startsWith("- Restored"));
}

function part(record: string, heading: string): string[] {
  const lines = record.split("\n");
  const start = lines.indexOf(heading);
  const end = lines.indexOf("", start);
  return lines.slice(start, end === -1 ? undefined : end);
}

describe("taskRecordText", () => {
  it("names the Task's Pipeline, or says it has none yet", () => {
    expect(taskRecordText(aTask(), NOTHING).split("\n")[1]).toBe(
      "- Project admin-panel; Backlog; Feature; normal priority; Pipeline full",
    );
    expect(taskRecordText(aTask({ pipelineId: undefined }), NOTHING).split("\n")[1]).toBe(
      "- Project admin-panel; Backlog; Feature; normal priority; no Pipeline yet",
    );
  });

  it("names where the Task's Publish lands it: its Target branch, its Initiative's branch or the base branch", () => {
    const project = { baseBranch: "main", publishingMode: "push-and-pull-request" } as const;
    const publishes = (
      task: Task,
      links: TaskLinks = NOTHING.links,
      mode: NonNullable<TaskRecordParts["project"]> = project,
    ) =>
      taskRecordText(task, { ...NOTHING, links, project: mode })
        .split("\n")
        .filter((line) => /publishes into|Target branch/i.test(line));
    const initiative = anInitiative({
      shortName: "usage-exports",
      pipelines: [{ projectId: aTask().projectId, pipelineId: "full" }],
    });

    expect(publishes(aTask())).toEqual(["- Publishes into the base branch main, by pull request"]);
    expect(publishes(aTask(), NOTHING.links, { ...project, publishingMode: "merge" })).toEqual([
      "- Publishes into the base branch main, by merge",
    ]);
    expect(publishes(aTask({ targetBranch: "release/2.x" }))).toEqual([
      "- Target branch: publishes into release/2.x, by pull request",
    ]);
    expect(
      publishes(aTask({ initiativeId: initiative.id }), { ...NOTHING.links, initiative }),
    ).toEqual(["- Publishes into the Initiative's branch initiative/usage-exports, by merge"]);
  });

  it("names a Bug's Kind and the version it was found in", () => {
    const lines = taskRecordText(aTask({ kind: "bug", foundInVersion: "v1.14.2" }), NOTHING).split(
      "\n",
    );
    expect(lines.slice(1, 3)).toEqual([
      "- Project admin-panel; Backlog; Bug; normal priority; Pipeline full",
      "- Found in version v1.14.2",
    ]);
  });

  it("names each Move to another Project, oldest first", () => {
    const task = aTask({
      projectId: "shop",
      projectMoves: [
        { from: "docs", to: "admin-panel", at: new Date("2026-11-01T10:00:00.000Z"), by: ANN_LEE },
        { from: "admin-panel", to: "shop", at: new Date("2026-11-02T10:00:00.000Z"), by: BEN_ITO },
      ],
    });

    const lines = taskRecordText(task, NOTHING).split("\n");

    expect(lines.filter((line) => line.startsWith("- Moved"))).toEqual([
      "- Moved from Project docs to Project admin-panel by the user Ann Lee on 2026-11-01T10:00:00.000Z",
      "- Moved from Project admin-panel to Project shop by the user Ben Ito on 2026-11-02T10:00:00.000Z",
    ]);
  });

  it("names the user who created it, and only says the user for a Task from before users", () => {
    const createdAt = "2026-10-25T09:30:00.000Z";

    expect(taskRecordText(aTask({ createdBy: BEN_ITO }), NOTHING)).toContain(
      `- Created by the user Ben Ito on ${createdAt}`,
    );
    expect(taskRecordText(aTask({ createdBy: { kind: "user", user: null } }), NOTHING)).toContain(
      `- Created by the user on ${createdAt}`,
    );
  });

  it("names who archived it, the daily run as The Office, and who last restored it", () => {
    const restored = { restoredAt: new Date("2026-11-20T09:00:00.000Z"), restoredBy: BEN_ITO };
    const archivedAt = new Date("2026-11-29T09:00:00.000Z");
    expect(
      archiveLines(aTask({ state: "done", ...restored, archivedAt, archivedBy: ANN_LEE })),
    ).toEqual([
      "- Restored from the Archive by the user Ben Ito on 2026-11-20T09:00:00.000Z",
      "- Archived by the user Ann Lee on 2026-11-29T09:00:00.000Z: off the board, its state as it was",
    ]);
    expect(
      archiveLines(aTask({ state: "done", archivedAt, archivedBy: BY_THE_DAILY_RUN })),
    ).toEqual([
      "- Archived by The Office on 2026-11-29T09:00:00.000Z: off the board, its state as it was",
    ]);
    expect(archiveLines(aTask({ state: "done", archivedAt }))).toEqual([
      "- Archived on 2026-11-29T09:00:00.000Z: off the board, its state as it was",
    ]);
  });

  it("gives its commit message, saying when it is the default and when Publish landed it", () => {
    const unwritten = taskRecordText(aTask({ title: "Rename a device" }), NOTHING);
    const published = taskRecordText(
      aTask({ commitMessage: "feat: rename a device", commitMessagePublishedAt: ARCHIVED_AT }),
      NOTHING,
    );

    expect(part(unwritten, "Commit message, none written, so Publish uses the default:")).toEqual([
      "Commit message, none written, so Publish uses the default:",
      "Rename a device",
    ]);
    expect(part(published, "Commit message, published on 2026-11-01T10:00:00.000Z:")).toEqual([
      "Commit message, published on 2026-11-01T10:00:00.000Z:",
      "feat: rename a device",
    ]);
  });

  it("names no Move for a Task that never moved", () => {
    expect(taskRecordText(aTask(), NOTHING)).not.toContain("Moved from");
  });

  it("lists its linked records, one line each with title, id, state and the tool that reads it", () => {
    const links: TaskLinks = {
      waitsFor: [
        aTask({ id: "task-2", title: "Add the session store", state: "done" }),
        aTask({ id: "task-3", title: "Old approach", state: "dropped", archivedAt: ARCHIVED_AT }),
      ],
      waitingForIt: [aTask({ id: "task-4", title: "Remember me", state: "backlog" })],
      idea: anIdea({ state: "shaped", taskId: "task-1" }),
      initiative: anInitiative({ state: "dropped" }),
    };

    expect(part(taskRecordText(aTask(), { ...NOTHING, links }), "Linked records:")).toEqual([
      "Linked records:",
      "- Waits for: Add the session store (Task task-2), Done; read_task reads it",
      "- Waits for: Old approach (Task task-3), Dropped, so it no longer blocks, archived; read_task reads it",
      "- Waiting for it: Remember me (Task task-4), Backlog; read_task reads it",
      "- Shaped from: Export usage as CSV (Idea idea-1), in the Project admin-panel, shaped; read_idea reads it",
      "- Part of: Usage exports (Initiative initiative-1), dropped; read_initiative reads it",
    ]);
  });

  it("says when it is linked to no record and no Stage has run", () => {
    const record = taskRecordText(aTask(), NOTHING);

    expect(part(record, "Linked records:")).toEqual(["Linked records:", "None."]);
    expect(part(record, "Stage results:")).toEqual(["Stage results:", "None."]);
    expect(record).not.toContain("Handover notes:");
  });

  it("lists its Decisions waiting on the user by id, with their options numbered from 1", () => {
    const record = taskRecordText(aTask(), {
      ...NOTHING,
      decisionsWaiting: [
        {
          id: "d-1",
          questions: [{ question: "Which page?", options: ["Login", "Logout"], ofSeveral: false }],
          approval: false,
        },
        {
          id: "d-2",
          questions: [
            {
              question: "Allow this call? Install ffmpeg",
              options: ["Allow once", "Deny"],
              ofSeveral: false,
            },
          ],
          approval: true,
        },
      ],
    });

    expect(part(record, "Decisions waiting on the user:")).toEqual([
      "Decisions waiting on the user:",
      "- Decision d-1",
      "  Question 1: Which page?",
      "    1. Login",
      "    2. Logout",
      "- Decision d-2: an approval of a call, which the user gives on its card, or a person allowed to approve held calls",
      "  Question 1: Allow this call? Install ffmpeg",
      "    1. Allow once",
      "    2. Deny",
    ]);
  });

  it("marks a choice of several, whose options are answered by their numbers", () => {
    const record = taskRecordText(aTask(), {
      ...NOTHING,
      decisionsWaiting: [
        {
          id: "d-4",
          questions: [{ question: "Which pages?", options: ["Login", "Logout"], ofSeveral: true }],
          approval: false,
        },
      ],
    });

    expect(part(record, "Decisions waiting on the user:")).toEqual([
      "Decisions waiting on the user:",
      "- Decision d-4",
      "  Question 1: Which pages? (a choice of several: every option that applies, by their numbers)",
      "    1. Login",
      "    2. Logout",
    ]);
  });

  it("lists every question of a Decision waiting on the user, in order", () => {
    const record = taskRecordText(aTask(), {
      ...NOTHING,
      decisionsWaiting: [
        {
          id: "d-3",
          questions: [
            { question: "Which page?", options: ["Login", "Logout"], ofSeveral: false },
            { question: "What should its title say?", options: [], ofSeveral: false },
            {
              question: "Keep the old route?",
              options: ["Keep it", "Remove it"],
              ofSeveral: false,
            },
          ],
          approval: false,
        },
      ],
    });

    expect(part(record, "Decisions waiting on the user:")).toEqual([
      "Decisions waiting on the user:",
      "- Decision d-3",
      "  Question 1: Which page?",
      "    1. Login",
      "    2. Logout",
      "  Question 2: What should its title say?",
      "  Question 3: Keep the old route?",
      "    1. Keep it",
      "    2. Remove it",
    ]);
  });

  it("lists its Connected devices, and leaves the section out when it has none", () => {
    expect(taskRecordText(aTask(), NOTHING)).not.toContain("Connected devices:");
    const record = taskRecordText(aTask(), {
      ...NOTHING,
      connectedDeviceLines: ["Android phone over USB «Pixel 8»: Connected, at 127.0.0.1:41234"],
    });
    expect(part(record, "Connected devices:")).toEqual([
      "Connected devices:",
      "- Android phone over USB «Pixel 8»: Connected, at 127.0.0.1:41234",
    ]);
  });

  it("lists the failed CI runs it was made for, and whether CI has passed since", () => {
    expect(taskRecordText(aTask(), NOTHING)).not.toContain("CI failure:");
    const run = {
      workflow: "Tests",
      branch: "main",
      runNumber: 41,
      attempt: 1,
      url: "https://github.com/acme/billing/actions/runs/41",
      jobs: [{ name: "unit\n\nDescription:", failedSteps: ["Run tests"] }],
      notTheCodes: null,
    };
    const joined = { ...run, runNumber: 42, attempt: 2, jobs: null };
    const lines = (ciFailure: TaskRecordParts["ciFailure"]): string[] =>
      part(taskRecordText(aTask(), { ...NOTHING, ciFailure }), "CI failure:");

    expect(lines({ runs: [run, joined], passedSince: null })).toEqual([
      "CI failure:",
      "- Opened for Tests #41 on main, https://github.com/acme/billing/actions/runs/41; failed jobs: unit Description: (Run tests)",
      "- Joined by Tests #42, attempt 2 on main, https://github.com/acme/billing/actions/runs/41; failed jobs not known",
      "- CI hasn't passed since",
    ]);
    expect(
      lines({
        runs: [
          { ...run, notTheCodes: { reason: "The npm token expired.", toDo: "Renew NPM_TOKEN." } },
        ],
        passedSince: { number: 43, at: new Date("2026-12-24T10:00:00.000Z") },
      }).slice(2),
    ).toEqual([
      "- Not the code's: The npm token expired. What the user has to do: Renew NPM_TOKEN.",
      "- CI has passed since: run #43 on 2026-12-24T10:00:00.000Z",
    ]);
  });

  it("says when no Decision waits on the user", () => {
    expect(part(taskRecordText(aTask(), NOTHING), "Decisions waiting on the user:")).toEqual([
      "Decisions waiting on the user:",
      "None.",
    ]);
  });

  it("gives its Stage results in the order they ran, and every Handover note with its Stage and Role", () => {
    const record = taskRecordText(aTask(), {
      ...NOTHING,
      stageResults: {
        lines: [
          "- Implement (Agent Stage): done. Fixed it.",
          "- Review (Agent Stage): done. Looks right.",
        ],
        handoverNotes: [
          {
            stageRunId: "run-1",
            stageName: "Implement",
            roleKey: "developer",
            note: "Left: the logout page.",
            endedAt: undefined,
          },
          {
            stageRunId: "run-2",
            stageName: "Review",
            roleKey: "reviewer",
            note: "Left: nothing.",
            endedAt: undefined,
          },
        ],
      },
    });

    expect(part(record, "Stage results:")).toEqual([
      "Stage results:",
      "- Implement (Agent Stage): done. Fixed it.",
      "- Review (Agent Stage): done. Looks right.",
    ]);
    expect(part(record, "Handover notes:")).toEqual([
      "Handover notes:",
      "- Implement, by the Role developer: Left: the logout page.",
      "- Review, by the Role reviewer: Left: nothing.",
    ]);
  });
});

describe("ideaRecordText", () => {
  it("names the Task it was shaped into by title and state, archived ones marked", () => {
    const task = aTask({ state: "done", archivedAt: ARCHIVED_AT });
    const record = ideaRecordText(
      anIdea({ state: "shaped", taskId: task.id }),
      { kind: "task", task },
      [],
    );

    expect(record).toContain(
      "- Shaped into: Fix the login redirect (Task task-1), Done, archived; read_task reads it",
    );
  });

  it("names the Initiative it was shaped into by name and state", () => {
    const initiative = anInitiative({ state: "active" });
    const idea = anIdea({ state: "shaped", initiativeId: initiative.id });

    expect(ideaRecordText(idea, { kind: "initiative", initiative }, [])).toContain(
      "- Shaped into: Usage exports (Initiative initiative-1), active; read_initiative reads it",
    );
  });

  it("names nothing it was shaped into while it is new", () => {
    expect(ideaRecordText(anIdea(), undefined, [])).not.toContain("Shaped into");
  });

  it("names the Task it was found while working on, and none when it has none", () => {
    const task = aTask({ state: "in-progress" });
    const idea = anIdea({ foundWhileWorkingOn: task.id });

    expect(ideaRecordText(idea, undefined, [], [], task)).toContain(
      "- Found while working on: Fix the login redirect (Task task-1), In progress; read_task reads it",
    );
    expect(ideaRecordText(anIdea(), undefined, [])).not.toContain("Found while working on");
  });
});

describe("initiativeRecordText", () => {
  it("names the Idea it was shaped from by title, its Project and state", () => {
    const idea = anIdea({ state: "shaped", initiativeId: "initiative-1" });

    expect(
      initiativeRecordText({
        initiative: anInitiative(),
        idea,
        tasks: [],
        blockers: new Map(),
        attachments: [],
        pipelineNames: new Map(),
      }),
    ).toContain(
      "- Shaped from: Export usage as CSV (Idea idea-1), in the Project admin-panel, shaped; read_idea reads it",
    );
  });

  it("says the Idea it was shaped from is Office-wide when it has no Project", () => {
    const idea = anIdea({ state: "shaped", initiativeId: "initiative-1", projectId: undefined });

    expect(
      initiativeRecordText({
        initiative: anInitiative(),
        idea,
        tasks: [],
        blockers: new Map(),
        attachments: [],
        pipelineNames: new Map(),
      }),
    ).toContain(
      "- Shaped from: Export usage as CSV (Idea idea-1), Office-wide, shaped; read_idea reads it",
    );
  });

  it("says when it ended and that it is archived, its state as it was", () => {
    const idea = anIdea({ state: "shaped", initiativeId: "initiative-1" });
    const initiative = anInitiative({
      state: "dropped",
      endedAt: new Date("2026-10-30T09:00:00.000Z"),
      archivedAt: new Date("2026-11-29T09:00:00.000Z"),
    });

    const text = initiativeRecordText({
      initiative,
      idea,
      tasks: [],
      blockers: new Map(),
      attachments: [],
      pipelineNames: new Map(),
    });

    expect(text).toContain("- Dropped on 2026-10-30T09:00:00.000Z");
    expect(text).toContain(
      "- Archived on 2026-11-29T09:00:00.000Z: off the board, its state as it was",
    );
  });
});

function aWaitRecord(given: Partial<WaitRecord> & Pick<WaitRecord, "kind" | "id">): WaitRecord {
  return { name: given.id, state: "active", archived: false, projectIds: [], ...given };
}

describe("the waits of an Idea or an Initiative", () => {
  const AT = new Date("2026-12-01T10:00:00.000Z");

  function aWaitChange(
    given: Pick<WaitChange, "change" | "name"> & Partial<WaitChange>,
  ): WaitChange {
    return {
      record: { kind: "initiative", id: "initiative-1" },
      ideaTitle: undefined,
      at: AT,
      by: ANN_LEE,
      ...given,
    };
  }

  it("lists what an Initiative waits for and what waits for it, each with its kind and state", () => {
    const text = initiativeRecordText({
      initiative: anInitiative(),
      tasks: [],
      blockers: new Map(),
      attachments: [],
      pipelineNames: new Map(),
      waits: {
        waitsFor: [
          aWaitRecord({ kind: "initiative", id: "initiative-2", name: "Billing API" }),
          aWaitRecord({ kind: "initiative", id: "initiative-3", name: "Old API", state: "done" }),
          aWaitRecord({ kind: "initiative", id: "initiative-4", name: "Gone", state: "dropped" }),
          aWaitRecord({ kind: "idea", id: "idea-2", name: "Dark mode", state: "new" }),
        ],
        waitingForIt: [
          aWaitRecord({ kind: "idea", id: "idea-3", name: "Exports v2", state: "new" }),
        ],
      },
    });

    expect(text).toContain(
      [
        "- Waits for: the Initiative Billing API (Initiative initiative-2), active; read_initiative reads it",
        "- Waits for: the Initiative Old API (Initiative initiative-3), done, so it no longer holds it back; read_initiative reads it",
        "- Waits for: the Initiative Gone (Initiative initiative-4), dropped, so it no longer holds it back; read_initiative reads it",
        "- Waits for: the Idea Dark mode (Idea idea-2), new, not yet shaped, so it holds; read_idea reads it",
        "- Waiting for it: the Idea Exports v2 (Idea idea-3), new; read_idea reads it",
      ].join("\n"),
    );
  });

  it("lists no wait for a record that has none", () => {
    expect(ideaRecordText(anIdea(), undefined, [])).not.toContain("Waits for:");
  });

  it("keeps each change of an Idea's waits in its History, in the spec's words", () => {
    const text = ideaRecordText(
      anIdea(),
      undefined,
      [],
      [],
      undefined,
      {
        waitsFor: [],
        waitingForIt: [aWaitRecord({ kind: "initiative", id: "initiative-2", name: "Billing" })],
      },
      [
        aWaitChange({ change: "added", name: "Billing API" }),
        aWaitChange({ change: "removed", name: "Billing API", by: BEN_ITO }),
        aWaitChange({ change: "carried-over", name: "Dark mode", ideaTitle: "Dark mode" }),
        aWaitChange({ change: "replaced", name: "Theming", ideaTitle: "Dark mode" }),
        aWaitChange({ change: "removed-on-shaping", name: "Dark mode", ideaTitle: "Dark mode" }),
      ],
    );

    expect(text).toContain(
      "- Waiting for it: the Initiative Billing (Initiative initiative-2), active; read_initiative reads it",
    );
    expect(part(text, "History:")).toEqual([
      "History:",
      "- 2026-12-01T10:00:00.000Z: Now waits for Billing API, by the user Ann Lee",
      "- 2026-12-01T10:00:00.000Z: No longer waits for Billing API, by the user Ben Ito",
      "- 2026-12-01T10:00:00.000Z: Waits carried over from the Idea Dark mode, by the user Ann Lee",
      "- 2026-12-01T10:00:00.000Z: Now waits for Theming, in place of the Idea Dark mode, by the user Ann Lee",
      "- 2026-12-01T10:00:00.000Z: No longer waits for Dark mode: it was shaped into a Task, by the user Ann Lee",
    ]);
  });
});
