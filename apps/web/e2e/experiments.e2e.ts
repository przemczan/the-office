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

// Work › Experiments (docs/spec/screens/experiments.md): a Draft set up in its window, what can't
// work refused, its final check, and the Draft changed, found again, copied and removed; then one
// started, The Office running its commands for real. No try is made, so no test here opens a session.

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
async function readyDraft(page: Page, project: Project, title: string): Promise<Experiment> {
  const response = await page.request.post(`/api/projects/${project.id}/experiments`, {
    data: {
      title,
      goal: "Quote a basket faster.",
      scoreCommand: "bench",
      checks: [{ kind: "must-pass", command: "test" }],
      filesThatMayChange: ["src/pricing/**"],
      tokens: 100_000,
      roleKey: "caretaker",
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const experiment = experimentSchema.parse(await response.json());
  expect(experiment.cannotStart).toEqual([]);
  return experiment;
}

test(
  "a started Experiment scores the code as it is, shows every run and its output, and is stopped",
  { tag: "@smoke" },
  async ({ page }) => {
    // The score command waits for this file, so the page is read while it runs.
    const goAhead = path.join(repository.folder, "go-ahead");
    await rm(goAhead, { force: true });
    await commitFiles(repository, {
      "bench/score.mjs": [
        'import { existsSync } from "node:fs";',
        `while (!existsSync(${JSON.stringify(goAhead)})) await new Promise((go) => setTimeout(go, 50));`,
        'console.log("Quoted 1000 baskets");',
        'console.log("score: 12.5s");',
        "",
      ].join("\n"),
    });
    const project = await addedProject(page, {
      install: "node --version",
      bench: "node bench/score.mjs",
      test: "node --version",
    });
    const title = `Scored quotes ${crypto.randomUUID().slice(0, 8)}`;
    const { id } = await readyDraft(page, project, title);
    try {
      await page.goto(`/work/experiments/${id}`);
      await page.getByRole("button", { name: "Start", exact: true }).click();
      await expect(page.getByText("Started. The start is scored first.")).toBeVisible();
      await expect(page.getByText("Scoring the start, run 1 of 2.")).toBeVisible();
      const runs = page.getByRole("list", { name: "Runs of the start" }).getByRole("listitem");
      await expect(runs).toHaveCount(4);
      await expect(runs.nth(2)).toContainText("Next");

      await page.goto("/work/experiments");
      const row = page.getByRole("article", { name: title, exact: true });
      await expect(row).toContainText("Running");
      await expect(row).toContainText("Scoring the start");
      await row.getByRole("link", { name: title }).click();

      await writeFile(goAhead, "");
      await expect(page.getByText("The start is scored: 12.5 s.")).toBeVisible();
      await expect(page.getByText("Steady: every run gave the same.")).toBeVisible();
      await expect(
        page.getByRole("list", { name: "Checks at the start" }).getByText("Passed"),
      ).toBeVisible();
      await runs.nth(1).getByRole("button", { name: "Show the output" }).click();
      await expect(runs.nth(1)).toContainText("Quoted 1000 baskets");

      await page.getByRole("button", { name: "Stop…", exact: true }).click();
      await page
        .getByRole("dialog", { name: `Stop ${title}?` })
        .getByRole("button", { name: "Stop the Experiment", exact: true })
        .click();
      await expect(page.getByText("Never started.")).toBeVisible();
      await expect(runs).toHaveCount(0);
    } finally {
      await page.request.delete(`/api/experiments/${id}`);
    }
  },
);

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
    const alert = page.getByRole("status").filter({ hasText: reason });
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
