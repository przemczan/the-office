import type {
  Experiment,
  ExperimentFinalCheckAnswer,
  ExperimentTry,
  ExperimentTryTaskDraft,
} from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { experimentQueries } from "../../api/experiments.ts";
import { workEventInvalidations } from "../../api/work.ts";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  typed,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { ExperimentPage } from "./experiment-page.tsx";
import {
  aFinalCheck,
  aFinalCheckAnswer,
  aFinalRun,
  anExperiment,
  aProgress,
  aProjectWithCommands,
  aStart,
  aTry,
  eid,
  threeTries,
  tryDetail,
} from "./experiment.fixtures.ts";

const ONE = `/api/experiments/${eid(1)}`;
const PAGE = `/work/experiments/${eid(1)}`;
const TASK = { id: eid(90), title: "Cache the prices", state: "backlog" } as const;
const FROM_TRY_1 = "Make a Task from try 1";

const ENDED: Experiment = anExperiment(1, {
  state: "ended",
  start: aStart(),
  progress: aProgress({
    end: {
      at: "2026-11-10T13:00:00.000Z",
      result: "better-found",
      reason: "its budget is spent",
      agentsWords: null,
    },
  }),
});

function aDraft(fields: Partial<ExperimentTryTaskDraft> = {}): ExperimentTryTaskDraft {
  return {
    title: "Cache the prices",
    description: "Quote a basket faster.",
    baseBranch: "main",
    newCommits: 0,
    conflictedFiles: [],
    whyUndone: null,
    keptBefore: 0,
    ...fields,
  };
}

function shown() {
  return (
    <PageHeadingProvider setPageHeading={() => undefined}>
      <ExperimentPage />
    </PageHeadingProvider>
  );
}

/** The page over tries the test may change, as a Task is made from one or moves. */
async function open({
  path = PAGE,
  tries = threeTries(),
  experiment = ENDED,
  answers = {},
}: {
  readonly path?: string;
  readonly tries?: ExperimentTry[];
  readonly experiment?: Experiment;
  readonly answers?: Answers;
} = {}) {
  const sent = stubService({
    "GET /api/projects": () => ({
      status: 200,
      body: [aProjectWithCommands("billing", "Billing", ["bench", "test"])],
    }),
    [`GET ${ONE}`]: () => ({ status: 200, body: experiment }),
    [`GET ${ONE}/tries`]: () => ({ status: 200, body: { tries } }),
    ...Object.fromEntries(
      tries.flatMap(({ number }, index) => [
        [
          `GET ${ONE}/tries/${number}`,
          () => ({ status: 200, body: tryDetail(tries[index] as ExperimentTry) }),
        ],
        [
          `GET ${ONE}/tries/${number}/changes?of=try`,
          () => ({ status: 200, body: { files: [], diff: "", diffCut: false } }),
        ],
        [`GET ${ONE}/tries/${number}/task-draft`, () => ({ status: 200, body: aDraft() })],
      ]),
    ),
    ...answers,
  });
  const opened = await openPage(path, {
    "work/experiments/$experimentId": shown,
    "work/experiments/$experimentId/tries/$tryNumber": shown,
  });
  return { ...opened, sent, tries };
}

async function press(name: string): Promise<void> {
  await until(() => expect(buttonNamed(document.body, name)).toBeDefined());
  await act(async () => buttonNamed(document.body, name)?.click());
}

function windowWords(): string {
  return document.querySelector('[role="dialog"]')?.textContent ?? "";
}

function openTry(page: HTMLElement): HTMLElement {
  return page.querySelector("article") as HTMLElement;
}

afterEach(closePage);

describe("Make a Task", () => {
  it("makes it from the winning try, in the words filled in, and shows it on the try", async () => {
    const tries = threeTries();
    const { page, sent } = await open({
      tries,
      answers: {
        [`POST ${ONE}/tries/1/task`]: () => {
          tries[0] = aTry(1, { task: TASK });
          return { status: 201, body: TASK };
        },
      },
    });
    await press(FROM_TRY_1);
    expect(buttonNamed(page, FROM_TRY_1)?.closest("[data-private]")).toBeNull();
    await until(() => expect(windowWords()).toContain("It goes to Backlog of Billing"));
    expect(document.querySelector('[role="dialog"] [role="status"]')).toBeNull();
    await press("Make the Task");
    await until(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(sent.find(({ request }) => request === `POST ${ONE}/tries/1/task`)?.body).toEqual({
      title: "Cache the prices",
      description: "Quote a basket faster.",
    });
    expect(document.body.textContent).toContain(
      "Task made in Backlog, with the change on its branch.",
    );
    const link = openTry(page).querySelector(`a[href="/tasks/${TASK.id}"]`);
    expect(link?.parentElement?.textContent).toContain("Backlog");
    expect(buttonNamed(page, "Make a Task")).toBeUndefined();
    expect(buttonNamed(page, FROM_TRY_1)).toBeUndefined();
  });

  it.each<[string, Partial<ExperimentTryTaskDraft>, string]>([
    [
      "the base branch moved on",
      { newCommits: 34, keptBefore: 2 },
      "main has 34 new commits sinceThe change still fits. Its score was measured without them.",
    ],
    [
      "the change no longer fits",
      { newCommits: 3, conflictedFiles: ["src/a.ts", "src/b.ts"] },
      "The change no longer fits: 2 files conflictsrc/a.tssrc/b.tsChanged on main since.",
    ],
    [
      "the try was undone",
      { whyUndone: "Didn't beat 8.8 s" },
      "This try was undoneDidn't beat 8.8 s. The Task holds the change all the same.",
    ],
  ])("says first that %s", async (_, fields, words) => {
    await open({
      path: `${PAGE}/tries/2`,
      answers: {
        [`GET ${ONE}/tries/2/task-draft`]: () => ({ status: 200, body: aDraft(fields) }),
      },
    });
    await press("Make a Task");
    await until(() => expect(windowWords()).toContain(words));
    expect(windowWords().includes("new commits since")).toBe(words.includes("new commits since"));
    expect(windowWords().includes("the 2 kept before it included")).toBe(fields.keptBefore === 2);
  });

  it("keeps its try and what was typed as a better try opens behind it", async () => {
    const tries = threeTries();
    const better = aTry(4, { change: "Skip empty baskets", standing: 7 });
    const { page, queryClient } = await open({
      tries,
      experiment: { ...ENDED, state: "running", progress: aProgress() },
      answers: { [`GET ${ONE}/tries/4`]: () => ({ status: 200, body: tryDetail(better) }) },
    });
    await press("Make a Task");
    await until(() => expect(windowWords()).toContain("It goes to Backlog of Billing"));
    typed(document.body, "Title", "Cache every price");
    tries.push(better);
    await act(() =>
      queryClient.invalidateQueries({ queryKey: experimentQueries.tries(eid(1)).queryKey }),
    );
    await until(() => expect(openTry(page).getAttribute("aria-label")).toBe("Try 4"));
    expect(windowWords()).toContain("Make a Task from try 1");
    const title = document.querySelector<HTMLInputElement>('[role="dialog"] input');
    expect(title?.value).toBe("Cache every price");
  });

  it("stays open with why it was refused", async () => {
    const reason = "Try 1 has a Task already.";
    await open({
      answers: {
        [`POST ${ONE}/tries/1/task`]: () => ({
          status: 422,
          body: { message: reason, reasons: [reason], fields: [] },
        }),
      },
    });
    await press(FROM_TRY_1);
    await press("Make the Task");
    await until(() => expect(windowWords()).toContain(`The Task wasn't made${reason}`));
    expect(buttonNamed(document.body, "Make the Task")).toBeDefined();
  });
});

describe("the try's Task", () => {
  it("is read again as it moves, and another can be made once it is Dropped", async () => {
    const tries = [aTry(1, { task: TASK })];
    const { page, queryClient } = await open({ tries });
    await until(() => expect(openTry(page).textContent).toContain("Its Task: Cache the prices"));
    expect(buttonNamed(page, FROM_TRY_1)).toBeUndefined();
    tries[0] = aTry(1, { task: { ...TASK, state: "dropped" } });
    const keys = workEventInvalidations["task.state-changed"]({
      type: "task.state-changed",
    } as never);
    await act(async () => {
      for (const queryKey of keys) await queryClient.invalidateQueries({ queryKey });
    });
    await until(() => expect(openTry(page).textContent).toContain("Dropped"));
    expect(buttonNamed(page, "Make a Task")).toBeDefined();
    expect(buttonNamed(page, FROM_TRY_1)).toBeDefined();
  });

  it("isn't offered for a try with no score, nor by the next step while the tries go on", async () => {
    const { page } = await open({
      path: `${PAGE}/tries/3`,
      experiment: { ...ENDED, state: "running", progress: aProgress() },
    });
    await until(() => expect(openTry(page).textContent).toContain("No score, so undone"));
    expect(buttonNamed(page, "Make a Task")).toBeUndefined();
    expect(buttonNamed(page, FROM_TRY_1)).toBeUndefined();
  });

  it("is offered from the best try that holds up", async () => {
    const answer: ExperimentFinalCheckAnswer = aFinalCheckAnswer({
      finalCheck: aFinalCheck(),
      atEnd: [aFinalRun(1, { holdsUp: false }), aFinalRun(4)],
    });
    const { page } = await open({
      tries: [...threeTries(), aTry(4, { change: "Skip empty baskets", standing: 9 })],
      experiment: { ...ENDED, hasFinalCheck: true },
      answers: { [`GET ${ONE}/final-check`]: () => ({ status: 200, body: answer }) },
    });
    await until(() => expect(buttonNamed(page, "Make a Task from try 4")).toBeDefined());
    expect(openTry(page).getAttribute("aria-label")).toBe("Try 4");
  });
});
