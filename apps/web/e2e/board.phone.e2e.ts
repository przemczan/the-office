import { expect, test, type Locator, type Page } from "@playwright/test";
import { projectSchema, taskSchema, type Project, type Task } from "@the-office/contracts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// The Work board at 390x844 (the `phone` project): one column at a time, chosen by chips or a
// swipe; a Task changes state through its card's sheet; Reorder moves a card with buttons; the
// filters are in a sheet; and Back closes what is open.
test.use({ colorScheme: "light" });

let repository: TemporaryRepository;

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

async function addedProject(page: Page, name: string, label: string): Promise<Project> {
  // A retry's Project is its own: the first try's, of the same name, stays on the board.
  const { retry } = test.info();
  const response = await page.request.post("/api/projects", {
    data: {
      name: retry === 0 ? name : `${name} (try ${retry + 1})`,
      path: repository.path,
      baseBranch: "main",
      mark: { label, colour: "teal" },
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

async function createdTask(
  page: Page,
  project: Project,
  title: string,
  priority = "normal",
): Promise<Task> {
  const response = await page.request.post("/api/tasks", {
    data: { title, projectId: project.id, priority },
  });
  expect(response.status()).toBe(201);
  return taskSchema.parse(await response.json());
}

async function choosePipeline(page: Page, task: Task): Promise<void> {
  const response = await page.request.put(`/api/tasks/${task.id}/pipeline`, {
    data: { pipelineId: "full" },
  });
  expect(response.status()).toBe(200);
}

/** The board's save of a card's place. */
async function placeSaved(page: Page): Promise<void> {
  const saved = await page.waitForResponse(
    (response) =>
      /\/api\/tasks\/[^/]+\/place$/.test(response.url()) && response.request().method() === "PUT",
  );
  expect(saved.ok()).toBe(true);
}

function column(page: Page, state: string): Locator {
  return page.getByRole("region", { name: state, exact: true });
}

/** The titles of a column's cards in the Project, top to bottom. */
async function titlesIn(page: Page, state: string, titles: readonly string[]): Promise<string[]> {
  const shown = await column(page, state)
    .getByRole("article")
    .evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label") ?? ""));
  return shown.filter((title) => titles.includes(title));
}

/** The board, narrowed to the Project, as the board holds the Tasks of every test alongside. */
async function openBoardOf(page: Page, project: Project): Promise<void> {
  await page.goto("/work");
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();
  // The filter's sheet or list closes on its own choice; wait for the board to show.
  await expect(page.getByRole("tablist", { name: "Board columns" })).toBeVisible();
}

function chip(page: Page, name: string): Locator {
  return page.getByRole("tab", { name: new RegExp(`^${name}\\b`) });
}

test("a column chip scrolls to its column, and a swipe back selects the one it lands on", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone chips", "PC");
  await createdTask(page, project, "Chip first");
  await openBoardOf(page, project);
  await expect(chip(page, "Backlog")).toHaveAttribute("aria-selected", "true");

  await chip(page, "In progress").click();
  await expect(chip(page, "In progress")).toHaveAttribute("aria-selected", "true");
  await expect(chip(page, "Backlog")).toHaveAttribute("aria-selected", "false");
  await expect(column(page, "In progress")).toBeInViewport({ ratio: 0.9 });

  await page.locator(".board").evaluate((board) => board.scrollTo({ left: 0 }));
  await expect(chip(page, "Backlog")).toHaveAttribute("aria-selected", "true");
  await expect(column(page, "Backlog")).toBeInViewport({ ratio: 0.9 });
});

test("a card's sheet marks a Task Ready", async ({ page }) => {
  const project = await addedProject(page, "Phone ready", "PR");
  const task = await createdTask(page, project, "Phone mark ready");
  for (const [method, part, data] of [
    ["PUT", "plan", { plan: "Do it." }],
    ["PUT", "definition-of-done", { definitionOfDone: ["It is done."] }],
    ["POST", "plan/confirm", {}],
    ["POST", "definition-of-done/confirm", {}],
  ] as const) {
    const response = await page.request.fetch(`/api/tasks/${task.id}/${part}`, { method, data });
    expect(response.ok()).toBe(true);
  }
  await choosePipeline(page, task);
  await openBoardOf(page, project);

  await page.getByRole("button", { name: `More for ${task.title}` }).click();
  const sheet = page.getByRole("dialog", { name: task.title });
  await expect(sheet).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  // Mark Ready waits for the Task's readiness to be read.
  await sheet.getByRole("button", { name: "Mark Ready" }).click();

  await chip(page, "Ready").click();
  await expect(column(page, "Ready").getByRole("article", { name: task.title })).toBeVisible();
});

test("Reorder moves a card with buttons, keeps the order, and ends on Done or Back", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone reorder", "RO");
  const titles = ["Reorder first", "Reorder second", "Reorder third"];
  for (const title of titles) await createdTask(page, project, title);
  await openBoardOf(page, project);
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(titles);

  const backlog = column(page, "Backlog");
  const third = backlog.getByRole("article", { name: "Reorder third" });
  await third.getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("button", { name: "Reorder Backlog" }).click();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  await expect(third.getByRole("button", { name: /^More for/ })).toHaveCount(0);

  for (let step = 0; step < 2; step++) {
    const placed = placeSaved(page);
    await third.getByRole("button", { name: /^Move up/ }).click();
    await placed;
  }
  await expect
    .poll(() => titlesIn(page, "Backlog", titles))
    .toEqual(["Reorder third", "Reorder first", "Reorder second"]);
  await expect(third.getByRole("button", { name: /^Move up/ })).toBeDisabled();

  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(third.getByRole("button", { name: /^Move up/ })).toHaveCount(0);
  await page.reload();
  await expect
    .poll(() => titlesIn(page, "Backlog", titles))
    .toEqual(["Reorder third", "Reorder first", "Reorder second"]);

  // Back ends Reorder, too.
  await page.getByRole("button", { name: "More for Reorder first" }).click();
  await page.getByRole("button", { name: "Reorder Backlog" }).click();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);

  // Choosing another column ends Reorder for good: coming back to Backlog doesn't bring it back.
  await page.getByRole("button", { name: "More for Reorder first" }).click();
  await page.getByRole("button", { name: "Reorder Backlog" }).click();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  await chip(page, "Planning").click();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);
  await chip(page, "Backlog").click();
  await expect(chip(page, "Backlog")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);
});

test("grouped by Initiative, the chips show one column at a time across the groups", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone grouped", "PG");
  const task = await createdTask(page, project, "Grouped ready");
  for (const [method, part, data] of [
    ["PUT", "plan", { plan: "Do it." }],
    ["PUT", "definition-of-done", { definitionOfDone: ["It is done."] }],
    ["POST", "plan/confirm", {}],
    ["POST", "definition-of-done/confirm", {}],
  ] as const) {
    const response = await page.request.fetch(`/api/tasks/${task.id}/${part}`, { method, data });
    expect(response.ok()).toBe(true);
  }
  await choosePipeline(page, task);
  const ready = await page.request.post(`/api/tasks/${task.id}/ready`, { data: {} });
  expect(ready.ok()).toBe(true);
  await openBoardOf(page, project);

  await page.getByRole("button", { name: /^Filters\s*\d*$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filter the board" });
  await sheet.getByText("Group by Initiative", { exact: true }).click();
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await expect(sheet).toHaveCount(0);

  const cell = (state: string): Locator =>
    page.getByRole("region", { name: `${state}, No Initiative`, exact: true });
  await expect(chip(page, "Backlog")).toHaveAttribute("aria-selected", "true");
  await expect(cell("Backlog")).toBeInViewport({ ratio: 0.9 });

  await chip(page, "Ready").click();
  await expect(chip(page, "Ready")).toHaveAttribute("aria-selected", "true");
  await expect(cell("Ready")).toBeInViewport({ ratio: 0.9 });
  await expect(cell("Ready").getByRole("article", { name: task.title })).toBeInViewport();
  await expect(cell("Backlog")).not.toBeInViewport();
  // The group's head stays in the visible part as the groups scroll sideways.
  await expect(
    page.getByRole("region", { name: "No Initiative", exact: true }).locator(".group-head"),
  ).toBeInViewport({ ratio: 0.9 });
});

test("the Filters sheet narrows the board by priority as it closes, by Done or by Back", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone filters", "PF");
  await createdTask(page, project, "Filter high one", "high");
  await createdTask(page, project, "Filter normal one");
  const titles = ["Filter high one", "Filter normal one"];
  await openBoardOf(page, project);
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(titles);
  const filtersButton = page.getByRole("button", { name: /^Filters\s*\d*$/ });
  const sheet = page.getByRole("dialog", { name: "Filter the board" });

  await filtersButton.click();
  await sheet.getByRole("button", { name: "High" }).click();
  await expect(sheet).toContainText("1 Task match");
  await sheet.getByRole("button", { name: "Done", exact: true }).click();

  await expect(sheet).toHaveCount(0);
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(["Filter high one"]);
  await expect(filtersButton.locator("b")).toHaveText("1");
  expect(page.url()).toContain("priority=high");

  // Back closes the sheet and keeps what was chosen in it.
  await filtersButton.click();
  await sheet.getByRole("button", { name: "High" }).click();
  await sheet.getByRole("button", { name: "Low" }).click();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/priority=low/);
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual([]);
});

test("Work doesn't scroll sideways at a phone's width", async ({ page }) => {
  await page.goto("/work");
  await expect(page.getByRole("tablist", { name: "Board columns" })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a card's plain marks show no grey button background on a screen without hover", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone marks", "PM");
  const task = await createdTask(page, project, "Phone plain marks");
  await openBoardOf(page, project);

  const marks = page.getByRole("article", { name: task.title }).locator("button.plain-mark");
  await expect(marks.first()).toBeVisible();
  const backgrounds = await marks.evaluateAll((buttons) =>
    buttons.map((button) => getComputedStyle(button).backgroundColor),
  );
  for (const background of backgrounds) expect(background).toBe("rgba(0, 0, 0, 0)");
});
