import type { CheckYourselfList, CheckYourselfStatement, Task } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { momentWords } from "../../shell/time.ts";
import { CheckYourselfBlock } from "./check-yourself-block.tsx";

const TASK_ID = "00000000-0000-4000-8000-000000000001";
const BUG_ID = "00000000-0000-4000-8000-000000000002";
const LIST = `/api/tasks/${TASK_ID}/check-yourself`;
const AT = "2026-11-19T14:02:00.000Z";

const DONE_TASK = {
  id: TASK_ID,
  title: "Export the usage",
  projectId: "firmware",
  priority: "normal",
  tags: [],
  state: "done",
  description: "",
  plan: "",
  planConfirmed: true,
  definitionOfDone: [],
  definitionOfDoneConfirmed: true,
  commitMessage: "Commit message",
  commitMessageWritten: false,
  commitMessagePublishedAt: null,
  pausedBy: null,
  engineStandIns: [],
  resumesAt: null,
  autoMode: false,
  ownAutoMode: null,
  autoModeFrom: "none",
  initiativePlanningThreadId: null,
  markedPlanned: false,
  hasPlanningThread: false,
  filesToChange: [],
  estimatedTokens: null,
  pipelineId: "full",
  proposedPipeline: null,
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
  createdAt: AT,
  archivedAt: null,
  endedAt: AT,
  pullRequestEnd: null,
  kind: "feature",
  causedBy: null,
  foundInVersion: null,
  foundWhileWorkingOn: null,
  dropReason: null,
} satisfies Task;

const YOURS: CheckYourselfStatement = {
  number: 2,
  statement: "You check: the invoice reads well.",
  reason: "yours",
  why: null,
  ticked: null,
  bugTask: null,
};
const OUT_OF_REACH: CheckYourselfStatement = {
  ...YOURS,
  number: 3,
  statement: "The export runs on Windows.",
  reason: "out-of-reach",
  why: "It needs a Windows machine.",
};
const NOT_REPORTED_MET: CheckYourselfStatement = {
  ...YOURS,
  number: 4,
  statement: "The file keeps the dates.",
  reason: "not-reported-met",
};

function listOf(...statements: CheckYourselfStatement[]): CheckYourselfList {
  return { statements, checked: statements.filter(({ ticked }) => ticked !== null).length };
}

function asTicked(statement: CheckYourselfStatement): CheckYourselfStatement {
  return { ...statement, ticked: { by: { userId: "ann", name: "Ann Lee" }, at: AT } };
}

/** The block over what the service holds, which `answers` may change as it answers. */
async function blockOf(
  task: Task,
  held: { list: CheckYourselfList },
  answers: Answers = {},
): Promise<{ page: HTMLElement; sent: Sent[] }> {
  const sent = stubService({
    [`GET ${LIST}`]: () => ({ status: 200, body: held.list }),
    ...answers,
  });
  const { page } = await openPage("/", {
    "/": () => <CheckYourselfBlock task={task} />,
    "/tasks/$taskId": () => null,
  });
  return { page, sent };
}

function rowOf(page: HTMLElement, { statement }: CheckYourselfStatement): HTMLElement {
  const row = page.querySelector<HTMLElement>(`[role="group"][aria-label="${statement}"]`);
  if (!row) throw new Error(`There is no row for ${statement}`);
  return row;
}

function press(within: HTMLElement, selector: string): void {
  act(() => within.querySelector<HTMLElement>(selector)?.click());
}

afterEach(closePage);

describe("a Done Task's Check yourself list", () => {
  it("shows each statement with why it is the user's, and how many are checked", async () => {
    const list = listOf(asTicked(YOURS), OUT_OF_REACH, NOT_REPORTED_MET);
    const { page } = await blockOf(DONE_TASK, { list });

    await until(() => expect(page.textContent).toContain("1 of 3 checked"));
    expect(rowOf(page, YOURS).textContent).toContain(`Checked by Ann Lee, ${momentWords(AT)}`);
    expect(rowOf(page, OUT_OF_REACH).textContent).toContain(
      "Out of reach: It needs a Windows machine.",
    );
    expect(rowOf(page, OUT_OF_REACH).textContent).not.toContain("Not reported met");
    expect(rowOf(page, NOT_REPORTED_MET).textContent).toContain("Not reported met");
  });

  it("shows on an archived Done Task", async () => {
    const { page } = await blockOf({ ...DONE_TASK, archivedAt: AT }, { list: listOf(YOURS) });

    await until(() => expect(page.textContent).toContain("0 of 1 checked"));
  });

  it("shows nothing for an empty list, and reads none before the Task is Done", async () => {
    const empty = await blockOf(DONE_TASK, { list: listOf() });
    await until(() => expect(empty.sent).toHaveLength(1));
    expect(empty.page.textContent).toBe("");
    closePage();

    const running = await blockOf({ ...DONE_TASK, state: "in-progress" }, { list: listOf(YOURS) });
    expect(running.page.textContent).toBe("");
    expect(running.sent).toEqual([]);
  });

  it("ticks and unticks a statement", async () => {
    const held = { list: listOf(YOURS, OUT_OF_REACH) };
    const { page, sent } = await blockOf(DONE_TASK, held, {
      [`PUT ${LIST}/2/tick`]: (body) => {
        const on = (body as { ticked: boolean }).ticked;
        held.list = listOf(on ? asTicked(YOURS) : YOURS, OUT_OF_REACH);
        return { status: 200, body: held.list };
      },
    });
    await until(() => expect(page.textContent).toContain("0 of 2 checked"));

    press(rowOf(page, YOURS), '[role="checkbox"]');
    await until(() => expect(page.textContent).toContain("1 of 2 checked"));
    expect(rowOf(page, YOURS).querySelector('[aria-checked="true"]')).not.toBeNull();
    await until(() =>
      expect(rowOf(page, YOURS).querySelector('[role="checkbox"][tabindex="0"]')).not.toBeNull(),
    );

    press(rowOf(page, YOURS), '[role="checkbox"]');
    await until(() => expect(page.textContent).toContain("0 of 2 checked"));
    expect(sent.filter(({ request }) => request.startsWith("PUT")).map(({ body }) => body)).toEqual(
      [{ ticked: true }, { ticked: false }],
    );
  });

  it("keeps the statement unticked and says why when the tick is refused", async () => {
    const { page } = await blockOf(
      DONE_TASK,
      { list: listOf(YOURS) },
      { [`PUT ${LIST}/2/tick`]: () => ({ status: 409, body: { message: "Not Done." } }) },
    );
    await until(() => expect(page.textContent).toContain("0 of 1 checked"));

    press(rowOf(page, YOURS), '[role="checkbox"]');

    await until(() => expect(page.textContent).toContain("The tick wasn't saved"));
    expect(page.textContent).toContain("Not Done.");
    expect(rowOf(page, YOURS).querySelector('[aria-checked="false"]')).not.toBeNull();
  });

  it("opens a Bug Task from a statement, then links to it", async () => {
    const title = "The export runs on Windows";
    const held = { list: listOf(OUT_OF_REACH) };
    const { page, sent } = await blockOf(DONE_TASK, held, {
      [`POST ${LIST}/3/bug-task`]: () => {
        held.list = listOf({ ...OUT_OF_REACH, bugTask: { id: BUG_ID, title } });
        const bug: Task = { ...DONE_TASK, id: BUG_ID, title, kind: "bug", state: "backlog" };
        return { status: 201, body: bug };
      },
    });
    await until(() => expect(page.textContent).toContain("Open a Bug Task"));

    press(rowOf(page, OUT_OF_REACH), "button");

    await until(() => {
      const link = rowOf(page, OUT_OF_REACH).querySelector("a");
      expect(link?.getAttribute("href")).toBe(`/tasks/${BUG_ID}`);
      expect(link?.textContent).toBe(title);
    });
    expect(rowOf(page, OUT_OF_REACH).textContent).not.toContain("Open a Bug Task");
    expect(sent.filter(({ request }) => request.startsWith("POST"))).toHaveLength(1);
  });
});
