import type { Experiment, ExperimentFinalCheckAnswer } from "@the-office/contracts";
import { act } from "react";
import { afterEach, expect, it } from "vitest";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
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
  eid,
  threeTries,
  tryDetail,
} from "./experiment.fixtures.ts";

const ONE = `/api/experiments/${eid(1)}`;
const END = {
  at: "2026-11-10T13:00:00.000Z",
  result: "better-found",
  reason: "its budget is spent",
  agentsWords: null,
} as const;

function ended(result: "better-found" | "stopped" = "better-found"): Experiment {
  return anExperiment(1, {
    state: "ended",
    hasFinalCheck: true,
    start: aStart(),
    progress: aProgress({ end: { ...END, result } }),
  });
}

function shown() {
  return (
    <PageHeadingProvider setPageHeading={() => undefined}>
      <ExperimentPage />
    </PageHeadingProvider>
  );
}

async function open(
  experiment: Experiment,
  finalCheck: Partial<ExperimentFinalCheckAnswer>,
  answers: Answers = {},
) {
  const answer = aFinalCheckAnswer({ finalCheck: aFinalCheck(), ...finalCheck });
  const sent = stubService({
    "GET /api/projects": () => ({
      status: 200,
      body: [aProjectWithCommands("billing", "Billing", ["bench", "test"])],
    }),
    [`GET ${ONE}`]: () => ({ status: 200, body: experiment }),
    [`GET ${ONE}/final-check`]: () => ({ status: 200, body: answer }),
    [`GET ${ONE}/tries`]: () => ({
      status: 200,
      body: { tries: experiment.progress ? threeTries() : [] },
    }),
    [`GET ${ONE}/tries/1`]: () => ({
      status: 200,
      body: tryDetail(threeTries()[0] as ReturnType<typeof threeTries>[number]),
    }),
    [`GET ${ONE}/tries/1/changes?of=try`]: () => ({
      status: 200,
      body: { files: [], diff: "", diffCut: false },
    }),
    ...answers,
  });
  const { page } = await openPage(`/work/experiments/${eid(1)}`, {
    "work/experiments/$experimentId": shown,
  });
  return { page, sent };
}

function card(page: HTMLElement): string {
  return page.querySelector('section[data-private][aria-label="Final check"]')?.textContent ?? "";
}

async function press(name: string): Promise<void> {
  await until(() => expect(buttonNamed(document.body, name)).toBeDefined());
  await act(async () => buttonNamed(document.body, name)?.click());
}

afterEach(closePage);

it("shows which tries hold up, on the card, the ranking and the open try, all private", async () => {
  const atEnd = [
    aFinalRun(null, { score: { value: 20, unit: "s" } }),
    aFinalRun(1, { score: { value: 23.5, unit: "s" }, holdsUp: false }),
  ];
  const { page } = await open(ended(), { atEnd });
  await until(() => expect(card(page)).toContain("Try 1scored 8.8 s23.5 sDoesn't hold up"));
  expect(card(page)).toContain("Try 1 scored best, but does no better than the start");
  const row = page.querySelector("a.experiment-try-row");
  expect(row?.textContent).toContain("Final check 23.5 sDoesn't hold up");
  expect(page.querySelector("article")?.textContent).toContain("the start has 20 s");
  expect(buttonNamed(page, "Make a Task from try 1")).toBeDefined();
  for (const secret of page.querySelectorAll("[data-private]")) secret.remove();
  expect(page.textContent).not.toMatch(/23\.5|20 s|hold up|hidden\.ts|Make a Task from try/);
});

it("says how far it is once the tries are over", async () => {
  const experiment = anExperiment(1, {
    state: "running",
    hasFinalCheck: true,
    start: aStart(),
    progress: aProgress({ inFinalCheck: true }),
  });
  const running = { state: "running", endedAt: null, score: null, holdsUp: null } as const;
  const atEnd = [
    aFinalRun(null),
    aFinalRun(3),
    aFinalRun(2, running),
    aFinalRun(1, { ...running, state: "to-come", startedAt: null }),
  ];
  const { page } = await open(experiment, { atEnd });
  await until(() =>
    expect(page.textContent).toContain("Running the final check on try 2, the 2nd of 3."),
  );
  expect(card(page)).toContain("Running…");
  expect(card(page)).toContain("Next");
});

it("runs one that wasn't run, after its command is corrected", async () => {
  const { page, sent } = await open(
    ended("stopped"),
    { canRun: true },
    {
      [`PUT ${ONE}/final-check`]: () => ({ status: 200, body: aFinalCheckAnswer() }),
      [`POST ${ONE}/final-check/run`]: () => ({ status: 200, body: aFinalCheckAnswer() }),
    },
  );
  await until(() =>
    expect(card(page)).toContain("Not run, as you stopped the Experiment at once."),
  );
  await press("Change…");
  await press("Save");
  await until(() =>
    expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual(aFinalCheck()),
  );
  await press("Run the final check");
  await until(() =>
    expect(sent.map(({ request }) => request)).toContain(`POST ${ONE}/final-check/run`),
  );
});

it("stops one a user asked for", async () => {
  const { page, sent } = await open(
    ended(),
    { isAskedFor: true },
    {
      [`POST ${ONE}/final-check/stop`]: () => ({ status: 200, body: aFinalCheckAnswer() }),
    },
  );
  await until(() => expect(card(page)).toContain("It waits for its turn"));
  await press("Stop");
  await until(() =>
    expect(sent.map(({ request }) => request)).toContain(`POST ${ONE}/final-check/stop`),
  );
});

it("says in the card alone why it kept the start from going through", async () => {
  const reason = "its final check didn't run through.";
  const experiment = anExperiment(1, {
    hasFinalCheck: true,
    start: aStart({ failure: { reason, runId: null, labelNotFound: null } }),
  });
  const failure = {
    reason: "Exited with code 3.",
    commandLine: "node hidden.ts",
    labelNotFound: null,
  };
  const atStart = aFinalRun(null, { state: "failed", score: null, failure });
  const { page } = await open(
    experiment,
    { atStart },
    {
      [`GET ${ONE}/final-check/runs/${eid(70)}/output`]: () => ({
        status: 200,
        body: { output: "no such folder", removed: false },
      }),
    },
  );
  await until(() => expect(page.textContent).toContain(`Couldn't start: ${reason}`));
  expect(card(page)).toContain("Exited with code 3.node hidden.ts");
  await press("Show the output of the final check on the start");
  await until(() => expect(card(page)).toContain("no such folder"));
});
