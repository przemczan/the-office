import type { ProjectRoutines, Routine } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  heldAnswer,
  openPage,
  shownText,
  stubService,
  typed,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import { routineQueries } from "../../../api/routines.ts";
import { ProjectRoutinesSection } from "./project-routines-section.tsx";
import { aRoutine, aRoutineRun, NOT_CONFIRMED } from "./routines.fixtures.ts";

vi.mock("../project-page.tsx", async () => {
  const { PROJECT } = await import("../actions/actions.fixtures.ts");
  return { useOpenProject: () => PROJECT };
});

const LIST = "/projects/admin-panel/routines";
const UPDATES = aRoutine();

function serving(routines: readonly Routine[], more: Answers = {}) {
  return stubService({
    [`GET /api${LIST}`]: () => ({ status: 200, body: { routines, timeZone: "Europe/Warsaw" } }),
    "GET /api/account": () => ({ status: 404 }),
    ...Object.fromEntries(
      routines.map(({ id }) => [
        `GET /api/routines/${id}/runs`,
        () => ({ status: 200, body: { runs: [], nextLooksFrom: null, commitUrls: {} } }),
      ]),
    ),
    ...more,
  });
}

/** What the editor reads: one Pipeline, on an engine with usage windows, and the next due times. */
function servingTheEditor(routines: readonly Routine[], more: Answers = {}) {
  const sent = serving(routines, {
    "GET /api/pipelines": () => ({
      status: 200,
      body: [{ id: "full", name: "Full", description: "", stages: [] }],
    }),
    "GET /api/project-pipelines?projectId=admin-panel": () => ({ status: 200, body: [] }),
    [`GET /api${LIST}/engines?pipelineId=full`]: () => ({
      status: 200,
      body: { engines: UPDATES.engines },
    }),
    ...more,
  });
  return sent;
}

async function opened(path = LIST): Promise<HTMLElement> {
  const { page } = await openPage(path, {
    "/projects/$projectId/routines": ProjectRoutinesSection,
    "/projects/$projectId/routines/$routineId": ProjectRoutinesSection,
  });
  await until(() => expect(page.textContent).toContain("Admin panel's Routines"));
  return page;
}

function switchOf(scope: ParentNode, title: string): HTMLElement {
  const found = scope.querySelector<HTMLElement>(
    `[role=group][aria-label="${title}"] [role=switch]`,
  );
  if (!found) throw new Error(`No switch of ${title}`);
  return found;
}

function press(scope: ParentNode, name: string): void {
  const button = buttonNamed(scope, name);
  if (!button) throw new Error(`No button ${name}`);
  act(() => button.click());
}

afterEach(closePage);

function findingTask(last: number, title: string) {
  return { id: `00000000-0000-4000-8000-00000000030${last}`, title };
}

describe("the Project page's Routines", () => {
  it("lists each with its schedule, when it is next due and its switch", async () => {
    const sent = serving([NOT_CONFIRMED, UPDATES], {
      [`PUT /api/routines/${UPDATES.id}/on`]: () => ({
        status: 200,
        body: { ...UPDATES, on: false, nextDue: [] },
      }),
    });
    const page = await opened();

    const [first, second] = [...page.querySelectorAll(".pick-list-row")].map(shownText);
    expect(first).toContain("Remove unused code");
    expect(first).toContain("Off");
    expect(first).toContain("Not confirmed");
    expect(second).toContain("Every Monday, 06:00");
    expect(second).toContain("14 Dec 2099");
    expect(second).not.toContain("Not confirmed");

    act(() => switchOf(page, NOT_CONFIRMED.title).click());
    act(() => switchOf(page, UPDATES.title).click());
    await until(() =>
      expect(sent.filter(({ request }) => request.startsWith("PUT"))).toEqual([
        { request: `PUT /api/routines/${UPDATES.id}/on`, body: { on: false } },
      ]),
    );
  });

  it("says a refused switch by the list, not on another Routine that is open", async () => {
    const reason = "Another change was saved first.";
    serving([aRoutine(), aRoutine({ id: NOT_CONFIRMED.id, title: "Check the docs" })], {
      [`PUT /api/routines/${NOT_CONFIRMED.id}/on`]: () => ({
        status: 422,
        body: { statusCode: 422, message: reason, reasons: [reason] },
      }),
    });
    const page = await opened(`${LIST}/${UPDATES.id}`);

    act(() => switchOf(page, "Check the docs").click());

    await until(() => expect(shownText(page)).toContain("Check the docs wasn't switched off"));
    expect(shownText(page.querySelector(".project-actions-list") ?? page)).toContain(reason);
    expect(shownText(page.querySelector(".project-actions-detail") ?? page)).not.toContain(reason);
  });

  it("keeps the editor open with its draft when the Routines can't be read again", async () => {
    let fails = false;
    servingTheEditor([UPDATES], {
      [`GET /api${LIST}`]: () =>
        fails
          ? { status: 500 }
          : { status: 200, body: { routines: [UPDATES], timeZone: "Europe/Warsaw" } },
    });
    const { page, queryClient } = await openPage(`${LIST}/${UPDATES.id}`, {
      "/projects/$projectId/routines/$routineId": ProjectRoutinesSection,
    });
    await until(() => expect(buttonNamed(page, `Change ${UPDATES.title}`)).toBeDefined());
    press(page, `Change ${UPDATES.title}`);
    typed(document.body, "Title", "My draft");

    fails = true;
    const { queryKey } = routineQueries.ofProject("admin-panel");
    await act(() => queryClient.refetchQueries({ queryKey }));

    expect(queryClient.getQueryState(queryKey)?.status).toBe("error");
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect([...document.querySelectorAll("input")].some(({ value }) => value === "My draft")).toBe(
      true,
    );
  });

  it("confirms an open one as it was read, and switches it on", async () => {
    const sent = serving([NOT_CONFIRMED], {
      [`POST /api/routines/${NOT_CONFIRMED.id}/confirmation`]: () => ({
        status: 200,
        body: { ...NOT_CONFIRMED, on: true },
      }),
    });
    const page = await opened(`${LIST}/${NOT_CONFIRMED.id}`);
    expect(shownText(page)).toContain("The tests pass.");
    expect(shownText(page)).toContain("On the office's clock, Europe/Warsaw");

    press(page, "Confirm and switch on");

    await until(() =>
      expect(sent.find(({ request }) => request.startsWith("POST"))?.body).toEqual({
        confirmablePartsSavedAt: NOT_CONFIRMED.confirmablePartsSavedAt,
        switchOn: true,
      }),
    );
  });

  it("tells of a confirmation though the Routine is read again before its answer comes", async () => {
    const answer = heldAnswer();
    serving([NOT_CONFIRMED], {
      [`POST /api/routines/${NOT_CONFIRMED.id}/confirmation`]: () => answer.promise,
    });
    const { page, queryClient } = await openPage(`${LIST}/${NOT_CONFIRMED.id}`, {
      "/projects/$projectId/routines/$routineId": ProjectRoutinesSection,
    });
    await until(() => expect(buttonNamed(page, "Confirm")).toBeDefined());
    press(page, "Confirm");

    const confirmed = { ...NOT_CONFIRMED, confirmed: UPDATES.confirmed, switchOnProblems: [] };
    const read: ProjectRoutines = { routines: [confirmed], timeZone: "Europe/Warsaw" };
    act(() => {
      queryClient.setQueryData(routineQueries.ofProject("admin-panel").queryKey, read);
    });
    await until(() => expect(buttonNamed(page, "Confirm")).toBeUndefined());
    answer.resolve({ status: 200, body: confirmed });

    await until(() =>
      expect(shownText(document.body)).toContain(`${NOT_CONFIRMED.title} confirmed.`),
    );
  });

  it("says what is missing instead of offering Confirm", async () => {
    const reason = "It has no Plan: write one first.";
    serving([{ ...NOT_CONFIRMED, plan: "", switchOnProblems: [{ reason, settledIn: "routine" }] }]);
    const page = await opened(`${LIST}/${NOT_CONFIRMED.id}`);

    expect(shownText(page)).toContain(reason);
    expect(buttonNamed(page, "Confirm")).toBeUndefined();
  });

  it("says why one can't run, linked to where it is settled", async () => {
    const reason = "Claude API has no usage windows and no Daily cap.";
    serving([aRoutine({ cannotRun: [{ reason, settledIn: "office-limits" }] })]);
    const page = await opened(`${LIST}/${UPDATES.id}`);

    expect(shownText(page)).toContain(reason);
    expect(page.querySelector('a[href="/settings/office-limits"]')).not.toBeNull();
  });

  it("lists its runs with what came of each, Skipped ones next to each other as one line", async () => {
    const openTask = { id: "00000000-0000-4000-8000-000000000209", title: "The task before" };
    const skipped = { task: null, startedAt: null, endedAt: null, tokens: 0 } as const;
    const runs = [
      aRoutineRun({
        ...skipped,
        id: "00000000-0000-4000-8000-000000000115",
        number: 15,
        result: { kind: "could-not-start", reasons: ["Nobody is the Reviewer."] },
      }),
      aRoutineRun({
        ...skipped,
        id: "00000000-0000-4000-8000-000000000114",
        number: 14,
        result: { kind: "skipped", openTask },
      }),
      aRoutineRun({
        ...skipped,
        id: "00000000-0000-4000-8000-000000000113",
        number: 13,
        result: { kind: "skipped", openTask },
      }),
      aRoutineRun(),
    ];
    serving([aRoutine({ lastRun: runs[0] ?? null })], {
      [`GET /api/routines/${UPDATES.id}/runs`]: () => ({
        status: 200,
        body: {
          runs,
          nextLooksFrom: null,
          commitUrls: { "4f1c2ab9d0": "https://github.com/ann/shop/commit/4f1c2ab9d0" },
        },
      }),
    });
    const page = await opened(`${LIST}/${UPDATES.id}`);
    await until(() => expect(page.querySelector(".routine-runs")).not.toBeNull());

    expect(shownText(page.querySelector(".pick-list-row") ?? page)).toContain("Couldn't start");
    const rows = () => [...page.querySelectorAll(".routine-runs > li")].map(shownText);
    expect(rows()).toHaveLength(3);
    expect(rows()[0]).toContain("Nobody is the Reviewer.");
    expect(rows()[2]).toContain("Merged as 4f1c2ab");
    expect(
      page.querySelector('.routine-runs a[href="https://github.com/ann/shop/commit/4f1c2ab9d0"]'),
    ).not.toBeNull();
    expect(rows()[2]).toContain("24 min · 182k tokens");

    press(page, "2 runs skipped");
    expect(rows()).toHaveLength(5);
    expect(page.querySelector(`.routine-runs a[href="/tasks/${openTask.id}"]`)).not.toBeNull();
  });

  it("lists a run's findings and says where the next run looks from", async () => {
    const run = aRoutineRun({
      result: { kind: "findings" },
      findings: [
        { how: "new", task: findingTask(1, "Unused export") },
        { how: "came-back", task: findingTask(2, "Flaky sign-in test") },
        { how: "found-again", task: findingTask(3, "Old config key") },
        { how: "dropped-before", task: findingTask(4, "Long function") },
      ],
    });
    serving([aRoutine({ lastRun: run })], {
      [`GET /api/routines/${UPDATES.id}/runs`]: () => ({
        status: 200,
        body: {
          runs: [run],
          nextLooksFrom: "4f1c2ab9d04f1c2ab9d04f1c2ab9d04f1c2ab9d0",
          commitUrls: {},
        },
      }),
    });
    const page = await opened(`${LIST}/${UPDATES.id}`);
    await until(() => expect(page.querySelector(".routine-runs")).not.toBeNull());

    const row = shownText(page.querySelector(".routine-run") ?? page);
    expect(row).toContain("2 opened · 1 found again · 1 dropped before");
    expect(row).toContain("The next run looks at what changed since 4f1c2ab.");
    const findings = [...page.querySelectorAll('[aria-label="Findings of run 12"] li')];
    expect(findings.map(shownText)).toEqual([
      expect.stringMatching(/New.*Unused export/),
      expect.stringMatching(/Came back.*Flaky sign-in test/),
      expect.stringMatching(/Found again.*Old config key/),
      expect.stringMatching(/Dropped before.*Long function/),
    ]);
    expect(findings[0]?.querySelector("a")?.getAttribute("href")).toBe(
      `/tasks/${findingTask(1, "").id}`,
    );
  });

  it("runs one now and says when that couldn't start", async () => {
    const sent = serving([UPDATES], {
      [`POST /api/routines/${UPDATES.id}/runs`]: () => ({
        status: 201,
        body: aRoutineRun({
          number: 13,
          task: null,
          result: { kind: "could-not-start", reasons: ["Nobody is the Reviewer."] },
        }),
      }),
    });
    const page = await opened(`${LIST}/${UPDATES.id}`);

    press(page, "Run now");

    await until(() =>
      expect(shownText(document.body)).toContain(
        "Update the dependencies, run 13, couldn't start: Nobody is the Reviewer.",
      ),
    );
    expect(sent.some(({ request }) => request.startsWith("POST"))).toBe(true);
  });

  it("holds Run now off while its last Task is open, which it shows with what holds it", async () => {
    const openRun = aRoutineRun({
      result: { kind: "queued", reasons: ["The fire alarm is on."] },
      startedAt: null,
      endedAt: null,
    });
    serving([aRoutine({ openRun, lastRun: openRun })]);
    const page = await opened(`${LIST}/${UPDATES.id}`);

    const run = buttonNamed(page, "Run now");
    expect(run?.disabled).toBe(true);
    const line = page.querySelector('[aria-label="Its open Task"]');
    expect(line && shownText(line)).toContain("The fire alarm is on.");
    expect(line?.querySelector("a")?.getAttribute("href")).toBe(`/tasks/${openRun.task?.id}`);
  });

  it("removes one only after asking, then goes back to the list", async () => {
    const sent = serving([UPDATES], {
      [`DELETE /api/routines/${UPDATES.id}`]: () => ({ status: 204 }),
    });
    const page = await opened(`${LIST}/${UPDATES.id}`);

    press(page, `Remove ${UPDATES.title}`);
    expect(sent.some(({ request }) => request.startsWith("DELETE"))).toBe(false);
    press(document, "Remove");

    await until(() => expect(shownText(page)).toContain("Open a Routine to see its runs."));
    expect(sent.some(({ request }) => request.startsWith("DELETE"))).toBe(true);
  });

  it("adds one on the Project's default Pipeline, then opens it", async () => {
    const sent = servingTheEditor([], {
      [`POST /api${LIST}`]: () => ({ status: 201, body: NOT_CONFIRMED }),
    });
    const page = await opened();
    press(page, "Add a Routine");
    await until(() =>
      expect(document.querySelector<HTMLInputElement>("[type=range]")?.value).toBe("50"),
    );
    expect(shownText(document.body)).toContain("Claude Code · 5-hour window: 56% used now");

    typed(document.body, "Title", "Remove unused code");
    typed(document.body, "Plan", "Look for code nothing calls.");
    typed(document.body, "Definition of Done", "The tests pass.\nNothing used is gone.");
    press(document, "Add the Routine");

    await until(() =>
      expect(sent.find(({ request }) => request.startsWith("POST"))?.body).toMatchObject({
        title: "Remove unused code",
        plan: "Look for code nothing calls.",
        definitionOfDone: ["The tests pass.", "Nothing used is gone."],
        kind: "chore",
        pipelineId: "full",
        schedule: { kind: "days-of-the-week", weekdays: [1], everyWeeks: 1, time: "06:00" },
        usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
      }),
    );
    await until(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  });

  it("says a changed Plan needs confirming again, and keeps the window on a refusal", async () => {
    const reason = "A Routine needs a title.";
    const sent = servingTheEditor([UPDATES], {
      [`PUT /api/routines/${UPDATES.id}`]: () => ({
        status: 422,
        body: { statusCode: 422, message: reason, reasons: [reason] },
      }),
    });
    const page = await opened(`${LIST}/${UPDATES.id}`);
    press(page, `Change ${UPDATES.title}`);
    const warning = "It is switched off until you confirm it again.";
    typed(document.body, "Title", "");
    expect(shownText(document.body)).not.toContain(warning);
    typed(document.body, "Plan", "Another.");
    expect(shownText(document.body)).toContain(warning);

    press(document, "Save");

    await until(() => expect(shownText(document.body)).toContain("The Routine wasn't saved"));
    expect(shownText(document.querySelector(".dialog-above-bar") ?? document.body)).toContain(
      reason,
    );
    expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual({
      title: "",
      plan: "Another.",
    });
  });
});
