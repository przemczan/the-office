import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  projectSchema,
  taskSchema,
  type Project,
  type Stage,
  type Task,
} from "@the-office/contracts";
import { taskWorktreePath } from "./office-data.ts";
import { queryOfficeDatabase } from "./office-database.ts";
import {
  addTaskWorktree,
  commitOnTaskBranch,
  createTemporaryRepository,
  type TemporaryRepository,
} from "./temporary-repository.ts";

// The Task page at 390x844 (the `phone` project): More holds Go to, the control bar's next step has
// a full line, the tabs switch, a diff scrolls in its own box, the rail centres the current Stage,
// and the conversation's drawer fills the screen. No test opens an engine session.
test.use({ colorScheme: "light" });

const SCREENSHOTS = path.resolve(import.meta.dirname, "../e2e-results/screenshots");

let repository: TemporaryRepository;

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

const LONG_LINE = `export const LONG = "${"x".repeat(400)}";\n`;

const STAGE_NAMES = ["Plan", "Implement", "Lint", "Review", "Tests"] as const;

async function addedProject(page: Page, name: string): Promise<Project> {
  const { retry } = test.info();
  const response = await page.request.post("/api/projects", {
    data: {
      name: retry === 0 ? name : `${name} (try ${retry + 1})`,
      path: repository.path,
      baseBranch: "main",
      mark: { label: "TP", colour: "teal" },
      installCommand: "npm ci",
      commands: [
        {
          key: "build",
          name: "Build",
          kind: "build",
          commandLine: "npm run build",
          rerunCommandLine: "",
        },
        { key: "test", name: "Test", kind: "test", commandLine: "npm test", rerunCommandLine: "" },
      ],
      installInputs: [],
      publishingMode: "push-and-pull-request",
      defaultPipeline: "full",
    },
  });
  expect(response.status()).toBe(201);
  return projectSchema.parse(await response.json());
}

/**
 * A Dropped Task on Pipeline `full` whose branch has a commit with a very long line, and five
 * Stages of which the first four ran, so its next step is Reopen…, which opens a window and no
 * session. Paused instead, its rail has the fourth Stage current.
 */
async function seededTask(
  page: Page,
  name: string,
  endedAs: "dropped" | "paused" = "dropped",
): Promise<Task> {
  const project = await addedProject(page, name);
  const created = await page.request.post("/api/tasks", {
    data: { title: `${name} on a phone`, projectId: project.id, priority: "normal" },
  });
  expect(created.status()).toBe(201);
  const task = taskSchema.parse(await created.json());
  const chosen = await page.request.put(`/api/tasks/${task.id}/pipeline`, {
    data: { pipelineId: "full" },
  });
  expect(chosen.status()).toBe(200);
  const stages: Stage[] = STAGE_NAMES.map((stageName) => ({
    kind: "agent",
    key: stageName.toLowerCase(),
    name: stageName,
    optional: false,
    role: "caretaker",
    brief: "Do it.",
    session: "fresh",
    budget: 100_000,
  }));
  await queryOfficeDatabase(
    `insert into task_stages (task_id, pipeline_id, stages, made_at)
       select id, pipeline_id, $2, now() from tasks where id = $1`,
    [task.id, JSON.stringify(stages)],
  );
  for (const [index, stage] of stages.slice(0, 4).entries()) {
    await queryOfficeDatabase(
      `insert into stage_runs (id, task_id, stage_key, number, role_key, session, outcome, started_at, ended_at)
         values ($1, $2, $3, $5, 'caretaker', 'fresh', $4, now() - interval '1 minute', now())`,
      [
        crypto.randomUUID(),
        task.id,
        stage.key,
        { status: "done", summary: `Stage ${index} done.` },
        index + 1,
      ],
    );
  }
  await commitOnTaskBranch(repository, task.id, "long-line.ts", LONG_LINE);
  if (endedAs === "dropped") {
    expect((await page.request.post(`/api/tasks/${task.id}/drop`)).status()).toBe(200);
  } else {
    // A Task that ended has no current Stage; a held one is at the last Stage that ran.
    await queryOfficeDatabase(`update tasks set state = 'paused' where id = $1`, [task.id]);
  }
  return task;
}

/** Nothing of the page sticks out sideways. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const reach = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    scrollX: window.scrollX,
  }));
  expect(reach.scrollWidth).toBeLessThanOrEqual(reach.innerWidth);
  expect(reach.scrollX).toBe(0);
}

async function widthOf(locator: Locator): Promise<number> {
  return (await locator.boundingBox())?.width ?? 0;
}

/** Width and height, rounded; polled, as a drawer or window grows into place. */
async function sizeOf(locator: Locator): Promise<[number, number]> {
  const box = await locator.boundingBox();
  return [Math.round(box?.width ?? 0), Math.round(box?.height ?? 0)];
}

test("the next step has a full line of its own, and its window closes with Back", async ({
  page,
}) => {
  const task = await seededTask(page, "Phone next step");
  await page.goto(`/tasks/${task.id}`);
  const bar = page.getByRole("region", { name: "Controls" });
  const next = bar.getByRole("button", { name: "Reopen…", exact: true });
  await expect(next).toBeVisible();

  await page.screenshot({ path: path.join(SCREENSHOTS, "phone-390-task-head.png") });
  const box = await next.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  for (const button of await bar.locator(".control-bar-hold button").all()) {
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(await widthOf(button));
  }
  expect(box?.width ?? 0).toBeGreaterThan(300);

  await next.click();
  const dialog = page.getByRole("dialog", { name: `Reopen ${task.title}?` });
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
});

test("More lists Go to, and the head has no Browse files link", async ({ page }) => {
  const task = await seededTask(page, "Phone more");
  await page.goto(`/tasks/${task.id}`);
  await expect(page.getByRole("region", { name: "Controls" })).toBeVisible();
  await expect(page.locator(".task-head").getByRole("link", { name: "Browse files" })).toHaveCount(
    0,
  );

  await page.getByRole("button", { name: `More for ${task.title}` }).click();
  const sheet = page.getByRole("dialog", { name: task.title, exact: true });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Go to", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Browse files" })).toBeVisible();
});

test("Stage history opened from the address closes with one Back, which takes taskThread off", async ({
  page,
}) => {
  const task = await seededTask(page, "Phone history");
  const [planRun] = await queryOfficeDatabase(
    `select id from stage_runs where task_id = $1 and stage_key = 'plan'`,
    [task.id],
  );
  await page.goto(`/tasks/${task.id}?taskThread=${String(planRun?.["id"])}`);
  const history = page.getByRole("dialog", { name: /^Stage history: Plan/ });
  await expect(history).toBeVisible();
  await expect.poll(() => sizeOf(history)).toEqual([390, 844]);

  await page.goBack();
  await expect(history).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
});

test("the tabs set recordTab in the address", async ({ page }) => {
  const task = await seededTask(page, "Phone tabs");
  await page.goto(`/tasks/${task.id}`);

  const changes = page.getByRole("tab", { name: /^Changes/ });
  expect((await changes.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await changes.click();
  await expect(page).toHaveURL(/recordTab=changes/);

  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page).not.toHaveURL(/recordTab=changes/);
  await expectNoSidewaysScroll(page);
});

test("a tab past the row's end is whole in view when its address is opened, and as the row narrows", async ({
  page,
}) => {
  const task = await seededTask(page, "Task tab in view");
  await page.goto(`/tasks/${task.id}?recordTab=history`);

  const history = page.getByRole("tab", { name: "History" });
  const row = page.getByRole("tablist").filter({ has: history });
  // Its pixels past either end of the row; the row itself may be below the fold.
  const cutOff = async (): Promise<number> => {
    const [tab, shown] = await Promise.all([history.boundingBox(), row.boundingBox()]);
    if (!tab || !shown) return Infinity;
    return Math.max(shown.x - tab.x, tab.x + tab.width - (shown.x + shown.width), 0);
  };
  await expect(page.getByRole("region", { name: "History" })).toBeVisible();
  await expect.poll(cutOff).toBeLessThan(1);

  await page.setViewportSize({ width: 320, height: 844 });
  await expect.poll(cutOff).toBeLessThan(1);
});

test("a diff with a long line scrolls inside its own box, and the page doesn't", async ({
  page,
}) => {
  const task = await seededTask(page, "Phone diff");
  // With its worktree the Task has editor links, which a phone hides.
  addTaskWorktree(repository, task.id, taskWorktreePath(task.projectId, task.id));
  await page.goto(`/tasks/${task.id}?recordTab=changes`);
  await page.getByRole("button", { name: /long-line\.ts/ }).click();

  const diff = page.locator(".unified-diff");
  await expect(diff).toBeVisible();
  const reach = await diff.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(reach.scrollWidth).toBeGreaterThan(reach.clientWidth);
  expect(await widthOf(diff)).toBeLessThanOrEqual(390);
  await diff.evaluate((element) => element.scrollTo({ left: 200 }));
  expect(await diff.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await expectNoSidewaysScroll(page);
  await expect(page.locator(".changes-open")).toHaveCount(1);
  await expect(page.locator(".changes-open-file")).toHaveCount(1);
  await expect(page.getByRole("link", { name: /in (the )?editor$/ })).toHaveCount(0);
});

test("the rail scrolls in its own box with the current Stage centred", async ({ page }) => {
  const task = await seededTask(page, "Phone rail", "paused");
  await page.goto(`/tasks/${task.id}`);
  const rail = page.getByRole("region", { name: /^Pipeline · / });
  const scroller = rail.locator(".pipeline-rail-scroll");
  const current = rail.locator('[aria-current="step"]');
  await expect(current).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS, "phone-390-task-rail.png") });

  const reach = await scroller.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(reach.scrollWidth).toBeGreaterThan(reach.clientWidth);
  await expect
    .poll(async () => {
      const view = await scroller.boundingBox();
      const stage = await current.boundingBox();
      return Math.abs(
        (stage?.x ?? 0) + (stage?.width ?? 0) / 2 - ((view?.x ?? 0) + (view?.width ?? 0) / 2),
      );
    })
    .toBeLessThan(40);
  await expectNoSidewaysScroll(page);
});

test("the conversation opens full screen from its button, and closes with its button and with Back", async ({
  page,
}) => {
  const task = await seededTask(page, "Phone conversation");
  await page.goto(`/tasks/${task.id}`);
  const handle = page.getByRole("button", { name: /^Conversation/ });
  await expect(handle).toBeVisible();

  await handle.click();
  const drawer = page.getByRole("complementary", { name: "Conversation" });
  await expect(drawer).toBeVisible();
  await expect.poll(() => sizeOf(drawer)).toEqual([390, 844]);

  await page.getByRole("button", { name: "Close the conversation" }).click();
  await expect(drawer).toBeHidden();

  await handle.click();
  await expect(drawer).toBeVisible();
  await page.goBack();
  await expect(drawer).toBeHidden();
});
