import type { Experiment } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  typed,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { PROJECT_FILTER_STORAGE_KEY } from "../../shell/project-filter/project-filter-store.ts";
import { ExperimentPage } from "./experiment-page.tsx";
import {
  aFinalCheck,
  aFinalCheckAnswer,
  anExperiment,
  aProjectWithCommands,
  aProgress,
  aRun,
  aStart,
  eid,
} from "./experiment.fixtures.ts";
import { ExperimentsPage } from "./experiments-page.tsx";

const PROJECTS = [
  aProjectWithCommands("billing", "Billing", ["bench", "test"]),
  aProjectWithCommands("search", "Search", ["test"]),
];
const ONE = `/api/experiments/${eid(1)}`;
const FINAL_CHECK = `${ONE}/final-check`;

let sent: Sent[] = [];

async function open(path: string, answers: Answers): Promise<HTMLElement> {
  sent = stubService({
    "GET /api/projects": () => ({ status: 200, body: PROJECTS }),
    [`GET ${FINAL_CHECK}`]: () => ({ status: 200, body: aFinalCheckAnswer() }),
    ...answers,
  });
  const { page } = await openPage(path, {
    "work/experiments": ExperimentsPage,
    "work/experiments/$experimentId": () => (
      <PageHeadingProvider setPageHeading={() => undefined}>
        <ExperimentPage />
      </PageHeadingProvider>
    ),
  });
  return page;
}

function listed(experiments: readonly Experiment[]): Answers {
  return { "GET /api/experiments": () => ({ status: 200, body: { experiments } }) };
}

function shown(experiment: Experiment): Answers {
  return { [`GET ${ONE}`]: () => ({ status: 200, body: experiment }) };
}

function ended(n: number, at: string, fields: Parameters<typeof aProgress>[0]): Experiment {
  return anExperiment(n, {
    state: "ended",
    tries: 24,
    start: aStart(),
    progress: aProgress({
      end: { at, result: "better-found", reason: "its budget is spent", agentsWords: null },
      ...fields,
    }),
  });
}

/** The Project filter as this browser keeps it; null for every Project. */
function filterTo(projectIds: readonly string[] | null): void {
  if (projectIds) localStorage.setItem(PROJECT_FILTER_STORAGE_KEY, JSON.stringify(projectIds));
  else localStorage.removeItem(PROJECT_FILTER_STORAGE_KEY);
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
  });
}

function bodiesOf(request: string): unknown[] {
  return sent.filter((each) => each.request === request).map(({ body }) => body);
}

async function press(name: string): Promise<void> {
  await until(() => expect(buttonNamed(document.body, name)).toBeDefined());
  await act(async () => buttonNamed(document.body, name)?.click());
}

function refused(reasons: readonly string[], problems: readonly unknown[] = []) {
  return { status: 422, body: { statusCode: 422, message: reasons.join(" "), reasons, problems } };
}

/** New Experiment in Billing, the one Project the filter shows. */
async function openNew(answers: Answers): Promise<void> {
  await open("/work/experiments", { ...listed([]), ...answers });
  filterTo(["billing"]);
  await press("New Experiment");
  await until(() => expect(buttonNamed(document.body, "Save as Draft")).toBeDefined());
}

afterEach(() => {
  filterTo(null);
  closePage();
});

describe("the list", () => {
  it("shows the Drafts in the service's order, each linked to its page", async () => {
    const page = await open("/work/experiments", listed([anExperiment(2), anExperiment(1)]));
    await until(() =>
      expect(
        [...page.querySelectorAll("article a")].map((link) => link.getAttribute("href")),
      ).toEqual([`/work/experiments/${eid(2)}`, `/work/experiments/${eid(1)}`]),
    );
    expect(page.querySelector("h3")?.textContent).toBe("Drafts 2");
  });

  it("lists those going on apart, the one started first on top, each with what it does", async () => {
    const page = await open(
      "/work/experiments",
      listed([
        anExperiment(3, {
          state: "held",
          heldBy: "Waiting for Experiment 2, which started first",
          start: aStart({ startedAt: "2026-11-10T11:00:00.000Z", scoredAt: null, runs: [] }),
        }),
        anExperiment(2, {
          state: "running",
          start: aStart({ scoredAt: null, runs: [aRun(2, { runs: 3, state: "running" })] }),
        }),
        anExperiment(1, {
          start: aStart({
            failure: { reason: "Exited with code 1.", runId: null, labelNotFound: null },
          }),
        }),
      ]),
    );
    await until(() => expect(page.querySelectorAll("article")).toHaveLength(3));
    expect([...page.querySelectorAll("h3")].map(({ textContent }) => textContent)).toEqual([
      "Going on 2",
      "Drafts 1",
    ]);
    const rows = [...page.querySelectorAll("article")].map(({ textContent }) => textContent);
    expect(rows[0]).toContain("Scoring the start, run 2 of 3");
    expect(rows[1]).toContain("Waiting for Experiment 2, which started first");
    expect(rows[2]).toContain("Couldn't start: Exited with code 1.");
  });

  it("lists the Ended ones with their result, the last one on top, and what the tries came to", async () => {
    const page = await open(
      "/work/experiments",
      listed([
        ended(1, "2026-11-10T12:00:00.000Z", { best: null }),
        ended(2, "2026-11-11T12:00:00.000Z", {}),
      ]),
    );
    await until(() => expect(page.querySelector("h3")?.textContent).toBe("Ended 2"));
    const [last, first] = [...page.querySelectorAll("article")].map((row) => row.textContent);
    expect(last).toContain("Experiment 2Better found");
    expect(last).toContain("11 s → 8.8 s−20%3 of 24 tries1.1M tokens");
    expect(first).toContain("11 snothing better");
  });

  it("says there is none yet", async () => {
    const page = await open("/work/experiments", listed([]));
    await until(() => expect(page.textContent).toContain("No Experiments yet"));
    expect(buttonNamed(page, "New Experiment")).toBeDefined();
  });

  it("leaves out those of the Projects the filter hides, and says so", async () => {
    const page = await open("/work/experiments", listed([anExperiment(1)]));
    filterTo(["search"]);
    await until(() => expect(page.textContent).toContain("No Experiment in the Projects shown."));
    expect(page.querySelector("article")).toBeNull();
    expect(page.textContent).toContain("1 more Experiment in other Projects");
  });
});

describe("an Experiment's page", () => {
  it("lists what it needs before it can start", async () => {
    const page = await open(
      `/work/experiments/${eid(1)}`,
      shown(anExperiment(1, { cannotStart: [{ field: "goal", reason: "It has no goal." }] })),
    );
    await until(() => expect(page.textContent).toContain("Before it can start:It has no goal."));
  });

  it("starts a Draft, and shows why when the service refuses it", async () => {
    const reason = "The fire alarm is on: start it after the all clear.";
    await open(`/work/experiments/${eid(1)}`, {
      ...shown(anExperiment(1)),
      [`POST ${ONE}/start`]: () => refused([reason]),
    });
    await press("Start");
    await until(() => expect(document.body.textContent).toContain("wasn't started"));
    expect(document.body.textContent).toContain(reason);
  });

  it("shows the starting score with every run, the checks and a run's output", async () => {
    const page = await open(`/work/experiments/${eid(1)}`, {
      ...shown(anExperiment(1, { state: "running", start: aStart() })),
      [`GET ${ONE}/runs/${eid(52)}/output`]: () => ({
        status: 200,
        body: { output: "score: 11s", removed: false },
      }),
    });
    await until(() => expect(page.textContent).toContain("Varying: its runs differed by 18%"));
    const lines = [...page.querySelectorAll('[aria-label="Runs of the start"] li')];
    expect(lines.map((line) => line.querySelector("b")?.textContent)).toEqual(["10 s", "11 s"]);
    expect(page.querySelector('[aria-label="Checks at the start"]')?.textContent).toContain(
      "test must passPassed",
    );
    expect(buttonNamed(page, "Change the set-up")).toBeUndefined();
    await press("Show the output of bench, run 2");
    await until(() => expect(page.querySelector("pre")?.textContent).toBe("score: 11s"));
  });

  it("calls the score neither steady nor varying from one run alone", async () => {
    const page = await open(`/work/experiments/${eid(1)}`, {
      ...shown(
        anExperiment(1, {
          state: "running",
          start: aStart({
            scoredAt: null,
            score: { value: 10, unit: "s", spread: 0, varying: false },
            runs: [aRun(1), aRun(2, { state: "to-come", readings: [] })],
          }),
        }),
      ),
    });
    await until(() => expect(page.textContent).toContain("The score of the runs so far."));
    expect(page.textContent).not.toContain("Steady");
  });

  it("says why it couldn't start, with the command's output, and offers to change the label", async () => {
    const run = aRun(1, { state: "failed", readings: [] });
    const page = await open(`/work/experiments/${eid(1)}`, {
      ...shown(
        anExperiment(1, {
          start: aStart({
            scoredAt: null,
            score: null,
            runs: [run],
            failure: {
              reason: "Printed no line with “score” and a number.",
              runId: run.id,
              labelNotFound: "score",
            },
          }),
        }),
      ),
      [`GET ${ONE}/runs/${run.id}/output`]: () => ({
        status: 200,
        body: { output: "Time  61s", removed: false },
      }),
    });
    await until(() => expect(page.querySelector("pre")?.textContent).toBe("Time  61s"));
    expect(page.textContent).toContain(
      "Couldn't start: Printed no line with “score” and a number.",
    );
    expect(page.textContent).toContain("npm run bench, exited with 0");
    await press("Change the label");
    await until(() => expect(buttonNamed(document.body, "Save and start")).toBeDefined());
  });

  it("asks before it stops one that is going on", async () => {
    await open(`/work/experiments/${eid(1)}`, {
      ...shown(anExperiment(1, { state: "held", heldBy: "Held by the fire alarm" })),
      [`POST ${ONE}/stop`]: () => ({ status: 200, body: anExperiment(1) }),
    });
    await until(() => expect(document.body.textContent).toContain("Held by the fire alarm."));
    await press("Stop…");
    expect(bodiesOf(`POST ${ONE}/stop`)).toHaveLength(0);
    await press("Stop the Experiment");
    await until(() => expect(document.body.textContent).toContain("Experiment 1 stopped."));
  });

  it("offers to go on past the cap once only while its usage cap holds it", async () => {
    let experiment = anExperiment(1, {
      state: "held",
      heldBy: "Usage cap (50% of the 5-hour window)",
      heldFor: "usage-cap",
    });
    const reason = "No usage cap holds it now.";
    let refusals = 1;
    const page = await open(`/work/experiments/${eid(1)}`, {
      [`GET ${ONE}`]: () => ({ status: 200, body: experiment }),
      [`POST ${ONE}/past-usage-cap`]: () => {
        if (refusals-- > 0) return refused([reason]);
        experiment = anExperiment(1, {
          state: "held",
          heldBy: "Gave way to Faster quotes",
          heldFor: "gave-way",
        });
        return { status: 200, body: experiment };
      },
    });
    await press("Go on past the cap once");
    await until(() => expect(page.textContent).toContain(reason));

    await press("Go on past the cap once");
    await until(() => expect(page.textContent).toContain("Gave way to Faster quotes."));
    expect(buttonNamed(page, "Go on past the cap once")).toBeUndefined();
    expect(buttonNamed(page, "Stop…")).toBeDefined();
  });

  it("shows the final check only where a shared tab hides it", async () => {
    const page = await open(`/work/experiments/${eid(1)}`, {
      ...shown(anExperiment(1, { hasFinalCheck: true })),
      [`GET ${FINAL_CHECK}`]: () => ({
        status: 200,
        body: aFinalCheckAnswer({ finalCheck: aFinalCheck({ dataFolder: "/srv/hidden" }) }),
      }),
    });
    await until(() => expect(page.textContent).toContain("node hidden.ts"));
    for (const hidden of page.querySelectorAll("[data-private]")) hidden.remove();
    expect(page.textContent).not.toContain("node hidden.ts");
    expect(page.textContent).not.toContain("/srv/hidden");
  });

  it("says so when it was removed", async () => {
    const page = await open(`/work/experiments/${eid(1)}`, {
      [`GET ${ONE}`]: () => ({ status: 404, body: { message: "That Experiment was removed." } }),
    });
    await until(() => expect(page.textContent).toContain("That Experiment was removed."));
    expect(page.querySelector('a[href="/work/experiments"]')).not.toBeNull();
  });
});

describe("the set-up window", () => {
  const CREATE = "POST /api/projects/billing/experiments";

  it("shows the service's reasons, at their fields too, and keeps what is written", async () => {
    const reason = "An Experiment needs a title.";
    await openNew({ [CREATE]: () => refused([reason], [{ field: "title", reason }]) });
    typed(document.body, "Goal", "Quote faster");
    await press("Save as Draft");
    await until(() => expect(document.body.textContent).toContain("The Experiment wasn't saved"));
    expect(document.body.textContent?.split(reason)).toHaveLength(3);
    expect(document.querySelector("textarea")?.value).toBe("Quote faster");
  });

  it("leaves the person to the service while none was chosen", async () => {
    await openNew({
      [CREATE]: () => ({ status: 201, body: anExperiment(1) }),
      ...shown(anExperiment(1)),
    });
    typed(document.body, "Title", "Faster quotes");
    await press("Save as Draft");
    await until(() => expect(document.body.textContent).toContain("Saved as a Draft."));
    const [body] = bodiesOf(CREATE);
    expect(body).toMatchObject({ title: "Faster quotes", tries: 20 });
    expect(body).not.toHaveProperty("roleKey");
    expect(bodiesOf(`PUT ${FINAL_CHECK}`)).toEqual([]);
  });

  it("goes on from the saved Draft when only its final check is refused", async () => {
    const reason = "The data folder can't be inside the repository.";
    let refusals = 1;
    await openNew({
      [CREATE]: () => ({ status: 201, body: anExperiment(1) }),
      ...shown(anExperiment(1)),
      [`PUT ${FINAL_CHECK}`]: (finalCheck) =>
        refusals-- > 0
          ? refused([reason])
          : { status: 200, body: { ...aFinalCheckAnswer(), finalCheck } },
    });
    typed(document.body, "Title", "Faster quotes");
    const switchOn = document.querySelector<HTMLElement>(
      '[aria-label="Check the best tries at the end"] [role="switch"]',
    );
    act(() => switchOn?.click());
    typed(document.body, "Command line", "node hidden.ts");
    await press("Save as Draft");
    await until(() => expect(document.body.textContent).toContain(reason));
    const alert = [...document.querySelectorAll("li")].find((item) => item.textContent === reason);
    expect(alert?.closest("[data-private]")).not.toBeNull();

    await press("Save as Draft");
    await until(() => expect(document.body.textContent).toContain("Saved as a Draft."));
    expect(bodiesOf(CREATE)).toHaveLength(1);
    expect(bodiesOf(`PUT ${ONE}`)).toEqual([]);
    expect(bodiesOf(`PUT ${FINAL_CHECK}`)).toHaveLength(2);
    expect(JSON.stringify(bodiesOf(CREATE))).not.toContain("hidden.ts");
  });

  it("sends only what changed of a Draft", async () => {
    await open(`/work/experiments/${eid(1)}`, {
      ...shown(anExperiment(1)),
      [`PUT ${ONE}`]: () => ({ status: 200, body: anExperiment(1, { tries: 30 }) }),
    });
    await press("Change the set-up");
    await until(() => expect(buttonNamed(document.body, "Save as Draft")).toBeDefined());
    typed(document.body, "Tries", "30");
    await press("Save as Draft");
    await until(() => expect(bodiesOf(`PUT ${ONE}`)).toEqual([{ tries: 30 }]));
  });

  it("saves and starts, and goes on from the saved Draft when the start is refused", async () => {
    const reason = "An Experiment needs a goal.";
    let refusals = 1;
    await openNew({
      [CREATE]: () => ({ status: 201, body: anExperiment(1) }),
      ...shown(anExperiment(1)),
      [`POST ${ONE}/start`]: () =>
        refusals-- > 0
          ? refused([reason], [{ field: "goal", reason }])
          : { status: 200, body: anExperiment(1, { state: "held" }) },
    });
    typed(document.body, "Title", "Faster quotes");
    await press("Save and start");
    await until(() => expect(document.body.textContent).toContain("wasn't started"));
    expect(document.body.textContent?.split(reason)).toHaveLength(3);

    await press("Save and start");
    await until(() => expect(document.body.textContent).toContain("Started. The start is scored"));
    expect(bodiesOf(CREATE)).toHaveLength(1);
    expect(bodiesOf(`PUT ${ONE}`)).toEqual([]);
  });
});
