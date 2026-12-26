import type { ArchivedTasksPage, TaskSummary } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
} from "../../shell/page.fixtures.tsx";
import { ArchivedTasks } from "./archived-tasks.tsx";

function anArchivedTask(
  id: string,
  title: string,
  overrides: Partial<TaskSummary> = {},
): TaskSummary {
  return {
    id,
    title,
    projectId: "admin-panel",
    priority: "normal",
    tags: [],
    state: "done",
    pausedBy: null,
    engineStandIns: [],
    resumesAt: null,
    autoMode: false,
    ownAutoMode: null,
    autoModeFrom: "none",
    initiativePlanningThreadId: null,
    markedPlanned: false,
    hasPlanningThread: false,
    planConfirmed: false,
    filesToChange: [],
    estimatedTokens: null,
    definitionOfDoneConfirmed: false,
    commitMessagePublishedAt: null,
    pipelineId: "full",
    blockedBy: [],
    originIdeaId: null,
    engineOverride: null,
    initiativeEngineOverride: null,
    peopleEngineSettings: [],
    initiativeId: null,
    madeFor: null,
    resolvesTaskId: null,
    targetBranch: null,
    publishBranch: null,
    routineRun: null,
    fromTry: null,
    projectMoves: [],
    createdBy: { kind: "user", user: null },
    createdAt: "2026-09-01T10:00:00.000Z",
    archivedAt: "2026-11-20T10:00:00.000Z",
    endedAt: "2026-11-10T10:00:00.000Z",
    pullRequestEnd: null,
    kind: "feature",
    causedBy: null,
    foundInVersion: null,
    foundWhileWorkingOn: null,
    dropReason: null,
    ...overrides,
  };
}

const FIRST_ID = "6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b01";
const LAST_ID = "6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b26";
const QUERY = "query=&state=all";

function pageOfTasks(
  tasks: readonly TaskSummary[],
  total: number,
  page: number,
): ArchivedTasksPage {
  return { tasks: [...tasks], page, pageSize: 25, total, counts: { done: total, dropped: 0 } };
}

function openArchivedTasks(
  answers: Record<string, () => { status: number; body?: unknown }>,
  path = "/work/archived",
) {
  const sent = stubService({
    "GET /api/projects": () => ({ status: 200, body: [] }),
    "GET /api/settings/archive-period": () => ({ status: 200, body: { archivePeriod: 7 } }),
    "GET /api/tasks?archived=true": () => ({ status: 200, body: [] }),
    "GET /api/tasks": () => ({ status: 200, body: [] }),
    "GET /api/initiatives": () => ({ status: 200, body: [] }),
    ...answers,
  });
  return { sent, opened: openPage(path, { "/work/archived": ArchivedTasks }) };
}

afterEach(closePage);

describe("Work › Archived › Tasks", () => {
  it("lists a Task with its State, the day it ended and Restore, under a line for its month", async () => {
    const task = anArchivedTask(FIRST_ID, "Remember the sort");
    const { opened } = openArchivedTasks({
      [`GET /api/tasks/archived?${QUERY}&page=1`]: () => ({
        status: 200,
        body: pageOfTasks([task], 1, 1),
      }),
    });
    const { page } = await opened;

    await until(() => expect(page.textContent).toContain("Remember the sort"));
    expect(page.textContent).toContain("November 2026");
    expect(page.textContent).toContain("Done");
    expect(page.textContent).toContain("10 Nov");
    expect(page.querySelector('button[aria-label="Restore Remember the sort"]')).not.toBeNull();
    expect(page.textContent).not.toContain("Page 1 of");
  });

  it("shows the state counts, and asks for the state and search chosen", async () => {
    const task = anArchivedTask(FIRST_ID, "Remember the sort", { state: "dropped" });
    const { sent, opened } = openArchivedTasks({
      [`GET /api/tasks/archived?${QUERY}&page=1`]: () => ({
        status: 200,
        body: { ...pageOfTasks([task], 3, 1), counts: { done: 2, dropped: 1 } },
      }),
      "GET /api/tasks/archived?query=&state=dropped&page=1": () => ({
        status: 200,
        body: { ...pageOfTasks([task], 1, 1), counts: { done: 2, dropped: 1 } },
      }),
    });
    const { page } = await opened;
    await until(() => expect(page.textContent).toContain("Remember the sort"));
    const chips = [...page.querySelectorAll(".board-filter-chip")].map((chip) => chip.textContent);
    expect(chips).toEqual(["All3", "Done2", "Dropped1"]);

    act(() => buttonNamed(page, "Dropped1")?.click());
    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(
        "GET /api/tasks/archived?query=&state=dropped&page=1",
      ),
    );
  });

  it("shows the page in the address, with its pager", async () => {
    const task = anArchivedTask(LAST_ID, "The twenty-sixth");
    const { opened } = openArchivedTasks(
      {
        [`GET /api/tasks/archived?${QUERY}&page=2`]: () => ({
          status: 200,
          body: pageOfTasks([task], 26, 2),
        }),
      },
      "/work/archived?page=2",
    );
    const { page } = await opened;

    await until(() => expect(page.textContent).toContain("The twenty-sixth"));
    expect(page.querySelector('button[aria-label="Next page"]')).not.toBeNull();
  });

  it("shows the page before when a Restore empties the last page", async () => {
    const last = anArchivedTask(LAST_ID, "The twenty-sixth");
    const first = anArchivedTask(FIRST_ID, "The first");
    let restored = false;
    const { sent, opened } = openArchivedTasks(
      {
        [`GET /api/tasks/archived?${QUERY}&page=2`]: () =>
          restored
            ? { status: 200, body: pageOfTasks([], 25, 2) }
            : { status: 200, body: pageOfTasks([last], 26, 2) },
        [`GET /api/tasks/archived?${QUERY}&page=1`]: () => ({
          status: 200,
          body: pageOfTasks([first], 25, 1),
        }),
        [`POST /api/tasks/${LAST_ID}/restore`]: () => {
          restored = true;
          return { status: 200, body: { ...last, archivedAt: null } };
        },
      },
      "/work/archived?page=2",
    );
    const { page } = await opened;
    await until(() => expect(page.textContent).toContain("The twenty-sixth"));

    act(() =>
      page
        .querySelector<HTMLButtonElement>('button[aria-label="Restore The twenty-sixth"]')
        ?.click(),
    );

    await until(() => expect(page.textContent).toContain("The first"));
    expect(sent.map(({ request }) => request)).toContain(`GET /api/tasks/archived?${QUERY}&page=1`);
  });

  it("says nothing is archived yet while there are none", async () => {
    const { opened } = openArchivedTasks({
      [`GET /api/tasks/archived?${QUERY}&page=1`]: () => ({
        status: 200,
        body: pageOfTasks([], 0, 1),
      }),
    });
    const { page } = await opened;

    await until(() => expect(page.textContent).toContain("No archived Tasks."));
  });
});
