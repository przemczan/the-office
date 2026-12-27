import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  experimentSchema,
  projectSchema,
  type Experiment,
  type NewProject,
  type Project,
} from "@the-office/contracts";
import {
  commitFiles,
  createTemporaryRepository,
  type TemporaryRepository,
} from "./temporary-repository.ts";
import { experimentWorktreePath } from "./office-data.ts";
import { screenshotScenario } from "./task-screenshots.ts";

// Work › Experiments (docs/spec/screens/experiments.md): a Draft set up in its window, what can't
// work refused, its final check, and the Draft changed, found again, copied and removed; then ones
// started, The Office running their commands for real. The tries' sessions replay the scripts of
// sessions.jsonl whose Brief holds "Scored quotes"; a script's edits aren't made, so the test makes
// each try's change in the Experiment's worktree and then lets the script finish the try.

let repository: TemporaryRepository;

test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
  await commitFiles(repository, {
    "src/pricing/quote.ts": "export const quote = 1;\n",
    "src/pricing/rules/discount.ts": "export const discount = 2;\n",
    "bench/measure.ts": "console.log('score: 12.5');\n",
  });
});

test.afterAll(async () => {
  await repository.remove();
});

async function addedProject(
  page: Page,
  commandLines: Readonly<Record<"install" | "bench" | "test", string>> = {
    install: "npm ci",
    bench: "node bench/measure.ts",
    test: "npm test",
  },
): Promise<Project> {
  const newProject: NewProject = {
    name: `Experiments ${crypto.randomUUID().slice(0, 8)}`,
    path: repository.path,
    baseBranch: "main",
    mark: { label: "EX", colour: "teal" },
    installCommand: commandLines.install,
    commands: [
      {
        key: "bench",
        name: "Benchmark",
        kind: "test",
        commandLine: commandLines.bench,
        rerunCommandLine: "",
      },
      {
        key: "test",
        name: "Test",
        kind: "test",
        commandLine: commandLines.test,
        rerunCommandLine: "",
      },
    ],
    installInputs: [],
    publishingMode: "push-and-pull-request",
    defaultPipeline: "full",
  };
  const response = await page.request.post("/api/projects", { data: newProject });
  expect(response.status(), await response.text()).toBe(201);
  return projectSchema.parse(await response.json());
}

test(
  "an Experiment is set up as a Draft, changed, found again on its own page, copied and removed",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page);
    const title = `Faster quotes ${crypto.randomUUID().slice(0, 8)}`;

    await page.goto("/work/experiments");
    await page.getByRole("button", { name: "New Experiment", exact: true }).click();
    const newExperiment = page.getByRole("dialog", { name: "New Experiment" });
    const save = newExperiment.getByRole("button", { name: "Save as Draft", exact: true });
    await newExperiment.getByLabel("Project", { exact: true }).selectOption(project.id);
    await newExperiment.getByLabel("Tries", { exact: true }).fill("");
    await save.click();
    const refusal = newExperiment.getByRole("status").filter({ hasText: "wasn't saved" });
    await expect(refusal).toContainText("An Experiment needs a title.");
    await expect(refusal).toContainText("The budget is empty");

    await newExperiment.getByLabel("Title", { exact: true }).fill(title);
    await newExperiment.getByLabel("Goal", { exact: true }).fill("Quote a basket faster.");
    await newExperiment.getByLabel("Score command", { exact: true }).selectOption("bench");
    await expect(newExperiment.getByText("node bench/measure.ts", { exact: true })).toBeVisible();
    await newExperiment.getByRole("button", { name: "Add a check", exact: true }).click();
    await newExperiment
      .getByRole("group", { name: "Check 1", exact: true })
      .getByLabel("Command", { exact: true })
      .selectOption("test");
    const mayChange = newExperiment.getByRole("combobox", { name: "Add a path that may change" });
    await mayChange.fill("src/pricing/**");
    await mayChange.press("Enter");
    await expect(newExperiment.getByRole("list", { name: "Files they match" })).toHaveText(
      "src/pricing/**: 2 files now",
    );
    await newExperiment.getByLabel("Tries", { exact: true }).fill("12");

    // A data folder in the repository is refused, but the set-up is saved and the window goes on.
    await newExperiment
      .getByRole("group", { name: "Check the best tries at the end" })
      .getByRole("switch")
      .click();
    await newExperiment.getByLabel("Command line", { exact: true }).fill("node hidden.ts");
    await newExperiment.getByLabel("Data folder", { exact: true }).fill(repository.path);
    await save.click();
    const changeSetup = page.getByRole("dialog", { name: "Change the set-up" });
    await expect(changeSetup.getByText("its final check wasn't")).toBeVisible();
    await changeSetup.getByLabel("Data folder", { exact: true }).fill("");
    await changeSetup.getByRole("button", { name: "Save as Draft", exact: true }).click();

    await expect(page.getByText("Saved as a Draft.")).toBeVisible();
    await expect(page).toHaveURL(/\/work\/experiments\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: title, level: 2 })).toBeVisible();
    await expect(page.getByText("12 tries", { exact: true })).toBeVisible();
    await expect(page.locator("[data-private]").getByText("node hidden.ts")).toBeVisible();

    await page.getByRole("button", { name: "Change the set-up", exact: true }).click();
    await changeSetup.getByLabel("Tries", { exact: true }).fill("30");
    await changeSetup.getByRole("button", { name: "Save as Draft", exact: true }).click();
    await expect(page.getByText("30 tries", { exact: true })).toBeVisible();
    await expect(changeSetup).toBeHidden();

    // One Draft came of it all, whatever was refused on the way.
    await page.goto("/work/experiments");
    const row = page.getByRole("article", { name: title, exact: true });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Never started");
    await row.getByRole("link", { name: title }).click();
    await expect(
      page.getByRole("paragraph").filter({ hasText: "Quote a basket faster." }),
    ).toBeVisible();

    await page.getByRole("button", { name: `More for ${title}` }).click();
    await page.getByRole("button", { name: "Copy the set-up", exact: true }).click();
    const copy = `${title} (copy)`;
    await expect(page.getByRole("heading", { name: copy, level: 2 })).toBeVisible();
    await expect(page.locator("[data-private]").getByText("node hidden.ts")).toBeVisible();

    await page.getByRole("button", { name: `More for ${copy}` }).click();
    await page.getByRole("button", { name: "Remove…", exact: true }).click();
    await page
      .getByRole("dialog", { name: `Remove ${copy}?` })
      .getByRole("button", { name: "Remove the Experiment", exact: true })
      .click();
    await expect(page).toHaveURL(/\/work\/experiments$/);
    await expect(row).toBeVisible();
    await expect(page.getByRole("article", { name: copy, exact: true })).toHaveCount(0);
  },
);

/** A Draft that can start: the Caretaker would run its tries, the one person sure to be there. */
async function readyDraft(
  page: Page,
  project: Project,
  title: string,
  tries: number | null = null,
): Promise<Experiment> {
  const response = await page.request.post(`/api/projects/${project.id}/experiments`, {
    data: {
      title,
      goal: "Quote a basket faster.",
      scoreCommand: "bench",
      checks: [{ kind: "must-pass", command: "test" }],
      filesThatMayChange: ["src/pricing/**"],
      tries,
      tokens: 100_000,
      roleKey: "caretaker",
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const experiment = experimentSchema.parse(await response.json());
  expect(experiment.cannotStart).toEqual([]);
  return experiment;
}

/** The file whose number the score command prints as its time. */
function quoteTaking(seconds: number): string {
  return `export const quoteSeconds = ${seconds};\n`;
}

/** Lets the script of a try go on to its `finish_try`. */
async function releaseTry(page: Page, number: number): Promise<void> {
  await page.request.post(`/api/e2e/marks/experiment-try-${number}-changed`);
}

/** Makes the running try's change as its Agent would, then lets its script call `finish_try`. */
async function finishTry(
  page: Page,
  experimentId: string,
  number: number,
  change: { readonly file: string; readonly content: string },
): Promise<void> {
  await expect(page.getByText(`Making try ${number}.`)).toBeVisible();
  await writeFile(path.join(experimentWorktreePath(experimentId), change.file), change.content);
  // A mark reaches only an open session, and the try begins before its session opens.
  await expect(async () => {
    await releaseTry(page, number);
    const response = await page.request.get(`/api/experiments/${experimentId}`);
    const { progress } = experimentSchema.parse(await response.json());
    expect(progress?.running ?? {}).not.toMatchObject({ number, state: "making" });
  }).toPass({ timeout: 30_000 });
}

test.describe("a started Experiment", () => {
  // Each try's script is handed out once, so a retry would find none.
  test.describe.configure({ retries: 0 });

  test(
    "scores the start, keeps or undoes each try, ranks them, and its winner is made into a Task",
    { tag: "@smoke" },
    async ({ page }) => {
      test.slow();
      // The score command waits for this file, so the page is read while it runs.
      const goAhead = path.join(repository.folder, "go-ahead");
      await rm(goAhead, { force: true });
      await commitFiles(repository, {
        "bench/score.mjs": [
          'import { existsSync, readFileSync } from "node:fs";',
          `while (!existsSync(${JSON.stringify(goAhead)})) await new Promise((go) => setTimeout(go, 50));`,
          'const [seconds] = readFileSync("src/pricing/quote.ts", "utf8").match(/[\\d.]+/);',
          'console.log("Quoted 1000 baskets");',
          "console.log(`score: ${seconds}s`);",
          "",
        ].join("\n"),
        "src/pricing/quote.ts": quoteTaking(12.5),
      });
      const project = await addedProject(page, {
        install: "node --version",
        bench: "node bench/score.mjs",
        test: "node --version",
      });
      const title = `Scored quotes ${crypto.randomUUID().slice(0, 8)}`;
      const { id } = await readyDraft(page, project, title, 3);
      // On what the Agent never sees, the kept try does worse than the start.
      const hidden = path.join(repository.folder, "hidden.mjs");
      await writeFile(
        hidden,
        [
          'import { readFileSync } from "node:fs";',
          'const isStart = readFileSync("src/pricing/quote.ts", "utf8").includes("12.5");',
          'console.log(`unseen: ${isStart ? "20s" : "23.5s"}`);',
          "",
        ].join("\n"),
      );
      const finalCheckSaved = await page.request.put(`/api/experiments/${id}/final-check`, {
        data: {
          commandLine: `node ${hidden}`,
          better: "lower",
          label: "unseen",
          timeLimitMinutes: 5,
          dataFolder: null,
        },
      });
      expect(finalCheckSaved.status(), await finalCheckSaved.text()).toBe(200);
      const undoneWhy = "The score didn't improve: 11s against the best's 10s.";
      const start = page.getByRole("button", { name: "Start", exact: true });
      const stop = page.getByRole("button", { name: "Stop…", exact: true });
      const stopWindow = page.getByRole("dialog", { name: `Stop ${title}?` });
      const runs = page.getByRole("list", { name: "Runs of the start" }).getByRole("listitem");
      try {
        await page.goto(`/work/experiments/${id}`);
        await start.click();
        await expect(page.getByText("Started. The start is scored first.")).toBeVisible();
        await expect(page.getByText("Scoring the start, run 1 of 2.")).toBeVisible();
        await expect(runs).toHaveCount(4);
        await expect(runs.nth(2)).toContainText("Next");

        await stop.click();
        await expect(stopWindow).toContainText("No try was made, so it goes back to Draft");
        await stopWindow.getByRole("button", { name: "Stop the Experiment", exact: true }).click();
        await expect(page.getByText("Never started.")).toBeVisible();
        await expect(runs).toHaveCount(0);

        await start.click();
        await expect(page.getByText("Scoring the start, run 1 of 2.")).toBeVisible();
        await page.goto("/work/experiments");
        const row = page.getByRole("article", { name: title, exact: true });
        await expect(row).toContainText("Running");
        await expect(row).toContainText("Scoring the start");
        await row.getByRole("link", { name: title }).click();

        await writeFile(goAhead, "");
        await expect(page.getByText("Making try 1.")).toBeVisible();
        await expect(page.getByText("Steady: every run gave the same.")).toBeVisible();
        await expect(
          page.getByRole("list", { name: "Checks at the start" }).getByText("Passed"),
        ).toBeVisible();
        await runs.nth(1).getByRole("button", { name: "Show the output" }).click();
        await expect(runs.nth(1)).toContainText("Quoted 1000 baskets");

        await finishTry(page, id, 1, { file: "src/pricing/quote.ts", content: quoteTaking(10) });
        await page.getByRole("tab", { name: "As they came", exact: true }).click();
        const tries = page.getByRole("region", { name: "As they came" }).getByRole("listitem");
        await expect(tries.nth(1)).toContainText("Quote 20% faster");
        await expect(tries.nth(1)).toContainText("Kept");
        await expect(tries.nth(1)).toContainText("−20%");
        await expect(page.getByText("Try 1 is the best so far: Quote 20% faster.")).toBeVisible();

        await finishTry(page, id, 2, { file: "src/pricing/quote.ts", content: quoteTaking(11) });
        await expect(tries.nth(2)).toContainText(undoneWhy);
        await expect(tries.nth(2)).toContainText("Undone");

        await expect(page.getByText("Making try 3.")).toBeVisible();
        await stop.click();
        await expect(stopWindow.getByRole("radio", { name: /^Stop after this try/ })).toBeChecked();
        await expect(stopWindow).toContainText("Try 3 is cut off and is Not finished.");
        await screenshotScenario(page, "experiment-stop");
        await page.keyboard.press("Escape");

        await finishTry(page, id, 3, { file: "README.md", content: "# Quotes\n" });
        await expect(
          page.getByText("Ended after 3 tries: its budget in tries is spent."),
        ).toBeVisible();
        await expect(tries.nth(3)).toContainText("README.md");
        await expect(tries.nth(3)).toContainText("Undone");
        await expect(page.getByText("Better found", { exact: true })).toBeVisible();

        const finalCheck = page.getByRole("region", { name: "Final check", exact: true }).first();
        await expect(finalCheck).toContainText("Try 1 scored best, but does no better");
        await expect(finalCheck.getByRole("listitem").nth(1)).toContainText("23.5 s");
        await page.getByRole("tab", { name: "Ranking", exact: true }).click();
        const ranking = page.getByRole("region", { name: "Ranking" }).getByRole("listitem");
        await expect(ranking.nth(0)).toContainText("Doesn't hold up");
        await expect(ranking.nth(2)).toContainText("The start");
        await screenshotScenario(page, "experiment-ranking", { fullPage: true });

        // main moves on beside the change, which still fits.
        await commitFiles(repository, { "docs/quotes.md": "# Quotes\n" });
        const fromWinner = page.getByRole("button", {
          name: "Make a Task from try 1",
          exact: true,
        });
        await fromWinner.click();
        const makeTask = page.getByRole("dialog", { name: "Make a Task from try 1" });
        await expect(makeTask).toContainText("main has 1 new commit since");
        const description = makeTask.getByLabel("Description", { exact: true });
        await expect(description).toHaveValue(/Quote a basket faster\.[^]*10s, from 12\.5s/);
        await expect(description).not.toHaveValue(/final check|unseen|23\.5/i);
        await screenshotScenario(page, "experiment-make-task");
        const taskTitle = `Quote faster ${crypto.randomUUID().slice(0, 8)}`;
        await makeTask.getByRole("textbox", { name: /^Title/ }).fill(taskTitle);
        await makeTask.getByRole("button", { name: "Make the Task", exact: true }).click();
        await expect(page.getByText("Task made in Backlog, with the change")).toBeVisible();
        await expect(makeTask).toBeHidden();
        await expect(fromWinner).toHaveCount(0);
        const winner = page.getByRole("article", { name: "Try 1", exact: true });
        await expect(winner).toContainText("Backlog");
        // A narrow page shows a try only once it is opened.
        await ranking.nth(0).getByRole("link").click();
        await expect(page).toHaveURL(/\/tries\/1$/);
        await screenshotScenario(page, "experiment-try-task", { inView: winner });
        await winner.getByRole("link", { name: taskTitle, exact: true }).click();
        await expect(page.getByRole("heading", { name: taskTitle, level: 2 })).toBeVisible();
        const fromExperiment = page.getByRole("link", {
          name: `From the Experiment ${title}, try 1`,
          exact: true,
        });
        await screenshotScenario(page, "task-from-try");
        await fromExperiment.click();
        await expect(page).toHaveURL(new RegExp(`/work/experiments/${id}/tries/1$`));

        await page.getByRole("tab", { name: "As they came", exact: true }).click();
        await tries.nth(2).getByRole("link").click();
        await expect(page).toHaveURL(new RegExp(`/work/experiments/${id}/tries/2$`));
        const openTry = page.getByRole("article", { name: "Try 2", exact: true });
        await expect(openTry).toContainText(undoneWhy);
        await expect(openTry).toContainText("src/pricing/quote.ts");
        await screenshotScenario(page, "experiment-tries", { fullPage: true });

        await page.getByRole("tab", { name: "Thread", exact: true }).click();
        await expect(page.getByText("I told of it in the README.")).toBeVisible();
        await screenshotScenario(page, "experiment-thread");

        await page.goto("/work/experiments");
        await expect(row).toContainText("Better found");
        await expect(row).toContainText("the final check has run");
        await expect(row).not.toContainText("hold up");
        await screenshotScenario(page, "experiments-list");
      } finally {
        // Failed halfway, a script still at its wait would never take the stop of the removal.
        for (const number of [1, 2, 3]) await releaseTry(page, number);
        await page.request.delete(`/api/experiments/${id}`);
      }
    },
  );
});

test("an Experiment whose command prints no score couldn't start, and says why", async ({
  page,
}) => {
  await commitFiles(repository, {
    "bench/no-score.mjs": 'console.log("Quoted 1000 baskets, but timed none");\n',
  });
  const project = await addedProject(page, {
    install: "node --version",
    bench: "node bench/no-score.mjs",
    test: "node --version",
  });
  const title = `Unscored quotes ${crypto.randomUUID().slice(0, 8)}`;
  const { id } = await readyDraft(page, project, title);
  try {
    await page.goto(`/work/experiments/${id}`);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const reason = "Couldn't start: Printed no line with “score” and a number.";
    // The outcome's toast says the reason too; the page's own alert alone offers the way on.
    const alert = page.getByRole("status").filter({
      hasText: reason,
      has: page.getByRole("button", { name: "Change the label", exact: true }),
    });
    await expect(alert).toContainText("Quoted 1000 baskets, but timed none");
    await expect(
      page.getByRole("list", { name: "Checks at the start" }).getByText("Not run"),
    ).toBeVisible();

    await alert.getByRole("button", { name: "Change the label", exact: true }).click();
    const changeSetup = page.getByRole("dialog", { name: "Change the set-up" });
    await expect(changeSetup.getByLabel("Score's label", { exact: true }).first()).toHaveValue(
      "score",
    );

    await page.goto("/work/experiments");
    await expect(page.getByRole("article", { name: title, exact: true })).toContainText(reason);
  } finally {
    await page.request.delete(`/api/experiments/${id}`);
  }
});
