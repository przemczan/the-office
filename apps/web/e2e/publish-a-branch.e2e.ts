import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { projectSchema, taskSchema, type NewProject, type Project } from "@the-office/contracts";
import {
  createTemporaryRepositoryWithRemote,
  fileOnRemote,
  type TemporaryRepositoryWithRemote,
} from "./temporary-repository.ts";

const TASK_SCREENSHOTS = path.resolve(import.meta.dirname, "../../../.office/screenshots");

test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

function git(folder: string, ...args: string[]): void {
  execFileSync("git", args, { cwd: folder, stdio: "ignore" });
}

/**
 * A project with no GitHub, and a pushed `feature/export-<stamp>` branch holding one new file. Its
 * folder is left on a detached HEAD: a branch checked out there can't be merged into, so `main`
 * stays free to be the target.
 */
async function publishableProject(
  page: Page,
  stamp: number,
): Promise<{
  readonly own: TemporaryRepositoryWithRemote;
  readonly project: Project;
  readonly branch: string;
  readonly file: string;
}> {
  const own = await createTemporaryRepositoryWithRemote();
  const branch = `feature/export-${stamp}`;
  const file = `export-${stamp}.md`;
  git(own.path, "checkout", "--quiet", "-b", branch);
  await writeFile(`${own.path}/${file}`, `# Export ${stamp}\n`);
  git(own.path, "add", ".");
  git(own.path, "commit", "--quiet", "--message", `Add ${file}`);
  git(own.path, "push", "--quiet", "origin", branch);
  git(own.path, "checkout", "--quiet", "--detach", "main");
  // The Full Pipeline and the Publish a branch Pipeline run these, so the Project needs them.
  const quick = { commandLine: "node --version", rerunCommandLine: "" };
  const added = await page.request.post("/api/projects", {
    data: {
      name: `Publish ${stamp}`,
      path: own.path,
      baseBranch: "main",
      mark: { label: "PB", colour: "teal" },
      installCommand: "",
      commands: [
        { key: "build", name: "Build", kind: "build", ...quick },
        { key: "lint", name: "Lint", kind: "lint", ...quick },
        { key: "test", name: "Test", kind: "test", ...quick },
      ],
      installInputs: [],
      publishingMode: "merge",
      defaultPipeline: "full",
    } satisfies NewProject,
  });
  expect(added.status(), await added.text()).toBe(201);
  const project = projectSchema.parse(await added.json());
  return { own, project, branch, file };
}

function windowOf(page: Page): Locator {
  return page.getByRole("dialog", { name: "Publish a branch" });
}

/** The design system's radio or checkbox whose label starts with `text`: its role has no name. */
function labelled(dialog: Locator, text: string): Locator {
  return dialog.locator("label").filter({ hasText: new RegExp(`^${text}`) });
}

/** Publish a branch… then Refresh, together at the right edge of the head, the hint at its left. */
async function expectButtonsAtTheRightOfTheHead(page: Page): Promise<void> {
  const head = page.locator(".pull-requests-head");
  const publish = await boxOf(head.getByRole("button", { name: "Publish a branch…" }));
  const refresh = await boxOf(head.getByRole("button", { name: "Refresh" }));
  const headBox = await boxOf(head);
  expect(Math.abs(headBox.x + headBox.width - (refresh.x + refresh.width))).toBeLessThanOrEqual(1);
  expect(publish.x + publish.width).toBeLessThan(refresh.x);
  expect(publish.x).toBeGreaterThan(headBox.x + headBox.width / 2);
  await head.screenshot({ path: path.join(TASK_SCREENSHOTS, "pull-requests-head.png") });
}

async function boxOf(locator: Locator): Promise<{ x: number; width: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("The element isn't shown.");
  return box;
}

/**
 * The Project select lists only its first 10 Projects until text is typed, and the Office has more
 * by now, so the name is typed to find the Project among them.
 */
async function chooseProject(dialog: Locator, name: string): Promise<void> {
  await dialog.getByLabel("Project").fill(name);
  const option = dialog.page().getByRole("option", { name });
  await expect(option.locator(".project-mark")).toBeVisible();
  await dialog
    .page()
    .screenshot({ path: path.join(TASK_SCREENSHOTS, "publish-a-branch-projects.png") });
  await option.click();
}

test(
  "the user publishes a pushed branch into main by Merge from Work › Pull requests, with only Publish ticked",
  { tag: "@smoke" },
  async ({ page }) => {
    const stamp = Date.now();
    const { own, project, branch, file } = await publishableProject(page, stamp);
    try {
      await page.goto("/work/pull-requests");
      await page.getByRole("button", { name: "Publish a branch…" }).click();
      const dialog = windowOf(page);
      await chooseProject(dialog, project.name);

      await dialog.getByLabel("Source branch").click();
      await page.getByRole("option", { name: branch, exact: true }).click();
      await expect(dialog.getByLabel("Target branch")).toHaveValue("main");
      await expect(labelled(dialog, "Merge").getByRole("radio")).toBeChecked();
      await expect(labelled(dialog, "Squash into one commit").getByRole("radio")).toBeChecked();

      await labelled(dialog, "Tests").getByRole("checkbox").click();
      await labelled(dialog, "Review the diff").getByRole("checkbox").click();
      await dialog.getByRole("button", { name: "Publish a branch", exact: true }).click();

      await expect(page.getByText(`Publishing ${branch} into main.`)).toBeVisible();
      await expect(dialog).toBeHidden();
      const openTheTask = page.getByRole("link", { name: "Open the Task" });
      await expect(openTheTask).toBeVisible();
      const taskId = (await openTheTask.getAttribute("href"))?.split("/").pop();
      const taskNow = async () =>
        taskSchema.parse(await (await page.request.get(`/api/tasks/${taskId}`)).json());

      await expect.poll(async () => (await taskNow()).state, { timeout: 60_000 }).toBe("done");
      expect(fileOnRemote(own, "main", file)).toBe(`# Export ${stamp}\n`);
      await page.goto("/work");
      await expect(page.getByRole("article", { name: (await taskNow()).title })).toBeVisible();
    } finally {
      await own.remove();
    }
  },
);

test("the window lists main as a disabled source with its reason, and refuses a branch deleted before Publish a branch is pressed", async ({
  page,
}) => {
  const stamp = Date.now();
  const { own, project, branch } = await publishableProject(page, stamp);
  try {
    await page.goto("/work/pull-requests");
    await expectButtonsAtTheRightOfTheHead(page);
    await page.getByRole("button", { name: "Publish a branch…" }).click();
    const dialog = windowOf(page);
    await chooseProject(dialog, project.name);

    await dialog.getByLabel("Source branch").click();
    const main = page.getByRole("option", { name: "main", exact: true });
    await expect(main).toHaveAttribute("aria-disabled", "true");
    expect(await main.getAttribute("title")).toBeTruthy();
    await page.getByRole("option", { name: branch, exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "Publish a branch", exact: true }),
    ).toBeEnabled();

    // The branch goes after the window read it, so only the service's own check can refuse it.
    git(own.path, "branch", "--quiet", "-D", branch);
    git(own.path, "push", "--quiet", "origin", "--delete", branch);
    await dialog.getByRole("button", { name: "Publish a branch", exact: true }).click();

    await expect(dialog.getByText("The branch wasn't published")).toBeVisible();
    await expect(dialog.getByText(branch).first()).toBeVisible();
    await expect(dialog).toBeVisible();
  } finally {
    await own.remove();
  }
});

test("the Project page's Pull requests tile opens the window with the Project fixed", async ({
  page,
}) => {
  const stamp = Date.now();
  const { own, project } = await publishableProject(page, stamp);
  try {
    await page.goto(`/projects/${project.id}`);
    await page.getByRole("button", { name: "Publish a branch…" }).click();
    const dialog = windowOf(page);
    await expect(dialog.getByLabel("Project")).toHaveValue(project.name);
    await expect(dialog.getByLabel("Project")).toBeDisabled();
  } finally {
    await own.remove();
  }
});
