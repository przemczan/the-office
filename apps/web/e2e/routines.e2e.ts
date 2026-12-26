import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import {
  pipelineSchema,
  projectSchema,
  routineSchema,
  type NewProject,
  type PipelineEdit,
  type Project,
  type Routine,
  type RoutineFields,
} from "@the-office/contracts";
import { screenshotScenario } from "./task-screenshots.ts";
import {
  createTemporaryRepositoryWithRemote,
  fileOnRemote,
  type TemporaryRepositoryWithRemote,
} from "./temporary-repository.ts";

test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

const REPORT = "unused-code.md";
const REPORT_TEXT = "Nothing calls format-export.";

/** A Project published by Merge, whose build writes one file for a run to publish. */
async function projectWithSomethingToPublish(
  page: Page,
  own: TemporaryRepositoryWithRemote,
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
          commandLine: `node -e "require('fs').writeFileSync('${REPORT}', '${REPORT_TEXT}')"`,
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
async function confirmedRoutine(page: Page, project: Project): Promise<Routine> {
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
    definitionOfDone: ["The build passes."],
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
      const project = await projectWithSomethingToPublish(page, own);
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
