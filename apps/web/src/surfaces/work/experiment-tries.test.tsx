import type { Experiment, Thread } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { experimentEventInvalidations, experimentQueries } from "../../api/experiments.ts";
import { NO_TOKENS } from "../../shell/token-words.ts";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  heldAnswer,
  openPage,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { ExperimentPage } from "./experiment-page.tsx";
import {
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

function running(progress: Parameters<typeof aProgress>[0] = {}): Experiment {
  return anExperiment(1, {
    state: "running",
    tries: 10,
    start: aStart(),
    progress: aProgress(progress),
  });
}

function changesOf(path: string): Answers[string] {
  const file = { path, previousPath: null, lines: { added: 2, removed: 1 }, deleted: false };
  return () => ({ status: 200, body: { files: [file], diff: "", diffCut: false } });
}

function shown() {
  return (
    <PageHeadingProvider setPageHeading={() => undefined}>
      <ExperimentPage />
    </PageHeadingProvider>
  );
}

async function open(path: string, answers: Answers = {}) {
  const sent: Sent[] = stubService({
    "GET /api/projects": () => ({
      status: 200,
      body: [aProjectWithCommands("billing", "Billing", ["bench", "test"])],
    }),
    [`GET ${ONE}`]: () => ({ status: 200, body: running() }),
    [`GET ${ONE}/tries`]: () => ({ status: 200, body: { tries: threeTries() } }),
    ...Object.fromEntries(
      threeTries().flatMap((made) => [
        [`GET ${ONE}/tries/${made.number}`, () => ({ status: 200, body: tryDetail(made) })],
        [`GET ${ONE}/tries/${made.number}/changes?of=try`, changesOf("src/alone.ts")],
        [`GET ${ONE}/tries/${made.number}/changes?of=all`, changesOf("src/all.ts")],
      ]),
    ),
    ...answers,
  });
  const opened = await openPage(path, {
    "work/experiments/$experimentId": shown,
    "work/experiments/$experimentId/tries/$tryNumber": shown,
  });
  return { ...opened, sent };
}

function openTry(page: HTMLElement): Element | null {
  return page.querySelector("article");
}

function budgetWords(page: HTMLElement): string {
  return page.querySelector('section[aria-label="Budget"]')?.textContent ?? "";
}

function rows(page: HTMLElement): (string | null)[] {
  return [...page.querySelectorAll(".experiment-tries-list li")].map(
    ({ textContent }) => textContent,
  );
}

async function chooseTab(page: HTMLElement, name: string): Promise<void> {
  const tab = [...page.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    ({ textContent }) => textContent === name,
  );
  await act(async () => tab?.click());
}

async function press(name: string): Promise<void> {
  await until(() => expect(buttonNamed(document.body, name)).toBeDefined());
  await act(async () => buttonNamed(document.body, name)?.click());
}

function tabs(page: HTMLElement): (string | null)[] {
  return [...page.querySelectorAll('[role="tab"]')].map(({ textContent }) => textContent);
}

afterEach(closePage);

describe("the tries", () => {
  it("ranks them with the start at its own score, or lists them as they came", async () => {
    const { page } = await open(PAGE);
    await until(() => expect(openTry(page)?.getAttribute("aria-label")).toBe("Try 1"));
    expect(openTry(page)?.textContent).toContain("Best score");
    const start = "11 sThe start2 runs: 10 s, 11 s";
    const first = "Place 18.8 s−20%Cache the pricesTry 1Kept";
    const second = "Place 29.9 s−10%Sort the baskets firstTry 2: Didn't beat 8.8 s.Undone";
    const third = "Place 3–Quote in parallelTry 3: Exited with code 1.No score";
    expect(rows(page)).toEqual([first, second, start, third]);
    await chooseTab(page, "As they came");
    expect(rows(page)).toEqual([start, first, second, third]);
    expect(page.textContent).toContain("Try 1 is the best so far: Cache the prices.");
  });

  it.each([
    [3, "Gave way 3 times so far. No finished try was lost."],
    [1, "Gave way once so far. No finished try was lost."],
  ])("says in the Budget card that it gave way %i times", async (gaveWay, words) => {
    const { page } = await open(PAGE, {
      [`GET ${ONE}`]: () => ({ status: 200, body: { ...running(), gaveWay } }),
    });
    await until(() => expect(budgetWords(page)).toContain(words));
  });

  it("says nothing of giving way when it never did, or once it ended", async () => {
    const end = {
      at: "2026-11-10T12:00:00.000Z",
      result: "better-found",
      reason: "its budget is spent",
      agentsWords: null,
    } as const;
    let experiment: Experiment = running();
    const { page, queryClient } = await open(PAGE, {
      [`GET ${ONE}`]: () => ({ status: 200, body: experiment }),
    });
    await until(() => expect(budgetWords(page)).toContain("3 of 10"));
    expect(budgetWords(page)).not.toContain("Gave way");
    experiment = { ...running({ end }), state: "ended", gaveWay: 3 };
    await act(() => queryClient.invalidateQueries());
    await until(() => expect(budgetWords(page)).toContain("Scoring uses no tokens."));
    expect(budgetWords(page)).not.toContain("Gave way");
  });

  it("opens a try from its dot, with why it was undone and everything up to it", async () => {
    const { page, router } = await open(PAGE);
    await press("Try 2, 9.9 s, Undone");
    await until(() => expect(router.state.location.pathname).toBe(`${PAGE}/tries/2`));
    await until(() => expect(openTry(page)?.textContent).toContain("Didn't beat 8.8 s."));
    expect(openTry(page)?.textContent).toContain("Beside the start, 9.6 s stands at 9.9 s.");
    expect(openTry(page)?.textContent).toContain("Not run");
    await until(() => expect(openTry(page)?.textContent).toContain("src/alone.ts"));
    await press("Everything up to it, 2 tries");
    await until(() => expect(openTry(page)?.textContent).toContain("src/all.ts"));
  });

  it("keeps the try the user opened as others come in", async () => {
    let experiment = running();
    let tries = threeTries();
    const { page, queryClient } = await open(`${PAGE}/tries/2`, {
      [`GET ${ONE}`]: () => ({ status: 200, body: experiment }),
      [`GET ${ONE}/tries`]: () => ({ status: 200, body: { tries } }),
    });
    await until(() => expect(openTry(page)?.getAttribute("aria-label")).toBe("Try 2"));
    experiment = running({
      finished: [...aProgress().finished, { number: 4, result: "kept", standing: 7 }],
      best: { number: 4, change: "Skip empty baskets", standing: 7 },
    });
    tries = [...tries, aTry(4, { change: "Skip empty baskets", standing: 7 })];
    const event = { type: "experiment.changed", projectId: "billing", experimentId: eid(1) };
    const keys = experimentEventInvalidations["experiment.changed"](event as never);
    await act(async () => {
      for (const queryKey of keys) await queryClient.invalidateQueries({ queryKey });
    });
    await until(() => expect(page.textContent).toContain("Try 4 is the best so far"));
    expect(page.querySelectorAll(".experiment-tries-list li")).toHaveLength(5);
    expect(openTry(page)?.getAttribute("aria-label")).toBe("Try 2");
  });

  it("says when a try's output was removed", async () => {
    const { page } = await open(`${PAGE}/tries/1`, {
      [`GET ${ONE}/runs/${eid(61)}/output`]: () => ({
        status: 200,
        body: { output: "", removed: true },
      }),
    });
    await press("Output of bench");
    await until(() =>
      expect(page.textContent).toContain(
        "Its output was removed 30 days after the Experiment ended.",
      ),
    );
  });

  it("marks the line of the output its score was read from", async () => {
    const { page } = await open(`${PAGE}/tries/1`, {
      [`GET ${ONE}/runs/${eid(61)}/output`]: () => ({
        status: 200,
        body: { output: "underscore 1\nScore: 9.6s\nDone, no score", removed: false },
      }),
    });
    await press("Output of bench");
    await until(() => expect(page.querySelector("mark")?.textContent).toBe("Score: 9.6s"));
  });
});

it("shows the Agent's Thread, which nobody writes in", async () => {
  const thread: Thread = {
    id: eid(80),
    home: { kind: "experiment", experimentId: eid(1) },
    roleKey: "developer",
    title: null,
    state: "waiting",
    tokens: NO_TOKENS,
    context: {
      move: "resume",
      reason: "cache-warm",
      contextTokens: 1000,
      contextWindow: null,
      briefTokens: 100,
      cacheWarm: false,
      cacheWarmUntil: null,
      contextReported: true,
      alternatives: [],
      override: null,
    },
    startedAt: "2026-11-10T11:00:00.000Z",
    stageThread: false,
    stageContextLimits: null,
    consultation: null,
    startedByTool: null,
    changesAllowed: null,
    answered: null,
    lastMovedAt: null,
    deletionLock: null,
    skillCommands: [],
  };
  const { page } = await open(PAGE, {
    // The Experiment was read before its Thread opened.
    [`GET ${ONE}`]: () => ({ status: 200, body: running({ threadId: null }) }),
    [`GET ${ONE}/threads`]: () => ({ status: 200, body: [thread] }),
    [`GET /api/threads/${eid(80)}`]: () => ({ status: 200, body: thread }),
    [`GET /api/threads/${eid(80)}/messages`]: () => ({ status: 200, body: [] }),
  });
  await until(() => expect(page.querySelectorAll('[role="tab"]').length).toBeGreaterThan(2));
  await chooseTab(page, "Thread");
  await until(() => expect(page.querySelector(".message-list")).not.toBeNull());
  expect(page.textContent).toContain("Only The Office and Ada write here. It opens no Decision");
  expect(page.querySelector("textarea")).toBeNull();
});

describe("the first try", () => {
  const making = { number: 1, state: "making", startedAt: "2026-11-10T12:00:00.000Z" } as const;
  const none = { finished: [], best: null, nothingBetterInARow: 0 } as const;

  it("keeps what is open on the page as it begins", async () => {
    let experiment = running({ ...none, finished: [], threadId: null });
    const { page, queryClient } = await open(PAGE, {
      [`GET ${ONE}`]: () => ({ status: 200, body: experiment }),
      [`GET ${ONE}/tries`]: () => ({ status: 200, body: { tries: [] } }),
    });
    await press("Stop…");
    expect(tabs(page)).toEqual(["Set-up"]);
    experiment = running({ ...none, finished: [], threadId: null, running: making });
    await act(() =>
      queryClient.invalidateQueries({ queryKey: experimentQueries.one(eid(1)).queryKey }),
    );
    await until(() => expect(tabs(page)).toContain("Thread"));
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("stays on the page when the Experiment ended during it", async () => {
    const cutOff = aTry(1, {
      state: "not-finished",
      result: null,
      change: "",
      reason: "",
      score: null,
      best: null,
      standing: null,
      checks: [],
    });
    const { page } = await open(PAGE, {
      [`GET ${ONE}`]: () => ({
        status: 200,
        body: { ...running({ ...none, finished: [] }), state: "ended" },
      }),
      [`GET ${ONE}/tries`]: () => ({ status: 200, body: { tries: [cutOff] } }),
      [`GET ${ONE}/tries/1`]: () => ({ status: 200, body: { ...tryDetail(cutOff), runs: [] } }),
      [`GET ${ONE}/tries/1/changes?of=try`]: () => ({
        status: 200,
        body: { files: [], diff: "", diffCut: false },
      }),
    });
    await until(() => expect(openTry(page)?.getAttribute("aria-label")).toBe("Try 1"));
    expect(tabs(page)).toContain("Thread");
    await until(() =>
      expect(openTry(page)?.textContent).toContain("No change was finished, so none is kept."),
    );
  });
});

describe("Stop…", () => {
  const making = { number: 4, state: "making", startedAt: "2026-11-10T12:00:00.000Z" } as const;

  it.each([
    { way: "after-try", pick: "Stop after this try" },
    { way: "now", pick: "Stop now" },
  ])("sends $way for $pick", async ({ way, pick }) => {
    const { page, sent } = await open(PAGE, {
      [`GET ${ONE}`]: () => ({ status: 200, body: running({ running: making }) }),
      [`POST ${ONE}/stop`]: () => ({ status: 200, body: running({ stopAfterTry: true }) }),
    });
    await until(() => expect(page.textContent).toContain("Making try 4."));
    await press("Stop…");
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map(({ checked }) => checked)).toEqual([true, false]);
    const chosen = radios.find((radio) => radio.closest("label")?.textContent?.startsWith(pick));
    act(() => chosen?.click());
    await press("Stop the Experiment");
    await until(() =>
      expect(sent.find(({ request }) => request === `POST ${ONE}/stop`)?.body).toEqual({ way }),
    );
  });

  describe("before the first try", () => {
    const scoring = anExperiment(1, { state: "running", start: aStart({ scoredAt: null }) });
    const draft = anExperiment(1);
    let experiment: Experiment;

    async function openStopWindow(answers: Answers = {}) {
      experiment = scoring;
      const { page, queryClient } = await open(PAGE, {
        [`GET ${ONE}`]: () => ({ status: 200, body: experiment }),
        [`POST ${ONE}/start`]: () => {
          experiment = scoring;
          return { status: 200, body: scoring };
        },
        ...answers,
      });
      await press("Stop…");
      expect(document.querySelector('[role="dialog"]')).not.toBeNull();
      const readAsDraft = async (): Promise<void> => {
        experiment = draft;
        await act(() =>
          queryClient.invalidateQueries({ queryKey: experimentQueries.one(eid(1)).queryKey }),
        );
        await until(() => expect(buttonNamed(page, "Start")).toBeDefined());
        expect(document.querySelector('[role="dialog"]')).toBeNull();
      };
      const startAgain = async (): Promise<void> => {
        await press("Start");
        await until(() => expect(buttonNamed(page, "Stop…")).toBeDefined());
      };
      return { readAsDraft, startAgain };
    }

    it("says it stopped when that is read before the stop is answered", async () => {
      const stopped = heldAnswer();
      const { readAsDraft, startAgain } = await openStopWindow({
        [`POST ${ONE}/stop`]: () => stopped.promise,
      });
      await press("Stop the Experiment");
      await readAsDraft();
      stopped.resolve({ status: 200, body: draft });
      await until(() => expect(document.body.textContent).toContain("Experiment 1 stopped."));
      await startAgain();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it("doesn't open by itself at the next start, once its start ended behind it", async () => {
      const { readAsDraft, startAgain } = await openStopWindow();
      await readAsDraft();
      await startAgain();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    });
  });

  it("only asks to confirm between two tries", async () => {
    await open(PAGE);
    await press("Stop…");
    expect(document.querySelector('[role="dialog"] input')).toBeNull();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "The 3 finished tries stay.",
    );
  });
});

it("says how it ended, in the Agent's words too, and offers its set-up", async () => {
  const { page } = await open(PAGE, {
    [`GET ${ONE}`]: () => ({
      status: 200,
      body: {
        ...running({
          end: {
            at: "2026-11-10T13:00:00.000Z",
            result: "better-found",
            reason: "the Agent had no idea left",
            agentsWords: "What is left would change the prices.",
          },
        }),
        state: "ended",
      },
    }),
  });
  await until(() =>
    expect(page.textContent).toContain("Ended after 3 tries: the Agent had no idea left."),
  );
  expect(page.textContent).toContain("“What is left would change the prices.”");
  expect(page.querySelector(".experiment-head-title")?.textContent).toContain("Better found");
  expect(buttonNamed(page, "Copy the set-up")).toBeDefined();
  expect(buttonNamed(page, "Stop…")).toBeUndefined();
});
