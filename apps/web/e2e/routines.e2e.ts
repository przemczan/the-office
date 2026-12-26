import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import {
  pipelineSchema,
  projectSchema,
  routineSchema,
  taskSchema,
  type NewProject,
  type PipelineEdit,
  type Project,
  type Routine,
  type RoutineFields,
} from "@the-office/contracts";
import { queryOfficeDatabase } from "./office-database.ts";
import { screenshotScenario } from "./task-screenshots.ts";
import {
  createTemporaryRepositoryWithRemote,
  fileOnRemote,
  type TemporaryRepositoryWithRemote,
} from "./temporary-repository.ts";

test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

const REPORT = "unused-code.md";
const REPORT_TEXT = "Nothing calls format-export.";

const WRITE_REPORT = `node -e "require('fs').writeFileSync('${REPORT}', '${REPORT_TEXT}')"`;

/** A Project published by Merge; its build writes one file for a run to publish, unless told else. */
async function routineProject(
  page: Page,
  own: TemporaryRepositoryWithRemote,
  buildLine = WRITE_REPORT,
): Promise<Project> {
  // The base branch checked out can't be merged into, so the folder is left on a detached HEAD.
  execFileSync("git", ["checkout", "--quiet", "--detach", "main"], { cwd: own.path });
  // The default Pipeline runs these, so the Project needs them.
  const quick = { commandLine: "node --version", rerunCommandLine: "" };
  const response = await page.request.post("/api/projects", {
    data: {
      name: `Routine runs ${crypto.randomUUID().slice(0, 8)}`,
      path: own.path,
      baseBranch: "main",
      mark: { label: "RR", colour: "teal" },
      installCommand: "",
      commands: [
        {
          key: "build",
          name: "Build",
          kind: "build",
          commandLine: buildLine,
          rerunCommandLine: "",
        },
        { key: "lint", name: "Lint", kind: "lint", ...quick },
        { key: "test", name: "Test", kind: "test", ...quick },
      ],
      installInputs: [],
      publishingMode: "merge",
      defaultPipeline: "full",
    } satisfies NewProject,
  });
  expect(response.status(), await response.text()).toBe(201);
  return projectSchema.parse(await response.json());
}

/** A confirmed Routine, Off, that waits for the user: Build, then Publish, so it needs nobody hired. */
async function confirmedRoutine(
  page: Page,
  project: Project,
  definitionOfDone = ["The build passes."],
): Promise<Routine> {
  const pipeline = await page.request.post("/api/pipelines", {
    data: {
      name: `Build and publish ${crypto.randomUUID().slice(0, 8)}`,
      description: "Builds, then publishes.",
      stages: [
        { kind: "script", key: "build", name: "Build", command: "build", optional: false },
        { kind: "publish", key: "publish", name: "Publish", optional: false },
      ],
    } satisfies PipelineEdit,
  });
  expect(pipeline.status(), await pipeline.text()).toBe(201);
  const fields: Partial<RoutineFields> = {
    title: "Remove unused code",
    description: "Take out code that nothing calls any more.",
    plan: "Look for code with no reader.",
    definitionOfDone,
    pipelineId: pipelineSchema.parse(await pipeline.json()).id,
    publishing: "waits-for-you",
  };
  const added = await page.request.post(`/api/projects/${project.id}/routines`, { data: fields });
  expect(added.status(), await added.text()).toBe(201);
  const { id, confirmablePartsSavedAt } = routineSchema.parse(await added.json());
  const confirmed = await page.request.post(`/api/routines/${id}/confirmation`, {
    data: { confirmablePartsSavedAt, switchOn: false },
  });
  expect(confirmed.ok(), await confirmed.text()).toBe(true);
  return routineSchema.parse(await confirmed.json());
}

test(
  "Run now makes a Routine's Task, which waits at Ready to publish until the user publishes it",
  { tag: "@smoke" },
  async ({ page }) => {
    const own = await createTemporaryRepositoryWithRemote();
    try {
      const project = await routineProject(page, own);
      const routine = await confirmedRoutine(page, project);
      const routinePage = `/projects/${project.id}/routines/${routine.id}`;

      await page.goto(routinePage);
      const runNow = page.getByRole("button", { name: "Run now" });
      await expect(page.getByText(/^No runs yet\./)).toBeVisible();
      await runNow.click();
      await expect(
        page.getByText(/^Remove unused code, run 1, (started|is queued)\.$/),
      ).toBeVisible();

      const openTask = page.getByRole("group", { name: "Its open Task" });
      await expect(openTask).toContainText("Waiting on you", { timeout: 60_000 });
      await expect(runNow).toBeDisabled();
      await expect(runNow).toHaveAttribute("title", /is still open\.$/);
      expect(fileOnRemote(own, "main", REPORT)).toBeUndefined();
      await screenshotScenario(page, "routine-run-waiting");

      await openTask.getByRole("link").click();
      await expect(page).toHaveURL(/\/tasks\//);
      const taskPage = page.url();
      const taskId = taskPage.split("/").pop() ?? "";
      await expect(page.getByRole("link", { name: "Routine · run 1" })).toHaveAttribute(
        "href",
        routinePage,
      );
      const publish = page.getByRole("button", { name: "Publish anyway" });
      await expect(publish).toBeVisible();
      await screenshotScenario(page, "routine-task-ready-to-publish", { inView: publish });

      await page.goto("/now");
      const card = page
        .getByRole("main")
        .locator(".needs-you-item")
        .filter({
          has: page.locator(`a[href="/tasks/${taskId}"]`),
        });
      await expect(card.getByTitle("Routine · run 1")).toHaveText("Remove unused code");
      await screenshotScenario(page, "routine-task-in-needs-you", { inView: card });

      await page.goto("/work");
      const boardCard = page
        .getByRole("article")
        .filter({ has: page.locator(`a[href="/tasks/${taskId}"]`) });
      await screenshotScenario(page, "routine-task-on-the-board", { inView: boardCard });

      await page.goto(taskPage);
      await publish.click();
      // Leaving the page before the answer would cancel it.
      await expect(publish).toBeHidden();
      await page.goto(routinePage);
      const runs = page.getByRole("list", { name: "Runs of Remove unused code" });
      await expect(runs.getByRole("listitem")).toContainText("Published", { timeout: 60_000 });
      await expect(openTask).toBeHidden();
      await expect(runNow).toBeEnabled();
      expect(fileOnRemote(own, "main", REPORT)).toBe(REPORT_TEXT);
      await screenshotScenario(page, "routine-run-published");

      await page.goto(`/projects/${project.id}`);
      const tile = page.getByRole("list", { name: `${project.name}'s Routines` });
      await expect(tile).toContainText("Published");
      await screenshotScenario(page, "routine-tile-last-run", { inView: tile });
    } finally {
      await own.remove();
    }
  },
);

/** A Backlog Bug, as a finding's Task is. */
async function addedBug(page: Page, project: Project, title: string): Promise<string> {
  const response = await page.request.post("/api/tasks", {
    data: { title, projectId: project.id, priority: "normal", kind: "bug" },
  });
  expect(response.status(), await response.text()).toBe(201);
  return taskSchema.parse(await response.json()).id;
}

/** What `open_finding` keeps, which only an Agent's Stage calls. */
async function seedFinding(
  routine: Routine,
  runNumber: number,
  how: string,
  taskId: string,
  cameBackFrom: string | null = null,
): Promise<void> {
  await queryOfficeDatabase(
    `insert into routine_findings
       (routine_id, run_number, key, how, task_id, came_back_from_task_id, found_at)
     values ($1, $2, $3, $4, $5, $6, now())`,
    [routine.id, runNumber, `${how} ${taskId}`, how, taskId, cameBackFrom],
  );
}

test("a run's findings show on the Routine's runs and on their Tasks", async ({ page }) => {
  const own = await createTemporaryRepositoryWithRemote();
  try {
    const project = await routineProject(page, own, "node --version");
    // Nothing for an Agent to report met, so a run that changes nothing ends quietly.
    const routine = await confirmedRoutine(page, project, ["You check: the report reads well."]);
    const routinePage = `/projects/${project.id}/routines/${routine.id}`;
    await page.goto(routinePage);
    const runNow = page.getByRole("button", { name: "Run now" });
    const runs = page.getByRole("list", { name: "Runs of Remove unused code" });
    for (const number of [1, 2]) {
      await runNow.click();
      await expect(runs.getByText(`Run ${number}`, { exact: true })).toBeVisible();
      await expect(runNow).toBeEnabled({ timeout: 60_000 });
    }
    await expect(runs.getByText("Nothing found")).toHaveCount(2);

    const found = await addedBug(page, project, "The export helper is never called");
    const before = await addedBug(page, project, "The sign-in test fails now and then");
    const back = await addedBug(page, project, "The sign-in test is flaky again");
    const [run] = await queryOfficeDatabase(
      "select task_id from routine_runs where routine_id = $1 and number = 1",
      [routine.id],
    );
    await queryOfficeDatabase(
      "update tasks set found_while_working_on_task_id = $1 where id = any($2::uuid[])",
      [run?.task_id, [found, back]],
    );
    await seedFinding(routine, 1, "new", found);
    await seedFinding(routine, 1, "came-back", back, before);
    await seedFinding(routine, 2, "found-again", back);

    await page.reload();
    await expect(runs.getByText("Findings", { exact: true })).toHaveCount(2);
    await expect(runs.getByText("2 opened")).toBeVisible();
    await expect(runs.getByText("1 found again")).toBeVisible();
    await expect(
      page.getByText(/^The next run looks at what changed since \w{7}\.$/),
    ).toBeVisible();
    await screenshotScenario(page, "routine-runs-findings", { inView: runs });

    await runs.getByRole("link", { name: "The sign-in test is flaky again" }).first().click();
    const section = page.getByRole("region", { name: "Found while working on" });
    await expect(section).toContainText("Found by Routine Remove unused code, run 1");
    await expect(section).toContainText("Found again by run 2");
    await expect(
      section.getByRole("link", { name: "The sign-in test fails now and then" }),
    ).toBeVisible();
    await screenshotScenario(page, "task-found-by-routine", { inView: section });
    await section.getByRole("link", { name: "Remove unused code", exact: true }).last().click();
    await expect(page).toHaveURL(new RegExp(`${routinePage}$`));
  } finally {
    await own.remove();
  }
});
