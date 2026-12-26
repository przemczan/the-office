import { expect, test, type Page } from "@playwright/test";
import { projectSchema, type NewProject, type Project } from "@the-office/contracts";
import {
  commitFiles,
  createTemporaryRepository,
  type TemporaryRepository,
} from "./temporary-repository.ts";

// Work › Experiments (docs/spec/screens/experiments.md): a Draft set up in its window, what can't
// work refused, its final check, and the Draft changed, found again, copied and removed. Nothing
// runs, so no test here opens a session.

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

async function addedProject(page: Page): Promise<Project> {
  const newProject: NewProject = {
    name: `Experiments ${crypto.randomUUID().slice(0, 8)}`,
    path: repository.path,
    baseBranch: "main",
    mark: { label: "EX", colour: "teal" },
    installCommand: "npm ci",
    commands: [
      {
        key: "bench",
        name: "Benchmark",
        kind: "test",
        commandLine: "node bench/measure.ts",
        rerunCommandLine: "",
      },
      { key: "test", name: "Test", kind: "test", commandLine: "npm test", rerunCommandLine: "" },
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
