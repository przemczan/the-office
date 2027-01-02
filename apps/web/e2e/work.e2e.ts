import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  accountSchema,
  attachmentSchema,
  historySchema,
  decisionListSchema,
  ideaSchema,
  initiativeSchema,
  pipelineSchema,
  projectSchema,
  presetListSchema,
  recordPath,
  roleListSchema,
  roleSchema,
  taskListSchema,
  taskSchema,
  type Attachment,
  type CiRunList,
  type DecisionFormAnswer,
  type DecisionQuestion,
  type Idea,
  type Initiative,
  type NewProject,
  type Project,
  type Stage,
  type StageRun,
  type StartRequest,
  type Task,
  type TaskStage,
  type TaskSummary,
  type TaskStages,
  type TaskTimeline,
  type TimelineStretch,
} from "@the-office/contracts";
import { dragByMouse } from "./drag-by-mouse.ts";
import { taskWorktreePath } from "./office-data.ts";
import { E2E_USER } from "./e2e-user.ts";
import { queryOfficeDatabase } from "./office-database.ts";
import {
  addTaskWorktree,
  commitOnTaskBranch,
  createTemporaryRepository,
  createTemporaryRepositoryWithRemote,
  fileOnRemote,
  type TemporaryRepository,
  type TemporaryRepositoryWithRemote,
} from "./temporary-repository.ts";
import { openPipelinePicker, pickPipeline } from "./pipeline-picker.ts";
import { chooseProject } from "./project-picker.ts";
import {
  addedBasePipeline,
  addedProjectPipeline,
  flaggedBrokenBeforeUpdate,
} from "./project-pipelines.ts";
import { seedInitiative } from "./seeded-initiative.ts";
import { createFromTopBar } from "./top-bar.ts";
import { screenshotScenario } from "./task-screenshots.ts";

/** Saved on every run, for a person to compare with the click-through's. */
const SCREENSHOTS = path.resolve(import.meta.dirname, "../e2e-results/screenshots");
let repository: TemporaryRepository;
/** Start past the Office-wide and Project limits, which the Tasks of the tests alongside share. */
const START_PAST_LIMITS: StartRequest = { onLimits: "start-anyway" };

test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

/** Adds a Project through the API; every test has its own, as the board holds them all. */
async function addedProject(
  page: Page,
  name: string,
  label: string,
  repositoryPath = repository.path,
): Promise<Project> {
  // A retry's Project is its own: the first try's, of the same name, stays on the board.
  const { retry } = test.info();
  const newProject: NewProject = {
    name: retry === 0 ? name : `${name} (try ${retry + 1})`,
    path: repositoryPath,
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
      {
        key: "lint",
        name: "Lint",
        kind: "lint",
        commandLine: "npm run lint",
        rerunCommandLine: "",
      },
      { key: "test", name: "Test", kind: "test", commandLine: "npm test", rerunCommandLine: "" },
    ],
    installInputs: [],
    publishingMode: "push-and-pull-request",
    defaultPipeline: "full",
  };
  const response = await page.request.post("/api/projects", { data: newProject });
  expect(response.status()).toBe(201);
  return projectSchema.parse(await response.json());
}

async function createdTask(page: Page, project: Project, title: string): Promise<Task> {
  const response = await page.request.post("/api/tasks", {
    data: { title, projectId: project.id, priority: "normal" },
  });
  expect(response.status()).toBe(201);
  return taskSchema.parse(await response.json());
}

/** Gives the Task a Pipeline, which a new Task has none of until it is chosen. */
async function choosePipeline(page: Page, task: Task, pipelineId = "full"): Promise<void> {
  const response = await page.request.put(`/api/tasks/${task.id}/pipeline`, {
    data: { pipelineId },
  });
  expect(response.status()).toBe(200);
}

/** A Thread of the Task, seeded with the messages. */
async function seedThread(
  taskId: string,
  title: string,
  messages: readonly Record<string, unknown>[],
): Promise<string> {
  const threadId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into threads (id, home_kind, home_id, role_key, title, state, tokens, started_at)
     values ($1, 'task', $2, 'planner', $3, 'waiting', $4, now())`,
    [threadId, taskId, title, { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }],
  );
  for (const message of messages) {
    await queryOfficeDatabase(
      `insert into thread_messages (id, thread_id, body, at) values ($1, $2, $3, now())`,
      [crypto.randomUUID(), threadId, { roleKey: "planner", ...message }],
    );
  }
  return threadId;
}

/** Messages enough for a Thread's list to scroll. */
const SCROLLING_MESSAGES = Array.from({ length: 20 }, () => ({
  kind: "person",
  text: "Enough words to take a line or two in the column, as a real log would read.",
}));

/** A Thread of the person's on the Task, waiting. */
async function seedWaitingThread(taskId: string, roleKey: string): Promise<string> {
  const threadId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into threads (id, home_kind, home_id, role_key, state, tokens, started_at)
     values ($1, 'task', $2, $3, 'waiting', $4, now())`,
    [threadId, taskId, roleKey, { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }],
  );
  return threadId;
}

/** The board's save of a dragged card's place, which it shows before the service has it. */
async function placeSaved(page: Page): Promise<void> {
  const saved = await page.waitForResponse(
    (response) =>
      /\/api\/tasks\/[^/]+\/place$/.test(response.url()) && response.request().method() === "PUT",
  );
  expect(saved.ok()).toBe(true);
}

/**
 * Sets the Thread's state, then reloads: the board reads who is working again on a turn's or a
 * Decision's events, which only a session raises, and none comes from the seeded state.
 */
async function moveThreadTo(
  page: Page,
  threadId: string,
  state: "answering" | "waiting",
): Promise<void> {
  await queryOfficeDatabase(`update threads set state = $2 where id = $1`, [threadId, state]);
  await page.reload();
}

/** What the page's CSS animations move, sorted: anything but transform and opacity repaints each frame. */
function animatedProperties(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const notProperties = new Set(["offset", "computedOffset", "easing", "composite"]);
    const properties = document
      .getAnimations()
      .filter((animation) => animation instanceof CSSAnimation)
      .flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes())
      .flatMap((keyframe) => Object.keys(keyframe))
      .filter((property) => !notProperties.has(property));
    return [...new Set(properties)].toSorted();
  });
}

/**
 * Waits until every animation that ends has ended, such as the palette's transitions. Endless ones,
 * like the Needs you figure's pulse while something waits, never end, so they are left running.
 */
async function animationsSettled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((animation) => animation.effect?.getComputedTiming().iterations === Infinity),
  );
}

/** An element's words, its height, and how far they run past it. Runs in the browser. */
function sizeOf(shown: Element): {
  words: string | null;
  height: number;
  overflow: { across: number; down: number };
} {
  return {
    words: shown.textContent,
    height: shown.clientHeight,
    overflow: {
      across: shown.scrollWidth - shown.clientWidth,
      down: shown.scrollHeight - shown.clientHeight,
    },
  };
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

test("the conversation's foot stays in the window beside the record, and a Thread of only tool activity says so", async ({
  page,
}) => {
  const project = await addedProject(page, "Conversation fit", "CF");
  const task = await createdTask(page, project, "A long conversation");
  const words = "Enough words to take a line or two in the column, as a real log would read.";
  await seedThread(
    task.id,
    "Long",
    Array.from({ length: 40 }, () => ({ kind: "person", text: words })),
  );
  await page.goto(`/tasks/${task.id}`);

  const conversation = page.getByRole("complementary", { name: "Conversation" });
  const pageScroller = page.locator(".shell-main");
  const footBottom = async (): Promise<number> => {
    const box = await conversation.boundingBox();
    if (box === null) throw new Error("The conversation shows.");
    return box.y + box.height;
  };
  await expect(conversation.getByText(words).first()).toBeVisible();
  await pageScroller.evaluate((view) => view.scrollTo({ top: view.scrollHeight }));
  await expect.poll(footBottom).toBeLessThanOrEqual(900);
  await pageScroller.evaluate((view) => view.scrollTo({ top: 0 }));
  await expect.poll(async () => (await conversation.boundingBox())?.height).toBeGreaterThan(300);

  const hidden = "Tool activity is hidden. Turn on Details to see it.";
  const toolsOnly = await createdTask(page, project, "Only tool activity");
  await seedThread(
    toolsOnly.id,
    "Reading",
    Array.from({ length: 3 }, (_, index) => ({
      kind: "tool-activity",
      tool: "Read",
      summary: `Read file ${index}`,
    })),
  );
  await page.goto(`/tasks/${toolsOnly.id}`);
  await expect(conversation.getByText(hidden)).toHaveCount(1);
  await conversation.getByRole("group", { name: "Details" }).getByRole("switch").click();
  const fold = conversation.getByText("3 tool calls");
  await expect(fold).toBeVisible();
  await expect(conversation.locator(".tool-call-latest")).toHaveText("Read Read file 2");
  await expect(conversation.getByText(hidden)).toHaveCount(0);
  await fold.click();
  await expect(conversation.getByText("Read file 0")).toBeVisible();
});

test("a tool call's command shows whole in a narrow window, and only a very long one scrolls", async ({
  page,
}) => {
  const project = await addedProject(page, "Whole commands", "WC");
  const task = await createdTask(page, project, "Commands to read");
  const severalLines = "git status\ngit log --oneline -5";
  const veryLong = Array.from({ length: 80 }, (_, line) => `echo line ${line}`).join("\n");
  const unbroken = `npx vitest run ${"apps/service/src/a.test.ts,".repeat(12)}`;
  await seedThread(task.id, "Commands", [
    ...SCROLLING_MESSAGES,
    ...[severalLines, unbroken, veryLong].map((summary) => ({
      kind: "tool-activity",
      tool: "Bash",
      summary,
    })),
  ]);
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto(`/tasks/${task.id}`);
  const handle = page.getByRole("button", { name: /^Conversation/ });
  await handle.click();
  const conversation = page.getByRole("complementary", { name: "Conversation" });
  const details = conversation.getByRole("group", { name: "Details" }).getByRole("switch");
  await details.click();

  await conversation.getByText("3 tool calls").click();
  const commands = conversation.locator(".tool-calls .message-summary");
  await expect(commands).toHaveCount(3);
  const [lines, wrapped, scrolling] = await Promise.all(
    (await commands.all()).map((command) => command.evaluate(sizeOf)),
  );
  expect([lines?.words, wrapped?.words, scrolling?.words]).toEqual([
    severalLines,
    unbroken,
    veryLong,
  ]);
  expect(lines?.overflow).toEqual({ across: 0, down: 0 });
  expect(wrapped?.overflow).toEqual({ across: 0, down: 0 });
  expect(wrapped?.height).toBeGreaterThan(lines?.height ?? Infinity);
  expect(scrolling?.overflow.across).toBe(0);
  expect(scrolling?.overflow.down).toBeGreaterThan(0);
  expect(scrolling?.height).toBe(320);
  await commands.last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-380-whole-commands.png") });

  // With Details off the latest command folds to one row beside "is working", and opens to it whole.
  await queryOfficeDatabase(`update threads set state = 'answering' where home_id = $1`, [task.id]);
  try {
    await page.reload();
    await handle.click();
    await details.click();
    const working = conversation.locator(".message-answering");
    const fold = working.locator("details");
    const closedLine = await fold.locator(".tool-call-latest").evaluate(sizeOf);
    const closedRow = await working.evaluate(sizeOf);
    expect(closedLine.overflow.across).toBeGreaterThan(0);
    expect(closedLine.overflow.down).toBe(0);
    expect(closedRow.overflow).toEqual({ across: 0, down: 0 });
    expect(closedRow.height).toBeLessThan(2 * closedLine.height);
    await expect(fold.locator(".message-summary")).toBeHidden();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-380-working-closed.png") });

    const pageScroller = page.locator(".shell-main");
    const pageTop = await pageScroller.evaluate((view) => view.scrollTop);
    await fold.locator("summary").click();
    const whole = fold.locator(".message-summary");
    await expect(whole).toBeInViewport({ ratio: 1 });
    const opened = await whole.evaluate(sizeOf);
    expect(opened.words).toBe(veryLong);
    expect(opened.overflow.across).toBe(0);
    expect(opened.height).toBe(320);
    expect(await pageScroller.evaluate((view) => view.scrollTop)).toBe(pageTop);
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-380-working-open.png") });
  } finally {
    await queryOfficeDatabase(`update threads set state = 'waiting' where home_id = $1`, [task.id]);
  }
});

test("a tool call opened at the end of a Stage's Thread comes into view, the page around it still", async ({
  page,
}) => {
  const project = await addedProject(page, "Working fold", "WF");
  const task = await createdTask(page, project, "A Task on a long command");
  await choosePipeline(page, task);
  const command = Array.from({ length: 12 }, (_, line) => `echo line ${line}`).join("\n");
  const threadId = await seedThread(task.id, "Long command", [
    ...SCROLLING_MESSAGES,
    { kind: "tool-activity", tool: "Bash", summary: command },
  ]);
  const noTokens = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
  const stages: TaskStages = {
    stages: [
      {
        stage: {
          kind: "agent",
          key: "implement",
          name: "Implement",
          optional: false,
          role: "planner",
          brief: "Do it.",
          session: "fresh",
          budget: 100_000,
        },
        state: "running",
        tokens: noTokens,
        wentBack: null,
        runs: [{ ...aStageRun(1, at(0), null), threadId, session: "fresh" }],
      },
    ],
    editedForTask: false,
    lockedStages: 1,
    testResults: [],
    definitionOfDoneMet: [],
    definitionOfDoneYours: [],
    definitionOfDoneOutOfReach: [],
    gatesCheckingDefinitionOfDone: [],
  };
  await page.route(`**/api/tasks/${task.id}/stages`, (route) => route.fulfill({ json: stages }));
  await queryOfficeDatabase(`update threads set state = 'answering' where id = $1`, [threadId]);
  try {
    await page.goto(`/tasks/${task.id}`);
    await page
      .getByRole("region", { name: /^Pipeline · / })
      .getByRole("button", { name: "Implement", exact: true })
      .click();
    const history = page.getByRole("dialog", { name: /^Stage history: Implement/ });
    await history.getByRole("tab", { name: "Thread" }).click();

    const fold = history.locator(".message-answering details");
    const pageScroller = page.locator(".shell-main");
    const pageTop = await pageScroller.evaluate((view) => view.scrollTop);
    await fold.locator("summary").click();
    const whole = fold.locator(".message-summary");
    await expect(whole).toBeInViewport({ ratio: 1 });
    expect(await whole.textContent()).toBe(command);
    expect(await pageScroller.evaluate((view) => view.scrollTop)).toBe(pageTop);
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-stage-thread-working-open.png"),
    });
  } finally {
    await queryOfficeDatabase(`update threads set state = 'waiting' where id = $1`, [threadId]);
  }
});

test(
  "the user captures an Idea from Now in a few keystrokes",
  { tag: "@smoke" },
  async ({ page }) => {
    await page.goto("/now");

    await page.getByRole("button", { name: "Create", exact: true }).click();
    const create = page.getByRole("dialog", { name: "New Task" });
    // The switch between a Task and an Idea heads the window; the Task's Kind has tabs of its own.
    await expect(create.getByRole("tablist").first().getByRole("tab")).toHaveText(["Task", "Idea"]);
    await expect(create.getByRole("tab", { name: "Task" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-create.png") });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await createFromTopBar(page, "Idea");
    await page.keyboard.type("Nightly dependency updates");
    await page.keyboard.press("Enter");

    await expect(page.getByText("Idea captured: Nightly dependency updates.")).toBeVisible();
    await page.goto("/work/ideas");
    const card = page.getByRole("article", { name: "Nightly dependency updates" });
    await expect(card.getByText("Office-wide")).toBeVisible();
    await expect(card.getByText(/You captured it/)).toBeVisible();
  },
);

test("an Idea names the user who captured it: You on the user's own, another user by name", async ({
  page,
}) => {
  const capture = async (title: string): Promise<Idea> => {
    const captured = await page.request.post("/api/ideas", {
      data: { title, notes: "", projectId: null },
    });
    expect(captured.status()).toBe(201);
    return ideaSchema.parse(await captured.json());
  };
  const own = await capture("Ideas name their user");
  expect(own.capturedBy).toEqual({
    kind: "user",
    user: { userId: expect.any(String), name: E2E_USER.name },
  });
  // A second user can't be added from the UI yet, so their Idea is written as theirs here.
  const theirs = await capture("Ann's Idea about release notes");
  await queryOfficeDatabase(`update ideas set captured_by = $2 where id = $1`, [
    theirs.id,
    JSON.stringify({ kind: "user", user: { userId: crypto.randomUUID(), name: "Ann Lee" } }),
  ]);

  await page.goto("/work/ideas");

  const ownCard = page.getByRole("article", { name: "Ideas name their user" });
  await expect(ownCard.getByText(/You captured it/)).toBeVisible();
  await expect(ownCard.getByText(E2E_USER.name)).toHaveCount(0);
  const theirCard = page.getByRole("article", { name: "Ann's Idea about release notes" });
  await expect(theirCard.getByText(/Ann Lee captured it/)).toBeVisible();
  await theirCard.scrollIntoViewIfNeeded();
  await screenshotScenario(page, "ideas-captured-by-user");
});

test("the user edits an Idea not yet shaped from its card", async ({ page }) => {
  const captured = await page.request.post("/api/ideas", {
    data: { title: "Weekly usage digest", notes: "", projectId: null },
  });
  expect(captured.status()).toBe(201);
  await page.goto("/work/ideas");

  await page
    .getByRole("article", { name: "Weekly usage digest" })
    .getByRole("button", { name: "More for Weekly usage digest" })
    .click();
  await page.getByRole("menu").getByRole("button", { name: "Edit…" }).click();
  const edit = page.getByRole("dialog").filter({ hasText: "Edit the Idea" });
  await expect(edit.getByLabel("Idea")).toHaveValue("Weekly usage digest");
  await edit.getByLabel("Idea").fill("Monthly usage digest");
  await edit.getByLabel("Notes").fill("Sent on the first of each month.");
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-idea-edit.png") });
  await edit.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Idea saved: Monthly usage digest.")).toBeVisible();
  const card = page.getByRole("article", { name: "Monthly usage digest" });
  await expect(card.getByText("Sent on the first of each month.")).toBeVisible();
});

test("an Idea's link opens Ideas at its card, marked", async ({ page }) => {
  const captured = await page.request.post("/api/ideas", {
    data: { title: "Linked Idea for the night shift", notes: "", projectId: null },
  });
  expect(captured.status()).toBe(201);
  const { id: ideaId } = ideaSchema.parse(await captured.json());

  await page.goto(recordPath({ kind: "idea", ideaId }));

  await expect(
    page.getByRole("article", { name: "Linked Idea for the night shift" }),
  ).toHaveAttribute("aria-current", "true");
});

test("an Idea with Attachments is shaped into a Task in Backlog, and another is dropped", async ({
  page,
}) => {
  const project = await addedProject(page, "Usage reports", "UR");
  await page.goto(`/projects/${project.id}`);

  await createFromTopBar(page, "Idea");
  const capture = page.getByRole("dialog").filter({ hasText: "Capture an Idea" });
  await capture.getByLabel("Idea").fill("Export usage as CSV");
  await capture.getByLabel("Notes").fill("Monthly, per Project, for the accountant.");
  await capture.getByRole("button", { name: "Add", exact: true }).click();
  await capture.getByRole("button", { name: "Upload files" }).click();
  await capture.getByLabel("File to attach").setInputFiles({
    name: "format.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# CSV format\n\nOne row per day."),
  });
  await capture.getByText("Link", { exact: true }).click();
  await capture.getByLabel("Address").fill("https://example.com/csv");
  await capture.getByLabel("Name").fill("CSV conventions");
  await capture.getByRole("button", { name: "Add the link" }).click();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-idea-capture.png") });
  await capture.getByLabel("Idea").press("Enter");
  await expect(page.getByText("Idea captured: Export usage as CSV.")).toBeVisible();

  await page.goto("/work/ideas");
  const card = page.getByRole("article", { name: "Export usage as CSV" });
  await expect(card.getByText("Usage reports")).toBeVisible();
  await expect(card.getByRole("link", { name: "CSV conventions" })).toHaveAttribute(
    "href",
    "https://example.com/csv",
  );
  await card.getByRole("button", { name: "format.md" }).click();
  const format = page.getByRole("dialog").filter({ hasText: "format.md" });
  await expect(format.getByRole("heading", { name: "CSV format" })).toBeVisible();
  await expect(format).not.toContainText("# CSV format");
  await expect(format).toContainText("One row per day.");
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-document.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-document.png") });
  await page.emulateMedia({ colorScheme: "light" });
  await page
    .getByRole("dialog")
    .filter({ hasText: "format.md" })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-ideas.png") });

  await card.getByRole("button", { name: "Shape into a Task", exact: true }).click();
  await expect(page.getByText("Export usage as CSV is a Task in Backlog.")).toBeVisible();
  // Other files' Ideas may have become Tasks already, so this one's row is named in full.
  await expect(page.getByText("· became Export usage as CSV")).toBeVisible();

  await createFromTopBar(page, "Idea");
  await page.keyboard.type("Voice notes to the Office Manager");
  await page.keyboard.press("Enter");
  const dropped = page.getByRole("article", { name: "Voice notes to the Office Manager" });
  await dropped.getByRole("button", { name: "More for Voice notes to the Office Manager" }).click();
  await page.getByRole("menu").getByRole("button", { name: "Drop" }).click();
  await expect(dropped).toHaveCount(0);
  await page.getByText(/^Dropped · /).click();
  await expect(page.getByText("Voice notes to the Office Manager", { exact: true })).toBeVisible();

  await page.goto("/work");
  const task = column(page, "Backlog").getByRole("article", { name: "Export usage as CSV" });
  await expect(task.getByText("UR")).toBeVisible();
});

test("dragging a card reorders its column, and the order survives a reload", async ({ page }) => {
  const project = await addedProject(page, "Board order", "BO");
  const titles = ["Order first", "Order second", "Order third"];
  for (const title of titles) await createdTask(page, project, title);
  await page.goto("/work");
  // Only this Project's cards: one added by a test running alongside moves these under the drag.
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(titles);

  const backlog = column(page, "Backlog");
  const placed = placeSaved(page);
  await backlog
    .getByRole("article", { name: "Order third" })
    .dragTo(backlog.getByRole("article", { name: "Order first" }));

  const reordered = ["Order third", "Order first", "Order second"];
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(reordered);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-board.png") });
  await placed;
  await page.reload();
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(reordered);
});

/** A Project of `count` Backlog cards, "<prefix> 1" first, shown alone on the board; gives their titles. */
async function longColumn(
  page: Page,
  name: string,
  prefix: string,
  count: number,
): Promise<string[]> {
  const project = await addedProject(page, name, prefix.slice(0, 2).toUpperCase());
  const titles = Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`);
  for (const title of titles) await createdTask(page, project, title);
  await page.goto("/work");
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(titles);
  return titles;
}

test("cards of a long column drop where the mouse drags them, up or down, and the order holds after a reload", async ({
  page,
}) => {
  const titles = await longColumn(page, "Long column", "Long", 45);
  const card = (title: string): Locator =>
    column(page, "Backlog").getByRole("article", { name: title, exact: true });
  let expected = [...titles];
  // Dragged up, a card lands before the one it is dropped on; dragged down, after it.
  // Both cards of a move are in view at once: the mouse can't reach one off the screen.
  const moves: [string, string][] = [
    ["Long 6", "Long 2"],
    ["Long 3", "Long 8"],
    ["Long 44", "Long 41"],
    ["Long 38", "Long 43"],
    ["Long 41", "Long 45"],
    ["Long 8", "Long 9"],
  ];
  for (const [moving, onto] of moves) {
    const placed = placeSaved(page);
    await dragByMouse(page, card(moving), card(onto));
    const down = expected.indexOf(moving) < expected.indexOf(onto);
    expected = expected.filter((title) => title !== moving);
    expected.splice(expected.indexOf(onto) + (down ? 1 : 0), 0, moving);
    await placed;
    await expect
      .poll(() => titlesIn(page, "Backlog", titles), { message: `${moving} onto ${onto}` })
      .toEqual(expected);
  }
  await page.reload();
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(expected);
});

test("a card's More menu moves it to the top of its column, and not for the first card", async ({
  page,
}) => {
  const titles = await longColumn(page, "Move to top", "Top", 6);
  const backlog = column(page, "Backlog");
  const openMenu = (title: string): Promise<void> =>
    backlog.getByRole("button", { name: `More for ${title}` }).click();

  await openMenu("Top 1");
  await expect(page.getByRole("menuitem", { name: "Move to top" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await openMenu("Top 5");
  const placed = placeSaved(page);
  await page.getByRole("menuitem", { name: "Move to top" }).click();
  await placed;
  const reordered = ["Top 5", "Top 1", "Top 2", "Top 3", "Top 4", "Top 6"];
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(reordered);
  await page.reload();
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(reordered);
});

test("dragging a card near the top edge scrolls the page, so it can be dropped first in a long column", async ({
  page,
}) => {
  const titles = await longColumn(page, "Edge scroll", "Edge", 45);
  const last = column(page, "Backlog").getByRole("article", { name: "Edge 45", exact: true });
  await last.scrollIntoViewIfNeeded();
  const scrolledTo = (): Promise<number> =>
    page.evaluate(() => {
      const scroller = document.querySelector(".shell-main");
      return scroller && scroller.scrollHeight > scroller.clientHeight
        ? scroller.scrollTop
        : (document.scrollingElement?.scrollTop ?? 0);
    });
  const before = await scrolledTo();
  expect(before).toBeGreaterThan(0);

  const box = await last.boundingBox();
  if (!box) throw new Error("The last card isn't in view.");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 20, { steps: 4 });
  // Held near the top of the view: the page scrolls up by itself until the first card shows.
  const scrollerTop = await page.evaluate(
    () => document.querySelector(".shell-main")?.getBoundingClientRect().top ?? 0,
  );
  await page.mouse.move(box.x + box.width / 2, scrollerTop + 12, { steps: 10 });
  const first = column(page, "Backlog").getByRole("article", { name: "Edge 1", exact: true });
  await expect.poll(scrolledTo).toBeLessThan(before);
  await expect(first).toBeInViewport();

  const target = await first.boundingBox();
  if (!target) throw new Error("The first card isn't in view.");
  const placed = placeSaved(page);
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
  await page.mouse.up();
  await placed;
  await expect.poll(async () => (await titlesIn(page, "Backlog", titles))[0]).toBe("Edge 45");
});

/** An Initiative made active in the database, as confirming one needs the CTO's session; gives its id. */
async function seedActiveInitiative(page: Page, name: string, createdAt: string): Promise<string> {
  return seedInitiative(page, name, { state: "active", createdAt });
}

/** A Task in Backlog, part of the Initiative. */
async function seedTaskOf(
  page: Page,
  project: Project,
  title: string,
  initiativeId: string | null,
): Promise<void> {
  const task = await createdTask(page, project, title);
  await queryOfficeDatabase(`update tasks set initiative_id = $2 where id = $1`, [
    task.id,
    initiativeId,
  ]);
}

/** The cards' titles in a group's column, top to bottom. */
function titlesInGroup(page: Page, state: string, group: string): Promise<string[]> {
  return page
    .getByRole("region", { name: `${state}, ${group}`, exact: true })
    .getByRole("article")
    .evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label") ?? ""));
}

test("the board groups by Initiative, kept in its address and remembered, its folds remembered, a card reordering only inside its group", async ({
  page,
}) => {
  const project = await addedProject(page, "Grouped work", "GW");
  const radio = await seedActiveInitiative(page, "Grouped radio", "2026-11-09T10:00:00.000Z");
  const display = await seedActiveInitiative(page, "Grouped display", "2026-11-08T10:00:00.000Z");
  const radioTitles = ["Grouped radio first", "Grouped radio second", "Grouped radio third"];
  for (const title of radioTitles) await seedTaskOf(page, project, title, radio);
  await seedTaskOf(page, project, "Grouped display first", display);
  await seedTaskOf(page, project, "Grouped loose first", null);
  await page.goto("/work");
  // Only this Project's cards, so the groups other tests leave stay out.
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();

  // Exact, as an Initiative's block in a column is a group too.
  const layout = page.getByRole("group", { name: "Layout", exact: true });
  await layout.getByRole("switch").click();
  await expect(page).toHaveURL(/group=initiative/);
  await page.reload();
  await expect(layout.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  const groups = page.locator(".board-group");
  await expect
    .poll(() =>
      groups.evaluateAll((shown) => shown.map((group) => group.getAttribute("aria-label"))),
    )
    .toEqual(["Grouped radio", "Grouped display", "No Initiative"]);
  const radioGroup = page.getByRole("region", { name: "Grouped radio", exact: true });
  await expect(radioGroup.getByText("3 on the board")).toBeVisible();
  await expect(radioGroup.getByText("0 of 3 Tasks done")).toBeVisible();
  await expect(
    radioGroup.getByRole("link", { name: "Open Initiative Grouped radio" }),
  ).toBeVisible();

  const displayGroup = page.getByRole("region", { name: "Grouped display", exact: true });
  const displayFold = displayGroup.getByRole("button", { name: "Grouped display", exact: true });
  await displayFold.click();
  await expect(displayFold).toHaveAttribute("aria-expanded", "false");
  await expect(displayGroup.getByText("Backlog 1", { exact: true })).toBeVisible();
  await expect(displayGroup.getByRole("article")).toHaveCount(0);
  await page.reload();
  await expect(displayFold).toHaveAttribute("aria-expanded", "false");
  await expect(page).not.toHaveURL(/fold/);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-board-grouped.png") });

  const radioBacklog = page.getByRole("region", { name: "Backlog, Grouped radio", exact: true });
  const placed = placeSaved(page);
  await radioBacklog
    .getByRole("article", { name: "Grouped radio third" })
    .dragTo(radioBacklog.getByRole("article", { name: "Grouped radio first" }));
  const reordered = ["Grouped radio third", "Grouped radio first", "Grouped radio second"];
  await expect.poll(() => titlesInGroup(page, "Backlog", "Grouped radio")).toEqual(reordered);
  await placed;

  const looseCard = page
    .getByRole("region", { name: "Backlog, No Initiative", exact: true })
    .getByRole("article", { name: "Grouped loose first" });
  // Both cards in view before the drag: a page scrolled mid-drag can lose the drop.
  await looseCard.scrollIntoViewIfNeeded();
  await radioBacklog.getByRole("article", { name: "Grouped radio first" }).dragTo(looseCard);
  await expect(
    page.getByText(
      "A card moves only within its own group: the board doesn't change a Task's Initiative.",
    ),
  ).toBeVisible();
  await page.reload();
  await expect.poll(() => titlesInGroup(page, "Backlog", "Grouped radio")).toEqual(reordered);
  await expect
    .poll(() => titlesInGroup(page, "Backlog", "No Initiative"))
    .toEqual(["Grouped loose first"]);

  await filterByInitiative(page, "Grouped display");
  await expect(groups).toHaveCount(1);
  // Alone, its group is always open, its name plain.
  await expect(displayGroup.getByRole("article", { name: "Grouped display first" })).toBeVisible();
  await expect(displayFold).toHaveCount(0);
  await expect(layout.getByRole("button", { name: /Fold all|Unfold all/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear the Initiative filter" }).click();
  await expect(page).not.toHaveURL(/initiative=/);
  await expect(
    page.getByRole("search", { name: "Filter the board" }).getByRole("combobox", {
      name: "Initiative",
    }),
  ).toHaveValue("");
  await expect(displayFold).toBeVisible();

  // Remembered in this browser: an address without `group` opens the board as last chosen.
  await page.goto("/work");
  await expect(layout.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(groups.first()).toBeVisible();
  await layout.getByRole("switch").click();
  await expect(page).not.toHaveURL(/group=/);
  await page.goto("/work");
  await expect(layout.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(groups).toHaveCount(0);
});

/** A column's items, top to bottom: each block's Initiative, or a loose card's title. */
function itemsIn(page: Page, state: string): Promise<string[]> {
  return column(page, state)
    .locator(".board-cards > *")
    .evaluateAll((items) => items.map((item) => item.getAttribute("aria-label") ?? ""));
}

/** A block's cards' titles, top to bottom. */
function titlesInBlock(block: Locator): Promise<string[]> {
  return block
    .getByRole("article")
    .evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label") ?? ""));
}

test("a column gathers an Initiative's cards into a block, a card reordering only inside its block", async ({
  page,
}) => {
  const project = await addedProject(page, "Block work", "BW");
  const radio = await seedActiveInitiative(page, "Block radio", "2026-11-09T10:00:00.000Z");
  const display = await seedActiveInitiative(page, "Block display", "2026-11-08T10:00:00.000Z");
  await seedTaskOf(page, project, "Block radio first", radio);
  await seedTaskOf(page, project, "Block loose first", null);
  await seedTaskOf(page, project, "Block display first", display);
  await seedTaskOf(page, project, "Block radio second", radio);
  await seedTaskOf(page, project, "Block radio third", radio);
  await page.goto("/work");
  // Only this Project's cards, so the blocks other tests leave stay out.
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();

  // A block sits where its first card falls, gathering its later cards; a loose card keeps its place.
  await expect
    .poll(() => itemsIn(page, "Backlog"))
    .toEqual(["Block radio", "Block loose first", "Block display"]);
  const backlog = column(page, "Backlog");
  await expect(backlog.getByRole("heading")).toHaveText("Backlog 5");
  const radioBlock = backlog.getByRole("group", { name: "Block radio", exact: true });
  await expect
    .poll(() => titlesInBlock(radioBlock))
    .toEqual(["Block radio first", "Block radio second", "Block radio third"]);
  await expect(radioBlock.getByRole("img", { name: "3 of its Tasks in Backlog" })).toHaveText("3");
  await expect(radioBlock.getByRole("link", { name: "Block radio", exact: true })).toHaveAttribute(
    "href",
    `/work/initiatives/${radio}`,
  );
  await expect(
    backlog.getByRole("group", { name: "Block display", exact: true }).getByRole("article"),
  ).toHaveCount(1);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-board-blocks.png") });

  const placedFirst = placeSaved(page);
  await radioBlock
    .getByRole("article", { name: "Block radio third" })
    .dragTo(radioBlock.getByRole("article", { name: "Block radio first" }));
  await expect
    .poll(() => titlesInBlock(radioBlock))
    .toEqual(["Block radio third", "Block radio first", "Block radio second"]);
  await placedFirst;
  // Dropped on the head, which holds no card, it lands before the block's first card.
  const placedSecond = placeSaved(page);
  await radioBlock
    .getByRole("article", { name: "Block radio second" })
    .dragTo(radioBlock.getByRole("link", { name: "Block radio", exact: true }));
  const reordered = ["Block radio second", "Block radio third", "Block radio first"];
  await expect.poll(() => titlesInBlock(radioBlock)).toEqual(reordered);
  await placedSecond;

  await backlog
    .getByRole("article", { name: "Block display first" })
    .dragTo(radioBlock.getByRole("article", { name: "Block radio first" }));
  await expect(
    page.getByText(
      "A card moves only within its own block: the board doesn't change a Task's Initiative.",
    ),
  ).toBeVisible();
  await backlog
    .getByRole("article", { name: "Block loose first" })
    .dragTo(radioBlock.getByRole("article", { name: "Block radio second" }));
  await expect(
    page.getByText(
      "A card with no Initiative moves only among the cards outside the blocks: the board doesn't change a Task's Initiative.",
    ),
  ).toBeVisible();
  await page.reload();
  await expect
    .poll(() => itemsIn(page, "Backlog"))
    .toEqual(["Block radio", "Block loose first", "Block display"]);
  await expect.poll(() => titlesInBlock(radioBlock)).toEqual(reordered);

  // With the Initiative filter set, the columns are flat.
  await filterByInitiative(page, "Block display");
  await expect(backlog.getByRole("article", { name: "Block display first" })).toBeVisible();
  await expect(page.locator(".board").getByRole("group")).toHaveCount(0);
});

/** Types the Initiative's name in the board's Initiative filter and picks it among the matches. */
async function filterByInitiative(page: Page, name: string): Promise<void> {
  const filter = page
    .getByRole("search", { name: "Filter the board" })
    .getByRole("combobox", { name: "Initiative" });
  await filter.fill(name);
  await page
    .getByRole("listbox", { name: "Initiative" })
    .getByRole("option", { name, exact: true })
    .click();
  await expect(filter).toHaveValue(name);
}

/** A word no other test's records hold, so a search shows only this test's Initiatives. */
function aWordOfItsOwn(): string {
  return `w${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

test(
  "the Initiatives section is a board by state, Dropped folded at the foot of Done and remembered, narrowed by search and Waiting on you",
  { tag: "@smoke" },
  async ({ page }) => {
    const word = aWordOfItsOwn();
    const project = await addedProject(page, "Initiative board", "IB");
    await seedInitiative(page, `Telemetry ${word}`, { state: "shaping", createdAt: daysAgo(1) });
    const active = await seedInitiative(page, `Offline sync ${word}`, {
      state: "active",
      createdAt: daysAgo(3),
      outcome: "Notes open with no network.",
    });
    await seedTaskOf(page, project, `Sync queue ${word}`, active);
    await seedTaskOf(page, project, `Conflict view ${word}`, active);
    await queryOfficeDatabase(`update tasks set state = 'waiting-on-you' where title = $1`, [
      `Sync queue ${word}`,
    ]);
    await seedInitiative(page, `Usage reports ${word}`, {
      state: "done",
      createdAt: daysAgo(20),
      endedAt: daysAgo(2),
    });
    await seedInitiative(page, `Map tiles ${word}`, {
      state: "dropped",
      createdAt: daysAgo(20),
      endedAt: daysAgo(6),
    });
    await seedInitiative(page, `Slack notifications ${word}`, {
      state: "dropped",
      createdAt: daysAgo(20),
      endedAt: daysAgo(4),
    });

    await page.goto(`/work/initiatives?query=${word}`);
    const shaping = column(page, "Shaping");
    const activeColumn = column(page, "Active");
    const done = column(page, "Done");
    await expect(shaping.getByRole("heading")).toHaveText("Shaping 1");
    await expect(shaping.getByRole("article", { name: `Telemetry ${word}` })).toContainText(
      "No Task yet",
    );
    const activeCard = activeColumn.getByRole("article", { name: `Offline sync ${word}` });
    await expect(activeCard).toContainText("0 of 2 Tasks done");
    await expect(activeCard).toContainText("1 waiting on you");
    await expect(activeCard).toHaveClass(/edge-decision/);
    await expect(done.getByRole("article", { name: `Usage reports ${word}` })).not.toHaveClass(
      /edge-/,
    );
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-initiatives-board.png") });

    // Dropped is never mixed with Done: folded at its foot, the latest named, until unfolded.
    const droppedFold = done.getByRole("button", { name: /^Dropped 2/ });
    await expect(droppedFold).toHaveAttribute("aria-expanded", "false");
    await expect(droppedFold).toContainText(`Latest: Slack notifications ${word}`);
    await expect(done.getByRole("article", { name: `Map tiles ${word}` })).toHaveCount(0);
    await droppedFold.click();
    await expect
      .poll(() =>
        done
          .getByRole("article")
          .evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label"))),
      )
      .toEqual([`Usage reports ${word}`, `Slack notifications ${word}`, `Map tiles ${word}`]);
    await page.goto("/work");
    await page.goto(`/work/initiatives?query=${word}`);
    await expect(droppedFold).toHaveAttribute("aria-expanded", "true");
    await droppedFold.click();

    // Waiting on you, kept in the address, beside the search, until Clear.
    const filters = page.getByRole("search", { name: "Filter the Initiatives" });
    await filters.getByRole("button", { name: /Waiting on you/ }).click();
    await expect(page).toHaveURL(/waiting=1/);
    await page.reload();
    await expect(shaping.getByText("None matches the filters.")).toBeVisible();
    await expect(activeCard).toBeVisible();
    await expect(done.getByRole("article")).toHaveCount(0);
    await filters.getByRole("button", { name: "Clear" }).click();
    await expect(page).not.toHaveURL(/waiting=|query=/);
    await expect(page.getByRole("searchbox", { name: "Search Initiatives" })).toHaveValue("");
    await page.getByRole("searchbox", { name: "Search Initiatives" }).fill(word);
    await expect(page).toHaveURL(new RegExp(`query=${word}`));
    await expect(activeColumn.getByRole("article")).toHaveCount(1);

    // At 390px the columns stack and nothing scrolls sideways, in the Dark palette too.
    await page.setViewportSize({ width: 390, height: 900 });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(activeCard).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: path.join(SCREENSHOTS, "dark-390-initiatives-board.png"),
      fullPage: true,
    });
    await page.emulateMedia({ colorScheme: "light" });

    // Waiting on you holds a desk: free it, or later tests find every desk in use.
    await queryOfficeDatabase(`update tasks set state = 'dropped' where title = $1`, [
      `Sync queue ${word}`,
    ]);
  },
);

test(
  "dropping an active Initiative asks first, naming the Tasks it drops, and its Task shows as Dropped on the board",
  { tag: "@smoke" },
  async ({ page }) => {
    const word = aWordOfItsOwn();
    const name = `Offline maps ${word}`;
    const project = await addedProject(page, "Initiative drop", "ID");
    const initiativeId = await seedInitiative(page, name, {
      state: "active",
      createdAt: daysAgo(2),
    });
    await seedTaskOf(page, project, `Tile cache ${word}`, initiativeId);

    await page.goto(`/work/initiatives/${initiativeId}`);
    await page.getByRole("button", { name: `More for ${name}` }).click();
    await page.getByRole("menu").getByRole("button", { name: "Drop the Initiative" }).click();
    const dialog = page.getByRole("dialog", { name: `Drop ${name}?` });
    await expect(dialog).toContainText(
      "It drops its 1 Task not yet Done or Dropped, not started yet.",
    );
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-drop-initiative.png") });
    await dialog.getByRole("button", { name: "Drop the Initiative" }).click();
    await expect(page.getByText("Initiative dropped, with its 1 open Task.")).toBeVisible();
    await expect(dialog).toBeHidden();

    await page.goto("/work");
    await page.getByLabel("Search Tasks").fill(word);
    const card = column(page, "Done").getByRole("article", { name: `Tile cache ${word}` });
    await expect(card.getByRole("img", { name: "Dropped" })).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-dropped-initiative-board.png"),
    });
  },
);

test("an Initiative waits for another, listed in its Waits for and held at Start until that one is Dropped", async ({
  page,
}) => {
  const word = aWordOfItsOwn();
  const waiting = `Offline sync ${word}`;
  const auth = `New auth ${word}`;
  const billing = `Billing ${word}`;
  const project = await addedProject(page, "Initiative waits", "IW");
  const waitingId = await seedInitiative(page, waiting, { state: "active", createdAt: daysAgo(2) });
  const authId = await seedInitiative(page, auth, { state: "active", createdAt: daysAgo(3) });
  await seedInitiative(page, billing, { state: "shaping", createdAt: daysAgo(1) });
  const task = await createdTask(page, project, `Sync queue ${word}`);
  await queryOfficeDatabase(
    `update tasks set initiative_id = $2, state = 'ready', plan = 'Mine.', plan_confirmed = true,
       definition_of_done = '{Mine.}', definition_of_done_confirmed = true, pipeline_id = 'full'
     where id = $1`,
    [task.id, waitingId],
  );
  const added = await page.request.post("/api/waits", {
    data: { waitingId, waitsForId: authId },
  });
  expect(added.status()).toBe(200);

  try {
    await page.goto(`/work/initiatives/${waitingId}`);
    const fold = page.getByRole("region", { name: "Waits for", exact: true }).first();
    await expect(fold.getByRole("link", { name: auth })).toBeVisible();

    // Billing, still being shaped, holds the Initiative too, so its Task never starts here.
    await fold.getByRole("button", { name: "Add a wait" }).click();
    const dialog = page.getByRole("dialog", { name: `What does ${waiting} wait for?` });
    await dialog.getByRole("textbox", { name: "Idea or Initiative" }).fill(billing);
    // Its radio has no name of its own: the label is pressed. The Initiatives come before the
    // Ideas, and the seeded Initiative's own Idea holds the same name.
    await dialog.getByRole("radiogroup").getByText(billing, { exact: true }).first().click();
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText(`${waiting} now waits for ${billing}.`)).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(fold.getByRole("link", { name: billing })).toBeVisible();

    // A held Task can't start anyway, so Start offers only to queue it behind what holds it.
    await page.goto(`/tasks/${task.id}`);
    await page.getByRole("button", { name: "Queue behind them", exact: true }).click();
    const queuedMark = page.getByText(/^Place \d+ · /);
    await expect(queuedMark).toContainText(`Waits for the Initiative ${auth}`);
    await expect(queuedMark).toContainText(`Waits for the Initiative ${billing}`);

    expect((await page.request.post(`/api/initiatives/${authId}/drop`)).status()).toBe(200);

    await expect(queuedMark).not.toContainText(`Waits for the Initiative ${auth}`);
    await expect(queuedMark).toContainText(`Waits for the Initiative ${billing}`);
  } finally {
    await queryOfficeDatabase(`delete from queue where task_id = $1`, [task.id]);
    await queryOfficeDatabase(`update tasks set state = 'dropped' where id = $1`, [task.id]);
  }
});

test("an Initiative's Auto mode switch saves at once, and its Tasks with no switch of their own show the Auto mode mark", async ({
  page,
}) => {
  const word = aWordOfItsOwn();
  const name = `Auto sync ${word}`;
  const project = await addedProject(page, "Initiative auto mode", "IA");
  const initiativeId = await seedInitiative(page, name, {
    state: "active",
    createdAt: daysAgo(2),
  });
  await seedTaskOf(page, project, `Sync worker ${word}`, initiativeId);

  await page.goto(`/work/initiatives/${initiativeId}`);
  const autoMode = page.getByRole("switch", { name: "Auto mode" });
  await expect(autoMode).toHaveAttribute("aria-checked", "false");
  await autoMode.click();
  await expect(autoMode).toHaveAttribute("aria-checked", "true");
  const saved = initiativeSchema.parse(
    await (await page.request.get(`/api/initiatives/${initiativeId}`)).json(),
  );
  expect(saved.autoMode).toBe(true);

  await page.goto("/work");
  await page.getByLabel("Search Tasks").fill(word);
  const card = column(page, "Backlog").getByRole("article", { name: `Sync worker ${word}` });
  await expect(card.getByRole("img", { name: "Auto mode: from its Initiative" })).toBeVisible();
});

test("an ended Initiative is archived from its card, found from the board's search in the Archived section, and restored to Done", async ({
  page,
}) => {
  const word = aWordOfItsOwn();
  const name = `Usage reports ${word}`;
  const initiativeId = await seedInitiative(page, name, {
    state: "done",
    createdAt: daysAgo(9),
    endedAt: daysAgo(3),
  });
  // Within the Archive period, so the daily run, which starts with the service, leaves it be.
  await seedInitiative(page, `Map tiles ${word}`, {
    state: "dropped",
    createdAt: daysAgo(40),
    endedAt: daysAgo(5),
  });
  const card = column(page, "Done").getByRole("article", { name });
  await page.goto(`/work/initiatives?query=${word}`);
  await column(page, "Done")
    .getByRole("button", { name: /^Dropped 1/ })
    .click();
  await page.getByRole("button", { name: `More for Map tiles ${word}` }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText(`Map tiles ${word} is archived.`)).toBeVisible();

  await card.getByRole("button", { name: `More for ${name}` }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText(`${name} is archived.`)).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.getByText(`2 archived Initiatives match “${word}” too.`)).toBeVisible();

  await page.getByRole("button", { name: "Search the archive" }).click();
  await expect(page).toHaveURL(new RegExp(`/work/archived\\?kind=initiatives&query=${word}`));
  const archive = page.getByRole("table");
  await expect(archive.getByRole("row", { name: new RegExp(name) })).toContainText("Done");
  const filters = page.getByRole("search", { name: "Filter the archived Initiatives" });
  await expect(filters.getByRole("button", { name: /^All/ })).toContainText("2");
  await filters.getByRole("button", { name: /^Dropped/ }).click();
  await expect(page).toHaveURL(/state=dropped/);
  await expect(archive.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
  await expect(archive).toContainText(`Map tiles ${word}`);
  await filters.getByRole("button", { name: /^All/ }).click();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-archived-initiatives.png") });

  await page.goto(`/work/initiatives/${initiativeId}`);
  await expect(page.locator(".task-head")).toContainText(/Archived \d+ \w+/);
  await page.screenshot({
    path: path.join(SCREENSHOTS, "light-1600-archived-initiative-page.png"),
  });
  await page.getByRole("button", { name: `Restore ${name}` }).click();
  await expect(page.getByText(`${name} is back on the board.`)).toBeVisible();
  await expect(page.locator(".task-head")).not.toContainText("Archived");

  await page.goto(`/work/initiatives?query=${word}`);
  await expect(card).toContainText("Done");
  await page.goto(`/work/archived?kind=initiatives&query=${word}`);
  const oldRow = page.getByRole("row", { name: new RegExp(`Map tiles ${word}`) });
  await oldRow.getByRole("button", { name: `Restore Map tiles ${word}` }).click();
  await expect(page.getByText(`No archived Initiative matches “${word}”.`)).toBeVisible();

  // The table becomes a list of rows at 390px: nothing scrolls sideways.
  await archiveInitiative(page, initiativeId);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/work/archived?kind=initiatives&query=${word}`);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toBeVisible();
  await expect(page.getByRole("table").locator("thead")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-390-archived-initiatives.png") });
});

test(
  "the user adds a Task to an Initiative and takes it out, on the Task's page and on the Initiative's",
  { tag: "@smoke" },
  async ({ page }) => {
    const word = aWordOfItsOwn();
    const name = `Joining sync ${word}`;
    const project = await addedProject(page, `Joining work ${word}`, "JW");
    const initiativeId = await seedActiveInitiative(page, name, "2026-11-14T10:00:00.000Z");
    const banner = await createdTask(page, project, `Joining banner ${word}`);
    const retry = await createdTask(page, project, `Joining retry ${word}`);
    const dialog = page.getByRole("dialog");

    // On the Task's page: added to the Initiative, then taken out again.
    await page.goto(`/tasks/${banner.id}`);
    const section = page
      .getByRole("region", { name: "Description" })
      .getByRole("region", { name: "Initiative" });
    await expect(section).toContainText("In no Initiative.");
    await section.getByRole("button", { name: "Add to an Initiative" }).click();
    const picker = dialog.getByRole("combobox", { name: "Initiative" });
    await picker.fill(word);
    await page
      .getByRole("listbox", { name: "Initiative" })
      .getByRole("option", { name, exact: true })
      .click();
    await expect(dialog).toContainText("It stays in Backlog.");
    await dialog.getByRole("button", { name: "Add to the Initiative" }).click();
    await expect(dialog).toBeHidden();
    await expect(section.getByRole("link", { name })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-task-in-an-initiative.png") });

    await section.getByRole("button", { name: "Take out" }).click();
    await expect(dialog).toContainText(`Take ${banner.title} out of ${name}?`);
    await expect(dialog).toContainText("It stays in Backlog. What it waits for stays.");
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-take-a-task-out.png") });
    await dialog.getByRole("button", { name: "Take out", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(section.getByRole("button", { name: "Add to an Initiative" })).toBeVisible();
    expect(
      taskSchema.parse(await (await page.request.get(`/api/tasks/${banner.id}`)).json()),
    ).toMatchObject({
      initiativeId: null,
      state: "backlog",
    });

    // On the Initiative's page: an existing Task added, then taken out.
    await page.goto(`/work/initiatives/${initiativeId}`);
    await page.getByRole("button", { name: "More ways to add a Task" }).click();
    await page.getByRole("menu").getByRole("button", { name: "Add an existing Task" }).click();
    await dialog.getByRole("textbox", { name: "Find a Task" }).fill(retry.title);
    await dialog.getByText(retry.title).click();
    await expect(dialog).toContainText("It stays in Backlog.");
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-add-an-existing-task.png") });
    await dialog.getByRole("button", { name: "Add the Task" }).click();
    await expect(dialog).toBeHidden();
    const graph = page.getByRole("group", { name: "Task graph" });
    await expect(graph.getByText(retry.title)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-initiative-take-out-a-task.png") });

    await page.getByRole("button", { name: "Take out a Task" }).click();
    await expect(dialog).toContainText(`Take ${retry.title} out of ${name}?`);
    await dialog.getByRole("button", { name: "Take out", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("No Tasks yet.")).toBeVisible();
  },
);

test("an Initiative's control bar holds its hold and next-step actions, its Tasks block adds Tasks, and More keeps only the rare ones", async ({
  page,
}) => {
  const name = "Head actions that fit";
  const initiativeId = await seedActiveInitiative(page, name, "2026-11-16T10:00:00.000Z");
  const head = page.locator(".task-head-actions");
  const bar = page.getByRole("region", { name: "Controls" });

  await page.goto(`/work/initiatives/${initiativeId}`);
  await expect(
    bar.getByRole("button", { name: "Pause the Initiative", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a Task", exact: true })).toBeVisible();
  const more = head.getByRole("button", { name: `More for ${name}` });
  await more.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("button")).toHaveText([
    "Back to Shaping",
    "Copy link",
    "Drop the Initiative",
  ]);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-initiative-head-menu.png") });
  await more.click();
  await expect(menu).toBeHidden();

  // The bar wraps its buttons under its sentence rather than hiding any.
  for (const width of [960, 760, 700]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(
      bar.getByRole("button", { name: "Pause the Initiative", exact: true }),
      `at ${width}px`,
    ).toBeVisible();
  }
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-760-initiative-head.png") });

  await page.getByRole("button", { name: "More ways to add a Task" }).click();
  await menu.getByRole("button", { name: "Add an existing Task" }).click();
  await expect(page.getByRole("dialog")).toContainText(`Add an existing Task to ${name}`);
});

test("a Task's More menu keeps its own items, and an Idea's holds the actions of its buttons too", async ({
  page,
}) => {
  const project = await addedProject(page, "Menus with every action", "ME");
  const task = await createdTask(page, project, "Run with its actions in the menu");
  await choosePipeline(page, task);
  await queryOfficeDatabase(`update tasks set state = 'in-progress' where id = $1`, [task.id]);

  await page.goto(`/tasks/${task.id}`);
  const bar = page.getByRole("region", { name: "Controls" });
  await expect(bar.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await page
    .locator(".task-head-actions")
    .getByRole("button", { name: `More for ${task.title}` })
    .click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Feature",
    "Bug",
    "Chore",
    "Edit Stages for this Task",
    "Move to another Project…",
    "Drop…",
  ]);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-task-head-menu.png") });

  // Its own title, as a retry's Idea shows beside the first one's.
  const ideaTitle = `Shape me from the menu ${Date.now()}`;
  const idea = await page.request.post("/api/ideas", {
    data: { title: ideaTitle, notes: "", projectId: project.id },
  });
  expect(idea.status()).toBe(201);
  await page.goto("/work/ideas");
  const card = page.getByRole("article", { name: ideaTitle });
  // Plan as a Task shows only while someone holds Plans.
  // Hidden ones too: a long label, such as the shaper's name another file hires, may not fit.
  const options = card.locator(".idea-card-options").getByRole("button", { includeHidden: true });
  await expect(options.first()).toHaveText("Shape into a Task");
  // Shape into a Task's own Kinds button has an icon only, and no item of its own in the menu. The
  // menu lists every action, those the row hides as they don't fit too: their words, read without
  // a loading spinner's style, once who holds Plans and shaping is read for both.
  const rowWords = async (): Promise<string[]> =>
    (
      await options.evaluateAll((buttons) =>
        buttons.map((button) => {
          const words = button.cloneNode(true) as Element;
          for (const style of words.querySelectorAll("style")) style.remove();
          return words.textContent ?? "";
        }),
      )
    )
      .map((words) => words.trim())
      .filter((words) => words !== "");
  await card.getByRole("button", { name: `More for ${ideaTitle}` }).click();
  await expect
    .poll(async () => {
      const listed = (await menu.getByRole("button").allInnerTexts()).map((words) => words.trim());
      const expected = [
        ...(await rowWords()),
        "Edit…",
        "Attach…",
        "Attach from a Files space…",
        "Remove Attachments…",
        "Copy link",
        "Drop",
      ];
      return listed.join(" | ") === expected.join(" | ") ? "the same" : { listed, expected };
    })
    .toBe("the same");
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-idea-card-menu.png") });

  await queryOfficeDatabase(`update tasks set state = 'dropped' where id = $1`, [task.id]);
});

async function archiveInitiative(page: Page, initiativeId: string): Promise<void> {
  expect((await page.request.post(`/api/initiatives/${initiativeId}/archive`)).ok()).toBe(true);
}

test("a card shows who is working as they start and stop, and stays one link that drags", async ({
  page,
}) => {
  const project = await addedProject(page, "Working now", "WN");
  const done = await createdTask(page, project, "Working card done");
  const titles = ["Working card first", "Working card movable"];
  await createdTask(page, project, titles[0] ?? "");
  const movable = await createdTask(page, project, titles[1] ?? "");
  // Done has no foot of its own, and unlike in progress it takes no desk from a test alongside.
  await queryOfficeDatabase(`update tasks set state = 'done' where id = $1`, [done.id]);
  // Only the Caretaker is sure to be hired here, as hiring lives in people.e2e.ts.
  const workingThread = await seedWaitingThread(done.id, "caretaker");
  const movableThread = await seedWaitingThread(movable.id, "caretaker");
  const roles = roleListSchema.parse(await (await page.request.get("/api/roles")).json());
  const caretaker = roles.find(({ key }) => key === "caretaker")?.card.name;
  const words = `Working now: ${caretaker}`;

  await page.goto("/work");
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();
  const card = page.getByRole("article", { name: done.title });
  const mark = card.getByRole("img", { name: words });

  // Nobody working: no mark; a card with nothing else to say shows its Project's and Kind's.
  await expect(card).toBeVisible();
  await expect(mark).toHaveCount(0);
  await expect(card.locator(".board-card-marks > *")).toHaveCount(2);

  // Answering, the person shows on the card.
  await moveThreadTo(page, workingThread, "answering");
  await expect(mark).toBeVisible();

  // The live dot pulses without repainting the board on every frame, and not at all on reduced motion.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await animatedProperties(page)).toEqual(["opacity", "transform"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await animatedProperties(page)).toEqual([]);

  await mark.hover();
  await expect(page.getByRole("tooltip")).toHaveText(words);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-working-mark.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
  await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-working-mark.png") });
  await page.emulateMedia({ colorScheme: "light" });

  await moveThreadTo(page, workingThread, "waiting");
  await expect(mark).toHaveCount(0);
  await expect(card.locator(".board-card-marks > *")).toHaveCount(2);

  // A Thread waiting on an open Decision shows nobody, however long it stays answering.
  const decisionId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into decisions (id, thread_id, task_id, role_key, kind, question, context, options, recommendation, questions, attachment_ids, asked_at)
     values ($1, $2, $3, 'caretaker', 'question', $4, 'Both work.', $5, $6, $7, '[]', now())`,
    [decisionId, workingThread, done.id, ...decisionColumns([aChoice("Which way?")])],
  );
  await moveThreadTo(page, workingThread, "answering");
  const backlog = column(page, "Backlog");
  await moveThreadTo(page, movableThread, "answering");
  const movableMark = backlog
    .getByRole("article", { name: movable.title })
    .getByRole("img", { name: words });
  await expect(movableMark).toBeVisible();
  await expect(mark).toHaveCount(0);

  // A card with the mark drags by it, and a press on it follows the card's one link.
  await movableMark.dragTo(backlog.getByRole("article", { name: "Working card first" }));
  await expect.poll(() => titlesIn(page, "Backlog", titles)).toEqual(titles.toReversed());
  await expect(backlog.getByRole("article", { name: movable.title }).getByRole("link")).toHaveCount(
    1,
  );
  await movableMark.click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${movable.id}`));

  // Nothing stays behind for the tests alongside: no Decision in Needs you, nobody answering.
  await queryOfficeDatabase(`delete from decisions where id = $1`, [decisionId]);
  await queryOfficeDatabase(`update threads set state = 'waiting' where id = any($1)`, [
    [workingThread, movableThread],
  ]);
});

test("a card names the current Stage, before the avatars of the person working it, cut when narrow", async ({
  page,
}) => {
  const project = await addedProject(page, "Stage worked now", "SW");
  const task = await createdTask(page, project, "Stage card");
  await choosePipeline(page, task);
  const stageName = "Implement every part of the Plan across the service and the web app";
  // Paused, as a Task in progress would take a desk from a test alongside; only the Caretaker is
  // sure to be hired here.
  await queryOfficeDatabase(`update tasks set state = 'paused' where id = $1`, [task.id]);
  await queryOfficeDatabase(
    `insert into task_stages (task_id, pipeline_id, stages, made_at) values ($1, 'full', $2, now())`,
    [
      task.id,
      JSON.stringify([
        {
          kind: "agent",
          key: "implement",
          name: stageName,
          optional: false,
          role: "caretaker",
          brief: "Implement the Plan.",
          session: "fresh",
          budget: 100000,
        },
      ]),
    ],
  );
  const stageThread = await seedWaitingThread(task.id, "caretaker");
  await queryOfficeDatabase(
    `insert into stage_runs (id, task_id, stage_key, number, thread_id, session, started_at)
     values ($1, $2, 'implement', 1, $3, 'fresh', now())`,
    [crypto.randomUUID(), task.id, stageThread],
  );
  const roles = roleListSchema.parse(await (await page.request.get("/api/roles")).json());
  const caretaker = roles.find(({ key }) => key === "caretaker")?.card.name;
  const words = `Working now: ${caretaker} · ${stageName}`;

  await page.goto("/work");
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();
  const card = page.getByRole("article", { name: task.title });
  await expect(card).toBeVisible();
  // Between runs, with nobody working, the Stage's name shows alone.
  const idle = card.getByRole("img", { name: `Current Stage: ${stageName}` });
  await expect(idle.locator(".working-mark-stage")).toHaveText(stageName);
  await expect(idle.locator(".live-dot")).toHaveCount(0);

  await moveThreadTo(page, stageThread, "answering");
  const mark = card.getByRole("img", { name: words });
  await expect(mark).toBeVisible();
  // The Stage's name shows just before the avatars, this long one cut with an ellipsis, and the
  // live dot and avatars stay whole inside the row.
  const label = mark.locator(".working-mark-stage");
  await expect(label).toHaveText(stageName);
  expect(await label.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  const labelBox = await label.boundingBox();
  const avatarsBox = await mark.locator(".working-mark-avatars").boundingBox();
  expect((labelBox?.x ?? 0) + (labelBox?.width ?? 0)).toBeLessThanOrEqual(avatarsBox?.x ?? 0);
  const rowBox = await card.locator(".board-card-marks").boundingBox();
  expect((avatarsBox?.x ?? 0) + (avatarsBox?.width ?? 0)).toBeLessThanOrEqual(
    (rowBox?.x ?? 0) + (rowBox?.width ?? 0),
  );
  // On the marks' one row, beside the Paused mark, at the right end.
  const pausedBox = await card.getByRole("img", { name: "Paused" }).boundingBox();
  const markBox = await mark.boundingBox();
  expect(
    Math.abs(
      (pausedBox?.y ?? 0) +
        (pausedBox?.height ?? 0) / 2 -
        ((markBox?.y ?? 0) + (markBox?.height ?? 0) / 2),
    ),
  ).toBeLessThan(4);

  await mark.hover();
  await expect(page.getByRole("tooltip")).toHaveText(words);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-working-mark-stage.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
  await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-working-mark-stage.png") });
  await page.emulateMedia({ colorScheme: "light" });

  // Nothing stays behind for the tests alongside: nobody answering, no Task at a desk.
  await moveThreadTo(page, stageThread, "waiting");
  await expect(mark).toHaveCount(0);
  await expect(idle).toBeVisible();
  await queryOfficeDatabase(`update tasks set state = 'done' where id = $1`, [task.id]);
});

test("a narrow card planning in auto mode shows Planning as an icon and keeps the mark inside the card", async ({
  page,
}) => {
  const project = await addedProject(page, "Narrow planning card", "NP");
  const task = await createdTask(page, project, "Narrow planning");
  await queryOfficeDatabase(`update tasks set state = 'planning', auto_mode = true where id = $1`, [
    task.id,
  ]);
  // Only the Caretaker is sure to be hired here; whoever answers shows the mark the same way.
  const thread = await seedWaitingThread(task.id, "caretaker");

  await page.goto("/work");
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();
  const card = page.getByRole("article", { name: task.title });
  await moveThreadTo(page, thread, "answering");
  const mark = card.locator(".working-mark");
  await expect(mark).toBeVisible();
  // Planning is an icon, its words on hover.
  const planning = card.getByRole("img", { name: /^Planning with .+, in auto mode$/ });
  await expect(planning).toBeVisible();

  const row = card.locator(".board-card-marks");
  const markParts = [mark.locator(".live-dot"), mark.locator(".working-mark-avatars")];
  for (let width = 1100; width <= 2500; width += 100) {
    await page.setViewportSize({ width, height: 900 });
    const rowBox = await row.boundingBox();
    const rowRight = (rowBox?.x ?? 0) + (rowBox?.width ?? 0);
    for (const part of markParts) {
      const box = await part.boundingBox();
      expect(box?.width, `at ${width}px`).toBeGreaterThan(0);
      expect((box?.x ?? 0) + (box?.width ?? 0), `at ${width}px`).toBeLessThanOrEqual(rowRight);
    }
    expect(
      await row.evaluate((element) => element.scrollWidth <= element.clientWidth),
      `at ${width}px`,
    ).toBe(true);
    // The mark after Planning, at the right.
    const planningBox = await planning.boundingBox();
    const markBox = await mark.boundingBox();
    expect(markBox?.x, `at ${width}px`).toBeGreaterThan(
      (planningBox?.x ?? 0) + (planningBox?.width ?? 0),
    );
  }

  // Where the mark once spilled past the card's edge.
  await page.setViewportSize({ width: 1950, height: 900 });
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1950-planning-card.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
  await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1950-planning-card.png") });
  await page.emulateMedia({ colorScheme: "light" });

  // Nothing stays behind for the tests alongside: nobody answering.
  await queryOfficeDatabase(`update threads set state = 'waiting' where id = $1`, [thread]);
  await queryOfficeDatabase(`update tasks set state = 'done' where id = $1`, [task.id]);
});

test("a Task's priority and Drop are in its menu, and the Project page counts its Tasks", async ({
  page,
}) => {
  const project = await addedProject(page, "Menu and counts", "MC");
  await createdTask(page, project, "Raise me");
  await createdTask(page, project, "Drop me");
  await page.goto("/work");

  const raised = page.getByRole("article", { name: "Raise me" });
  await raised.getByRole("button", { name: "More for Raise me" }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "High" }).click();
  await expect(raised.getByText("High priority")).toBeAttached();

  await page
    .getByRole("article", { name: "Drop me" })
    .getByRole("button", { name: "More for Drop me" })
    .click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Drop…" }).click();
  await page.getByRole("button", { name: "Drop the Task" }).click();
  await expect(
    column(page, "Done")
      .getByRole("article", { name: "Drop me" })
      .getByRole("img", { name: "Dropped" }),
  ).toBeVisible();

  await page.goto(`/projects/${project.id}`);
  const work = page.getByText("Not planned yet").locator("..");
  await expect(work).toContainText("1");
});

test("a finished Task is archived from its card, found in Archived and by search, and restored in one click", async ({
  page,
}) => {
  const project = await addedProject(page, "Archived work", "AW");
  const task = await createdTask(page, project, "Wombat migration notes");
  expect((await page.request.post(`/api/tasks/${task.id}/drop`)).ok()).toBe(true);
  const card = column(page, "Done").getByRole("article", { name: task.title });
  await page.goto("/work");

  await card.getByRole("button", { name: `More for ${task.title}` }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText(`${task.title} is archived.`)).toBeVisible();
  await expect(card).toHaveCount(0);

  await workTab(page, "Archived").click();
  await expect(page).toHaveURL(/\/work\/archived$/);
  const row = page.getByRole("row", { name: new RegExp(task.title) });
  await expect(row).toContainText("Dropped");
  await expect(row).toContainText(project.name);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-archived-tasks.png") });

  await page.keyboard.press("ControlOrMeta+K");
  await page.keyboard.type("wombat migration");
  const found = page
    .getByRole("listbox", { name: "Found" })
    .getByRole("option", { name: new RegExp(task.title) });
  await expect(found).toContainText("Archived");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
  await expect(page.locator(".task-head")).toContainText(/Archived \d+ \w+/);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-archived-task-page.png") });

  await page.goto("/work/archived");
  await row.getByRole("button", { name: `Restore ${task.title}` }).click();
  await expect(page.getByText(`${task.title} is back on the board.`)).toBeVisible();
  await expect(row).toHaveCount(0);
  await workTab(page, "Tasks").click();
  await expect(card.getByRole("img", { name: "Dropped" })).toBeVisible();
});

test("archived Tasks read 25 to a page under a line per month, filtered by state, and CI runs page by 25", async ({
  page,
}) => {
  const project = await addedProject(page, "Paged archive", "PA");
  const word = `paged${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
  const tasks: Task[] = [];
  for (let index = 1; index <= 27; index += 1) {
    const task = await createdTask(page, project, `Archived ${word} ${index}`);
    expect((await page.request.post(`/api/tasks/${task.id}/drop`)).ok()).toBe(true);
    expect((await page.request.post(`/api/tasks/${task.id}/archive`)).ok()).toBe(true);
    tasks.push(task);
  }
  const idsOf = (from: number, to: number) => tasks.slice(from, to).map(({ id }) => id);
  // Some ended a month earlier and are Done, one before its end was kept.
  await queryOfficeDatabase(
    `update tasks set state = 'done', ended_at = ended_at - interval '35 days' where id = any($1)`,
    [idsOf(0, 6)],
  );
  await queryOfficeDatabase(`update tasks set ended_at = null where id = any($1)`, [idsOf(6, 7)]);

  await page.goto(`/work/archived?query=${word}`);
  const filters = page.getByRole("search", { name: "Filter the archived Tasks" });
  await expect(filters.getByRole("button", { name: /^All/ })).toContainText("27");
  await expect(filters.getByRole("button", { name: /^Done/ })).toContainText("6");
  await expect(page.getByText("1–25 of 27")).toBeVisible();
  await screenshotScenario(page, "archived-tasks", { fullPage: true });

  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`query=${word}.*page=2|page=2.*query=${word}`));
  await expect(page.getByText("Ended before its end was kept")).toBeVisible();
  await screenshotScenario(page, "archived-tasks-page-2");

  await filters.getByRole("button", { name: /^Done/ }).click();
  await expect(page).not.toHaveURL(/page=/);
  await expect(page.getByRole("row", { name: new RegExp(word) })).toHaveCount(6);

  const now = Date.now();
  const runs: CiRunList = {
    runs: Array.from({ length: 30 }, (_, index) => ({
      id: 8000 + index,
      projectId: project.id,
      number: 300 - index,
      attempt: 1,
      workflow: "CI",
      title: `Run ${300 - index} of ${word}`,
      trigger: "push",
      branch: "main",
      commit: "0123456789abcdef0123456789abcdef01234567",
      status: index % 7 === 0 ? "failed" : "succeeded",
      startedAt: new Date(now - index * 3_600_000).toISOString(),
      updatedAt: new Date(now - index * 3_600_000).toISOString(),
      url: `https://git.example.test/paged/actions/runs/${8000 + index}`,
      taskId: null,
      failure: null,
    })),
    projects: [
      {
        projectId: project.id,
        checkedAt: new Date(now).toISOString(),
        stale: false,
        problem: null,
      },
    ],
  };
  await page.route(/\/api\/ci-runs(\?.*)?$/, (route) => route.fulfill({ json: runs }));
  await page.goto("/work/ci");
  await expect(page.getByText("1–25 of 30")).toBeVisible();
  await screenshotScenario(page, "ci-runs", { fullPage: true });
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page).toHaveURL(/\/work\/ci\?page=2$/);
  await expect(page.getByText("26–30 of 30")).toBeVisible();
  await expect(page.getByText(`Run 271 of ${word}`)).toBeVisible();
  await screenshotScenario(page, "ci-runs-page-2");
});

/** One of Work's sections in the rail, whatever count it shows. */
function workTab(page: Page, name: string): Locator {
  return page
    .getByRole("navigation", { name: "Surfaces" })
    .getByRole("link", { name: new RegExp(`^${name}\\b`) });
}

test("Work's sections count the open Tasks, the new Ideas and the Initiatives in Shaping in the Projects the filter shows", async ({
  page,
}) => {
  const project = await addedProject(page, "Counted tabs", "CT");
  await createdTask(page, project, "Counted kiwi backlog");
  const ready = await createdTask(page, project, "Counted kiwi ready");
  const done = await createdTask(page, project, "Counted kiwi done");
  await queryOfficeDatabase(`update tasks set state = 'done' where id = $1`, [done.id]);
  const shaping = await seedInitiative(page, "Counted kiwi shaping", {
    state: "shaping",
    createdAt: new Date().toISOString(),
  });
  await seedTaskOf(page, project, "Counted kiwi shaped", shaping);
  await queryOfficeDatabase(`update tasks set state = 'shaping' where title = $1`, [
    "Counted kiwi shaped",
  ]);
  const idea = await page.request.post("/api/ideas", {
    data: { title: "Counted kiwi idea", notes: "", projectId: project.id },
  });
  expect(idea.status()).toBe(201);

  await page.goto("/work");
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${project.name}` }).click();
  await expect(workTab(page, "Tasks")).toHaveAccessibleName(/^Tasks, 2 /);
  // An Initiative in Shaping with no Task yet is in no Project, so another file's counts too.
  await expect(workTab(page, "Initiatives")).toHaveAccessibleName(/^Initiatives, [1-9]\d* /);
  // The seeded Initiative's Idea is Office-wide, so it's counted as well as the Project's.
  await expect(workTab(page, "Ideas")).toHaveAccessibleName(/^Ideas, \d+ /);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-work-section-counts.png") });

  // The board's search narrows the cards, not the count; a Task ending lowers it at once.
  await page.goto("/work?query=nothing%20like%20this");
  await expect(page.getByRole("article", { name: "Counted kiwi ready" })).toHaveCount(0);
  await expect(workTab(page, "Tasks")).toHaveAccessibleName(/^Tasks, 2 /);
  expect((await page.request.post(`/api/tasks/${ready.id}/drop`)).ok()).toBe(true);
  await expect(workTab(page, "Tasks")).toHaveAccessibleName(/^Tasks, 1 /);

  // The rail's sections stay on the Task page and the Initiative page, their own section lit; a
  // press goes to that section's list.
  await page.goto(`/tasks/${ready.id}`);
  await expect(workTab(page, "Tasks")).toHaveAttribute("aria-current", "page");
  await expect(workTab(page, "Tasks")).toHaveAccessibleName(/^Tasks, 1 /);
  await page.goto(`/work/initiatives/${shaping}`);
  await expect(workTab(page, "Initiatives")).toHaveAttribute("aria-current", "page");
  await workTab(page, "Ideas").click();
  await expect(page).toHaveURL(/\/work\/ideas(\?|$)/);
});

test("a Task moves to another Project from its menu, and one whose history wasn't kept is refused with why", async ({
  page,
}) => {
  const from = await addedProject(page, "Move from here", "MF");
  const to = await addedProject(page, "Move to there", "MT");
  const task = await createdTask(page, from, "Pair the barcode scanner");
  const old = await createdTask(page, from, "Older than the history");
  await queryOfficeDatabase(`delete from task_state_changes where task_id = $1`, [old.id]);

  await page.goto(`/tasks/${task.id}`);
  await page.getByRole("button", { name: "More for Pair the barcode scanner" }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Move to another Project…" }).click();
  const dialog = page.getByRole("dialog");
  await chooseProject(dialog, to.name);
  await expect(dialog).toContainText(`It has no Pipeline in ${to.name} until one is chosen`);
  await expect(dialog).toContainText("It stays in Backlog.");
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-move-task.png") });
  await dialog.getByRole("button", { name: "Move", exact: true }).click();

  await expect(dialog).toBeHidden();
  const origin = page
    .getByRole("region", { name: "Description" })
    .getByRole("region", { name: "Origin" });
  await expect(origin).toContainText(`Moved from ${from.name} to ${to.name}`);
  await expect(page.getByRole("region", { name: "Pipeline · Not chosen yet" })).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-moved-task-origin.png") });
  await page.goto("/work");
  await expect(
    page
      .getByRole("article", { name: "Pair the barcode scanner" })
      .getByRole("img", { name: to.name }),
  ).toBeAttached();

  await page.goto(`/tasks/${old.id}`);
  await page.getByRole("button", { name: "More for Older than the history" }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Move to another Project…" }).click();
  await expect(dialog).toContainText("The Task is older than the state changes The Office keeps");
  await expect(dialog.getByRole("button", { name: "Move", exact: true })).toHaveCount(0);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-move-task-refused.png") });
});

test("the user tags a Task in Create › Task and on its page, and the board finds it by them without showing them", async ({
  page,
}) => {
  const project = await addedProject(page, "Tagged work", "TW");
  await page.goto("/work");

  await createFromTopBar(page, "Task");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Pair over BLE");
  await chooseProject(dialog, project.name);
  const newTags = dialog.getByRole("group", { name: "Tags" });
  await newTags.getByLabel("Add a Tag").fill("BLE");
  await newTags.getByLabel("Add a Tag").press("Enter");
  await newTags.getByLabel("Add a Tag").fill("Needs Review");
  await newTags.getByLabel("Add a Tag").press("Enter");
  await expect(newTags).toContainText("ble");
  await dialog.getByRole("button", { name: "Add the Task" }).click();
  await expect(dialog).toBeHidden();
  // The new Task's page opens.
  await expect(page).toHaveURL(/\/tasks\//);
  await expect(page.getByRole("heading", { name: "Pair over BLE", level: 2 })).toBeVisible();

  await page.goBack();
  const card = page.getByRole("article", { name: "Pair over BLE" });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("ble");
  await expect(card).not.toContainText("needs-review");
  // The board's search still finds the Task by its Tags.
  await page.getByLabel("Search Tasks").fill("needs-review");
  await expect(page).toHaveURL(/query=needs-review/);
  await expect(card).toBeVisible();

  // The whole card opens the Task, not only its title.
  // Its bottom corner, away from the title, sits under the title's link.
  const box = await card.boundingBox();
  await card.click({ position: { x: 6, y: (box?.height ?? 12) - 6 } });
  await expect(page).toHaveURL(/\/tasks\//);
  const tags = page.getByRole("group", { name: "Tags" });
  await tags.getByLabel("Add a Tag").fill("firmware");
  await tags.getByLabel("Add a Tag").press("Enter");
  await tags
    .locator("span", { hasText: "needs-review" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(tags).toContainText("firmware");
  await expect(tags).not.toContainText("needs-review");
  // The page shows a change as it is sent, so wait for the save itself before reloading.
  const taskUrl = `/api/tasks/${page.url().split("/").at(-1)}`;
  await expect
    .poll(async () => ((await (await page.request.get(taskUrl)).json()) as { tags: string[] }).tags)
    .toEqual(["ble", "firmware"]);

  await page.reload();
  await expect(tags).toContainText("ble");
  await expect(tags).toContainText("firmware");
  await expect(tags).not.toContainText("needs-review");
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-task-tags.png") });
});

test(
  "the user adds a Task with a Description, writes its Plan and Definition of Done, and marks it Ready from Backlog",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Described work", "DW");
    await page.goto(`/projects/${project.id}`);
    await createFromTopBar(page, "Task");
    const dialog = page.getByRole("dialog", { name: "New Task" });
    await dialog.getByLabel("Title").fill("Export keeps the filters");
    await dialog.getByLabel("Description").fill("The CSV export uses **the filters on screen**.");
    // It starts in the Project whose page it was created on.
    await expect(
      dialog
        .getByRole("radiogroup")
        .locator("label")
        .filter({ hasText: project.name })
        .getByRole("radio"),
    ).toBeChecked();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-new-task.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
    await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-new-task.png") });
    await page.emulateMedia({ colorScheme: "light" });
    await dialog.getByRole("button", { name: "Add the Task" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/tasks\//);

    // A new Task has no Pipeline yet: a placeholder stands where its Stages will be.
    const rail = page.getByRole("region", { name: "Pipeline · Not chosen yet" });
    await expect(page.locator(".task-head-meta")).toContainText("Pipeline Not chosen yet");
    await expect(rail).toContainText(
      "Pipeline not chosen yet. The Planner proposes one while planning.",
    );
    await expect(rail.getByRole("list", { name: "Stages" })).toHaveCount(0);
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-task-pipeline-not-chosen.png"),
    });

    // The Description sits above the Plan, editable until the Task starts.
    const record = page.getByRole("region", { name: "Record" });
    const description = record.getByRole("region", { name: "Description" });
    const plan = record.getByRole("region", { name: "Plan", exact: true });
    const definitionOfDone = record.getByRole("region", { name: "Definition of Done" });
    await expect(description).toContainText("The CSV export uses the filters on screen.");
    const descriptionBox = await description.boundingBox();
    const planBox = await plan.boundingBox();
    expect(descriptionBox?.y).toBeLessThan(planBox?.y ?? 0);
    await description.getByRole("button", { name: "Edit" }).click();
    await description.getByRole("textbox", { name: "Description" }).fill("");
    await description.getByRole("button", { name: "Save" }).click();
    await expect(description).toContainText("None: the title is all there is.");
    await description.getByRole("button", { name: "Edit" }).click();
    await description
      .getByRole("textbox", { name: "Description" })
      .fill("The CSV export uses the filters and the sort on screen.");
    await description.getByRole("button", { name: "Save" }).click();
    await expect(description).toContainText(
      "The CSV export uses the filters and the sort on screen.",
    );

    // Before Ready shows in Backlog once a part is written, and Mark Ready once a Pipeline is chosen
    // and no Decision is open; with every line met, it marks the Task Ready without asking.
    const beforeReady = page.getByRole("region", { name: "Before Ready" });
    const readinessLine = (label: string): Locator =>
      beforeReady.getByRole("listitem").filter({ hasText: label });
    const markReady = page.getByRole("button", { name: "Mark Ready" });
    await expect(beforeReady).toHaveCount(0);
    await expect(markReady).toHaveCount(0);
    await plan.getByRole("button", { name: "Edit" }).click();
    await plan
      .getByRole("textbox", { name: "Plan" })
      .fill("Pass the board's filters to the export.");
    await plan.getByRole("button", { name: "Save", exact: true }).click();
    await expect(plan.getByText("Not confirmed", { exact: true })).toBeVisible();
    await plan.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(plan.getByText("Confirmed", { exact: true })).toBeVisible();
    await expect(readinessLine("Plan confirmed")).toHaveClass(/task-checklist-met/);
    await expect(readinessLine("Definition of Done confirmed")).toContainText(
      "Write it on the Definition of Done",
    );
    await expect(markReady).toHaveCount(0);
    await expectNeedsYouInTheRecordColumn(page, beforeReady);
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-task-backlog-parts.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
    await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-task-backlog-parts.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // Its link leads to the block, from another tab too.
    await page.getByRole("tab", { name: /^Changes/ }).click();
    await readinessLine("Definition of Done confirmed")
      .getByRole("button", { name: "on the Definition of Done" })
      .click();
    await expect(definitionOfDone).toBeInViewport();
    await definitionOfDone.getByRole("button", { name: "Edit" }).click();
    await definitionOfDone
      .getByRole("textbox")
      .fill("The export holds only the filtered Tasks.\nThe tests pass.");
    await definitionOfDone.getByRole("button", { name: "Save", exact: true }).click();
    await definitionOfDone.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(definitionOfDone.getByText("Confirmed", { exact: true })).toBeVisible();
    await expect(readinessLine("Definition of Done confirmed")).toHaveClass(/task-checklist-met/);

    // Ready waits for a Pipeline, chosen on the rail, the Project's default listed first.
    await expect(markReady).toHaveCount(0);
    await expect(readinessLine("Pipeline chosen")).toContainText("Choose a Pipeline on the rail");
    await screenshotScenario(page, "pipeline-not-chosen", { inView: rail });
    await rail.getByRole("button", { name: "Choose a Pipeline" }).click();
    const choosing = page.getByRole("dialog");
    const choosingBody = choosing.locator(".dialog-body");
    const bodyHeight = (): Promise<number> => choosingBody.evaluate((body) => body.scrollHeight);
    const closedBodyHeight = await bodyHeight();
    const pipelines = await openPipelinePicker(choosing, "Pipeline");
    await expect(pipelines.getByRole("option").first()).toContainText("Project default");
    // Its list opens over the window: whole, at least as wide as the field, the body not grown for it.
    await expect(pipelines).toBeInViewport({ ratio: 1 });
    expect(await bodyHeight()).toBe(closedBodyHeight);
    const fieldBox = await choosing.getByRole("combobox", { name: "Pipeline" }).boundingBox();
    const listBox = await pipelines.boundingBox();
    expect(listBox?.width).toBeGreaterThanOrEqual(fieldBox?.width ?? Infinity);
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-choose-a-pipeline-open.png"),
    });
    await pipelines.getByRole("option", { name: "Quick fix", exact: true }).click();
    // Its Stages show at once, to edit for this Task in the same window before Save: Implement, Tests,
    // its conflict chain (Resolve and Test after Resolve) and Publish.
    const draftFlow = choosing.getByRole("region", { name: "Flow" });
    const draftStages = draftFlow.locator("[data-flow-stage]");
    await expect(draftStages).toHaveCount(5);
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-choose-a-pipeline.png") });
    // The edit is checked against the chosen Pipeline as it goes, before the Task follows it.
    const checked = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        request.url().endsWith("/stages/check") &&
        request.postDataJSON()?.stages?.length === 4,
    );
    const removeStage = async (name: string): Promise<void> => {
      await draftFlow.getByRole("button", { name, exact: true }).click();
      await choosing
        .getByRole("region", { name, exact: true })
        .getByRole("button", { name: `More for ${name}` })
        .click();
      await page
        .getByRole("menu")
        .getByRole("button", { name: `Remove ${name}` })
        .click();
    };
    await removeStage("Tests");
    await expect(draftStages).toHaveCount(4);
    expect((await checked).postDataJSON()).toMatchObject({ pipelineId: "quick-fix" });
    await removeStage("Implement");
    await expect(draftStages).toHaveCount(3);
    await choosing.getByRole("button", { name: "Save for this Task" }).click();
    await expect(page.getByText("Export keeps the filters follows Quick fix.")).toBeVisible();
    const quickFixRail = page.getByRole("region", { name: /^Pipeline · Quick fix/ });
    const railStages = quickFixRail.getByRole("list", { name: "Stages" });
    await expect(railStages.getByRole("listitem")).toHaveText([
      /Resolve/,
      /Test after Resolve/,
      /Publish/,
    ]);
    await expect(page.locator(".task-head-meta")).toContainText("Pipeline Quick fix");
    await expect(readinessLine("Pipeline chosen")).toHaveClass(/task-checklist-met/);

    await markReady.click();
    await expect(
      page.getByText("Export keeps the filters is Ready. Starting it is your call."),
    ).toBeVisible();
    await expect(beforeReady).toHaveCount(0);
    await expect(markReady).toHaveCount(0);
  },
);

test("the user mentions a Task with @ in a new Task's Description, and its page shows the chip that opens it", async ({
  page,
}) => {
  const project = await addedProject(page, "Mentioning work", "MW");
  const mentioned = await createdTask(page, project, "Ledger totals round to cents");
  await page.goto(`/projects/${project.id}`);
  await createFromTopBar(page, "Task");
  const dialog = page.getByRole("dialog", { name: "New Task" });
  // No "invoice" in the title: the chat's mention test searches for it in the same database.
  await dialog.getByLabel("Title").fill("Statements show the ledger totals");
  const description = dialog.getByRole("textbox", { name: "Description" });
  await description.fill("Use the totals from ");
  await description.pressSequentially("@ledger tot");
  const option = dialog.getByRole("option", { name: /Ledger totals round to cents/ });
  await expect(option).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-new-task-mention.png") });

  // Esc closes the picker alone; the window stays with what was written.
  await description.press("Escape");
  await expect(option).toBeHidden();
  await expect(dialog).toBeVisible();
  await description.pressSequentially("a");
  await expect(option).toBeVisible();
  await description.press("Enter");
  await expect(description).toHaveValue("Use the totals from @Ledger totals round to cents ");
  await description.pressSequentially("as they are.");
  await dialog.getByRole("button", { name: "Add the Task" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/tasks\//);

  const descriptionBlock = page
    .getByRole("region", { name: "Record" })
    .getByRole("region", { name: "Description" });
  const chip = descriptionBlock.getByRole("link", { name: "Ledger totals round to cents" });
  await expect(chip).toHaveClass(/record-mention/);
  await expect(descriptionBlock).toContainText(
    "Use the totals from Ledger totals round to cents as they are.",
  );

  // Edited again, the mention reads as the link it was saved as, and @ offers records there too.
  await descriptionBlock.getByRole("button", { name: "Edit" }).click();
  const editor = descriptionBlock.getByRole("textbox", { name: "Description" });
  await expect(editor).toHaveValue(
    `Use the totals from [@Ledger totals round to cents](/tasks/${mentioned.id}) as they are.`,
  );
  await editor.press("End");
  await editor.pressSequentially(" Like @ledger");
  const offered = descriptionBlock.getByRole("option", { name: /Ledger totals round to cents/ });
  await expect(offered).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-description-mention.png") });
  await editor.press("Escape");
  await expect(offered).toBeHidden();
  await expect(editor).toBeVisible();
  await descriptionBlock.getByRole("button", { name: "Cancel" }).click();

  await chip.click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${mentioned.id}`));
});

test(
  "the user pastes a screenshot into New Task, and the Task's page shows the picture",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Pasted work", "PW");
    await page.goto(`/projects/${project.id}`);
    await createFromTopBar(page, "Task");
    const dialog = page.getByRole("dialog", { name: "New Task" });
    const title = dialog.getByLabel("Title");
    await title.fill("The login button is cut off");
    await expect(dialog).toContainText("An image on the clipboard can be pasted here too.");

    // A screenshot tool's clipboard: one PNG, named as the browser names it, and no text.
    await title.evaluate(
      (field, base64) => {
        const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
        const clipboard = new DataTransfer();
        clipboard.items.add(new File([bytes], "image.png", { type: "image/png" }));
        field.dispatchEvent(
          new ClipboardEvent("paste", {
            clipboardData: clipboard,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      aPng([200, 60, 60]).toString("base64"),
    );
    const pasted = dialog.locator(".pending-attachments .attachment-open");
    await expect(pasted).toHaveText(/^Pasted image \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}\.png$/);
    await expect(title).toHaveValue("The login button is cut off");
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-new-task-pasted-image.png") });

    await dialog.getByRole("button", { name: "Add the Task" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/tasks\//);
    await page.getByRole("tab", { name: "Attachments" }).click();
    await expect(
      page
        .getByRole("region", { name: "Attachments", exact: true })
        .getByRole("button", { name: /^View Pasted image / }),
    ).toBeVisible();
  },
);

test("the board's filters narrow it by search, priority and Blocked, kept in its address until Clear", async ({
  page,
}) => {
  const project = await addedProject(page, "Filtered work", "FW");
  const addTask = async (title: string, fields: Partial<Task>): Promise<Task> => {
    const response = await page.request.post("/api/tasks", {
      data: { title, projectId: project.id, priority: "normal", ...fields },
    });
    expect(response.status()).toBe(201);
    return taskSchema.parse(await response.json());
  };
  const pairing = await addTask("Filtered pairing handshake", {
    priority: "high",
    tags: ["fw-radio"],
  });
  const flash = await addTask("Filtered flash layout", { tags: ["fw-radio"] });
  await addTask("Filtered manual pages", { priority: "low" });
  const dependency = await page.request.post(`/api/tasks/${flash.id}/dependencies`, {
    data: { blockerId: pairing.id },
  });
  expect(dependency.ok()).toBe(true);
  const titles = ["Filtered pairing handshake", "Filtered flash layout", "Filtered manual pages"];
  const shown = (): Promise<string[]> => titlesIn(page, "Backlog", titles);
  await page.goto("/work");
  await expect.poll(shown).toEqual(titles);

  const filters = page.getByRole("search", { name: "Filter the board" });
  await filters.getByLabel("Search Tasks").fill("handsh");
  await expect.poll(shown).toEqual(["Filtered pairing handshake"]);
  await filters.getByRole("button", { name: "Clear" }).click();
  await expect(filters.getByLabel("Search Tasks")).toHaveValue("");
  await expect.poll(shown).toEqual(titles);

  await expect(filters.getByRole("group", { name: "Tags" })).toHaveCount(0);
  await page.goto(`/work?tags=${encodeURIComponent('["fw-radio"]')}`);
  await expect.poll(shown).toEqual(titles);
  await expect(page).not.toHaveURL(/tags=/);

  await filters.getByLabel("Search Tasks").fill("fw-radio");
  await expect.poll(shown).toEqual(["Filtered pairing handshake", "Filtered flash layout"]);
  await filters.getByRole("button", { name: "Blocked" }).click();
  await expect.poll(shown).toEqual(["Filtered flash layout"]);

  await page.reload();
  await expect(filters.getByRole("button", { name: "Blocked" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect.poll(shown).toEqual(["Filtered flash layout"]);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-board-filters.png") });

  await filters.getByRole("button", { name: "Clear" }).click();
  await filters
    .getByRole("group", { name: "Priority" })
    .getByRole("button", { name: "Low" })
    .click();
  await expect.poll(shown).toEqual(["Filtered manual pages"]);
});

test("the Project filter narrows the board and Ideas, remembered by the browser, until Show all projects", async ({
  page,
}) => {
  const alpha = await addedProject(page, "Narrowed alpha", "NA");
  const beta = await addedProject(page, "Narrowed beta", "NB");
  // So that alpha and beta are never every Project, whichever other files have run.
  await addedProject(page, "Narrowed gamma", "NG");
  await createdTask(page, alpha, "Narrowed alpha telemetry");
  await createdTask(page, beta, "Narrowed beta telemetry");
  for (const [title, projectId] of [
    ["Narrowed beta idea", beta.id],
    ["Narrowed office-wide idea", null],
  ] as const) {
    const response = await page.request.post("/api/ideas", {
      data: { title, notes: "", projectId },
    });
    expect(response.status()).toBe(201);
  }
  const alphaCard = page.getByRole("article", { name: "Narrowed alpha telemetry" });
  const betaCard = page.getByRole("article", { name: "Narrowed beta telemetry" });
  const trigger = page.getByRole("button", { name: /^Project filter:/ });
  const showAll = page.getByRole("button", { name: /in other Projects.*Show all projects/ });
  await page.goto("/work");
  await expect(trigger).toHaveText(/All projects/);
  await expect(betaCard).toBeVisible();
  await expect(showAll).toHaveCount(0);

  await trigger.click();
  await page.getByRole("button", { name: `Show only ${alpha.name}` }).click();
  await expect(trigger).toHaveText(/Narrowed alpha/);
  await expect(alphaCard).toBeVisible();
  await expect(betaCard).toHaveCount(0);
  await expect(showAll).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-project-filter.png") });

  await page.reload();
  await expect(trigger).toHaveText(/Narrowed alpha/);
  await expect(betaCard).toHaveCount(0);
  await page.goto("/work/ideas");
  await expect(page.getByRole("article", { name: "Narrowed office-wide idea" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Narrowed beta idea" })).toHaveCount(0);

  await trigger.click();
  const projectsShown = page.getByRole("group", { name: "Projects shown" });
  await projectsShown.getByRole("button", { name: beta.name, exact: true }).click();
  await expect(trigger).toHaveText(/2 projects/);
  await expect(page.getByRole("article", { name: "Narrowed beta idea" })).toBeVisible();
  await projectsShown.getByRole("button", { name: alpha.name, exact: true }).click();
  await expect(trigger).toHaveText(/Narrowed beta/);
  await page.keyboard.press("Escape");
  await expect(projectsShown).toHaveCount(0);

  await page.goto("/work");
  await expect(alphaCard).toHaveCount(0);
  await expect(betaCard).toBeVisible();
  await showAll.click();
  await expect(trigger).toHaveText(/All projects/);
  await expect(alphaCard).toBeVisible();
  await expect(showAll).toHaveCount(0);
});

/** A choice of a seeded Decision: "Yes" or "No", the first recommended, unless given. */
function aChoice(
  question: string,
  options: readonly string[] = ["Yes", "No"],
  recommended = 0,
  reason = "It is simpler.",
): DecisionQuestion {
  return {
    kind: "choice",
    question,
    options: [...options],
    recommendation: { option: recommended, reason },
  };
}

/**
 * The columns a Decision is kept in, as the service writes them: the form in `questions`, and its
 * first question in `question`, `options` and `recommendation`, which the release before reads.
 */
function decisionColumns(questions: readonly DecisionQuestion[]): readonly string[] {
  const [first] = questions;
  if (first === undefined) throw new Error("A Decision asks a question.");
  if (questions.some((question) => question.kind === "choice-of-several")) {
    throw new Error(
      "Seed choices and open questions only: a choice of several is kept as a choice.",
    );
  }
  const recommendation =
    first.kind === "open" ? { option: 0, reason: first.why ?? "" } : first.recommendation;
  return [
    first.question,
    JSON.stringify(first.kind === "open" ? [] : first.options),
    JSON.stringify(recommendation),
    JSON.stringify(questions),
  ];
}

/**
 * An open Decision on the Task, in a Thread of its own, as a Stage's session would ask it: one
 * question of "Yes" or "No", or the form's questions.
 */
async function seedDecision(
  task: Task,
  asked: string | readonly DecisionQuestion[],
  attachmentIds: readonly string[] = [],
): Promise<SeededDecision> {
  const threadId = crypto.randomUUID();
  const decisionId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into threads (id, home_kind, home_id, role_key, title, state, tokens, started_at)
     values ($1, 'task', $2, 'developer', 'Implement', 'waiting', $3, now())`,
    [threadId, task.id, { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }],
  );
  await queryOfficeDatabase(
    `insert into decisions (id, thread_id, task_id, role_key, kind, question, context, options, recommendation, questions, attachment_ids, asked_at)
     values ($1, $2, $3, 'developer', 'question', $4, 'Both work.', $5, $6, $7, $8, now())`,
    [
      decisionId,
      threadId,
      task.id,
      ...decisionColumns(typeof asked === "string" ? [aChoice(asked)] : asked),
      JSON.stringify(attachmentIds),
    ],
  );
  return { threadId, decisionId };
}

/**
 * A Decision the shared user answered, in the Planner's Thread on the Task, as the service keeps
 * one: the form's answer in `form_answer`, and in `answer` as one, with who gave it.
 */
async function seedAnsweredDecision(
  page: Page,
  task: Task,
  questions: readonly DecisionQuestion[],
  formAnswer: DecisionFormAnswer,
): Promise<string> {
  const decisionId = crypto.randomUUID();
  const account = accountSchema.parse(await (await page.request.get("/api/account")).json());
  const user = { userId: account.id, name: account.name };
  const one =
    formAnswer.kind === "asked-again"
      ? { kind: "free-answer", text: formAnswer.generalComment ?? "" }
      : { kind: "free-answer", text: "Answered in the form." };
  const threadId = await seedThread(task.id, "Planning", [{ kind: "decision", decisionId }]);
  await queryOfficeDatabase(
    `insert into decisions (id, thread_id, task_id, role_key, kind, question, context, options, recommendation, questions, asked_at, answer, form_answer, answered_at)
     values ($1, $2, $3, 'planner', 'question', $4, 'Accounting imports CSV; the API clients read JSON.', $5, $6, $7, now(), $8, $9, now())`,
    [
      decisionId,
      threadId,
      task.id,
      ...decisionColumns(questions),
      JSON.stringify({ ...one, user }),
      JSON.stringify(formAnswer),
    ],
  );
  return threadId;
}

/**
 * Needs you, or Before Ready in its place, sits above the record's tabs, as wide as the record; the
 * conversation has its own column beside them on a wide page, and comes after them below 1281px.
 * Measured with the page at its top: scrolled, the sticky conversation stays where it is.
 */
async function expectNeedsYouInTheRecordColumn(page: Page, block: Locator): Promise<void> {
  await page.locator(".shell-main").evaluate((view) => view.scrollTo({ top: 0 }));
  const blockBox = await block.boundingBox();
  const tabBox = await page.getByRole("tab", { name: "Overview" }).boundingBox();
  const recordBox = await page.getByRole("region", { name: "Record" }).boundingBox();
  const conversationBox = await page
    .getByRole("complementary", { name: "Conversation" })
    .boundingBox();
  if (!blockBox || !tabBox || !recordBox || !conversationBox) throw new Error("Not on the page");
  expect(blockBox.y + blockBox.height).toBeLessThanOrEqual(tabBox.y);
  expect(blockBox.x).toBeCloseTo(recordBox.x, 0);
  expect(blockBox.width).toBeCloseTo(recordBox.width, 0);
  if ((page.viewportSize()?.width ?? 0) > 1280) {
    expect(conversationBox.x).toBeGreaterThan(blockBox.x + blockBox.width);
    expect(conversationBox.y).toBeCloseTo(blockBox.y, 0);
  } else {
    expect(conversationBox.y).toBeGreaterThan(recordBox.y);
  }
}

interface SeededDecision {
  readonly threadId: string;
  readonly decisionId: string;
}

/**
 * Catches the answers to a seeded Decision before they reach the service, where the asking
 * person's session would take them (and the scripted engine's sessions belong to people.e2e.ts),
 * and answers as the service does, with the Thread. The answers sent are returned as they come.
 */
async function catchAnswers(
  page: Page,
  { threadId, decisionId }: SeededDecision,
): Promise<readonly unknown[]> {
  const thread: unknown = await (await page.request.get(`/api/threads/${threadId}`)).json();
  const answers: unknown[] = [];
  await page.route(`**/api/decisions/${decisionId}/answer`, async (route) => {
    answers.push(route.request().postDataJSON());
    await route.fulfill({ json: thread });
  });
  return answers;
}

/** How many lines of text an element without padding is tall. */
async function linesShown(text: Locator): Promise<number> {
  return text.evaluate((element) => {
    const { lineHeight, height } = getComputedStyle(element);
    return Math.round(Number.parseFloat(height) / Number.parseFloat(lineHeight));
  });
}

test("a long question stays on one line in the Task page's slim Needs you bar", async ({
  page,
}) => {
  const project = await addedProject(page, "Slim bar", "SB");
  const task = await createdTask(page, project, "Slim bar export");
  const step =
    "Take the shots outdoors on a clear night, resting and hand-held, and keep them all.";
  await seedDecision(
    task,
    `${Array(6).fill(step).join(" ")}\nA. Put the files in a folder.\n\nB. Keep them to yourself.`,
  );
  await page.setViewportSize({ width: 1280, height: 400 });
  await page.goto(`/tasks/${task.id}`);
  await expect(page.getByRole("region", { name: "Needs you" })).toContainText("Take the shots");
  await page.locator(".shell-main").evaluate((scroller) => {
    scroller.scrollTop = scroller.scrollHeight;
  });

  const slimBar = page.getByRole("group", { name: "Needs you, out of view" });
  await expect(slimBar).toBeInViewport();
  const question = slimBar.locator(".needs-you-bar-question");
  await expect(question).toContainText("Take the shots outdoors");
  expect(await linesShown(question)).toBe(1);
  await page.screenshot({ path: path.join(SCREENSHOTS, "1280-task-slim-needs-you-bar.png") });
});

test("a long context stays on one line on a Decision's compact card in Now", async ({ page }) => {
  const project = await addedProject(page, "Long context", "LC");
  const task = await createdTask(page, project, "Long context export");
  const { decisionId } = await seedDecision(task, [
    aChoice("Which long exports go out?", ["Paid ones", "Every one"], 0, "Books close."),
    aChoice("Zip the long exports?", ["Zip them", "Leave them plain"], 0, "They are big."),
  ]);
  const sentence = "Finance reads the export once a month, and both ways of writing it work.";
  await queryOfficeDatabase("update decisions set context = $2 where id = $1", [
    decisionId,
    Array(6).fill(sentence).join(" "),
  ]);
  await page.goto("/now");
  const card = page
    .getByRole("region", { name: "Needs you" })
    .getByRole("region", { name: /^Decision: Which long exports go out\?/ });
  const context = card.locator(".decision-context");
  await expect(context).toContainText("Finance reads the export");
  expect(await linesShown(context)).toBe(1);
  await card.screenshot({ path: path.join(SCREENSHOTS, "1280-decision-compact-long-context.png") });
});

test("the Project filter narrows Needs you, and the status strip, until Show all projects", async ({
  page,
}) => {
  const alpha = await addedProject(page, "Waiting alpha", "WA");
  const beta = await addedProject(page, "Waiting beta", "WB");
  await seedDecision(await createdTask(page, alpha, "Waiting alpha export"), "Export as CSV?");
  await seedDecision(await createdTask(page, beta, "Waiting beta export"), "Export as JSON?");
  const trigger = page.getByRole("button", { name: /^Project filter:/ });
  const needsYou = page.getByRole("region", { name: "Needs you" });
  const alphaDecision = needsYou.getByRole("region", { name: "Decision: Export as CSV?" });
  const betaDecision = needsYou.getByRole("region", { name: "Decision: Export as JSON?" });
  const strip = page.getByRole("status", { name: "Status strip" });
  await page.goto("/now");
  await expect(alphaDecision).toBeVisible();
  await expect(betaDecision).toBeVisible();

  await trigger.click();
  await page.getByRole("button", { name: `Show only ${alpha.name}` }).click();
  await expect(alphaDecision).toBeVisible();
  await expect(betaDecision).toHaveCount(0);
  // Waiting for you may hold an item of another file's too, named after Needs you's count.
  await expect(strip.getByRole("button", { name: /need/ })).toHaveAccessibleName(
    /^1 needs you, \d+ more in other Projects(, \d+ waiting for you)?$/,
  );
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-project-filter-now.png") });

  await page.goto("/projects");
  await expect(page.getByRole("link", { name: /Waiting alpha/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Waiting beta/ })).toBeVisible();
  await expect(page.getByText(/hidden by the Project filter/)).toHaveCount(0);

  await page.goto("/now");
  await needsYou
    .getByRole("button", { name: /needs? you in other Projects.*Show all projects/ })
    .click();
  await expect(trigger).toHaveText(/All projects/);
  await expect(betaDecision).toBeVisible();
  await expect(strip).not.toContainText("in other Projects");
});

test("the user saves the board's filters as a view, applies it and removes it", async ({
  page,
}) => {
  const project = await addedProject(page, "Viewed work", "VW");
  for (const [title, priority] of [
    ["Viewed radio driver", "high"],
    ["Viewed radio notes", "low"],
    ["Viewed release checklist", "high"],
  ] as const) {
    const response = await page.request.post("/api/tasks", {
      data: { title, projectId: project.id, priority },
    });
    expect(response.status()).toBe(201);
  }
  const titles = ["Viewed radio driver", "Viewed release checklist", "Viewed radio notes"];
  const shown = (): Promise<string[]> => titlesIn(page, "Backlog", titles);
  await page.goto("/work");
  await expect.poll(shown).toEqual(titles);

  const filters = page.getByRole("search", { name: "Filter the board" });
  const views = filters.getByRole("group", { name: "Views" });
  await filters.getByLabel("Search Tasks").fill("radio");
  await filters
    .getByRole("group", { name: "Priority" })
    .getByRole("button", { name: "High" })
    .click();
  await expect.poll(shown).toEqual(["Viewed radio driver"]);

  const name = `Radio work ${Date.now()}`;
  await views.getByRole("button", { name: "Save view…" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Save the view" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Name").press("Enter");
  await expect(dialog).toBeHidden();
  const view = views.getByRole("button", { name, exact: true });
  await expect(view).toHaveAttribute("aria-pressed", "true");
  await expect(views.getByRole("button", { name: "Save view…" })).toBeHidden();

  await filters.getByRole("button", { name: "Clear" }).click();
  await expect.poll(shown).toEqual(titles);
  await expect(view).toHaveAttribute("aria-pressed", "false");
  await view.click();
  await expect.poll(shown).toEqual(["Viewed radio driver"]);
  await expect(view).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-saved-view.png") });

  await view.click();
  await expect.poll(shown).toEqual(titles);

  await view.click();
  await views.getByRole("button", { name: `Remove the view ${name}` }).click();
  await expect(view).toBeHidden();
  await expect.poll(shown).toEqual(["Viewed radio driver"]);
});

test("the top bar's search finds records and people, follows the Project filter, and opens the pick", async ({
  page,
}) => {
  const alpha = await addedProject(page, "Searched alpha", "SA");
  const beta = await addedProject(page, "Searched beta", "SB");
  // So that alpha is never every Project, whichever other files have run.
  await addedProject(page, "Searched gamma", "SG");
  await createdTask(page, alpha, "Quokka redirect");
  const telemetry = await createdTask(page, beta, "Quokka telemetry");
  const idea = await page.request.post("/api/ideas", {
    data: { title: "Quokka office-wide idea", notes: "", projectId: null },
  });
  expect(idea.status()).toBe(201);
  const document = await page.request.post(
    `/api/tasks/${telemetry.id}/attachments/files?${new URLSearchParams({ fileName: "quokka-notes.md", mediaType: "text/markdown" })}`,
    {
      headers: { "content-type": "application/octet-stream" },
      data: Buffer.from("# Quokka notes\n\nCount the hops."),
    },
  );
  expect(document.status()).toBe(201);
  const [preset] = presetListSchema.parse(await (await page.request.get("/api/presets")).json());
  if (!preset) throw new Error("The Office offers its presets.");
  const hired = await page.request.post("/api/roles", {
    data: { card: { ...preset.card, name: "Quinta", title: "Quokka Keeper", skills: [] } },
  });
  expect(hired.status()).toBe(201);
  const { key: keeper } = roleSchema.parse(await hired.json());

  const search = page.getByRole("combobox", { name: "Search The Office" });
  const found = page.getByRole("listbox", { name: "Found" });
  const showAll = page.getByRole("button", {
    name: /matches in other Projects.*Show all projects/,
  });
  await page.goto("/work");
  await page.getByRole("button", { name: /^Project filter:/ }).click();
  await page.getByRole("button", { name: `Show only ${alpha.name}` }).click();

  await page.keyboard.press("ControlOrMeta+K");
  await expect(search).toBeFocused();
  await page.keyboard.type("quok");
  await expect(found.getByRole("option", { name: "Quokka redirect" })).toBeVisible();
  await expect(found.getByRole("option", { name: "Quokka office-wide idea" })).toBeVisible();
  await expect(found.getByRole("option", { name: "Quokka telemetry" })).toHaveCount(0);
  await expect(showAll).toHaveText(/2 more matches in other Projects/);
  await page.keyboard.press("ArrowDown");
  await expect(found.getByRole("option", { name: "Quokka office-wide idea" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-top-bar-search.png") });

  await showAll.click();
  await expect(showAll).toHaveCount(0);
  await expect(found.getByRole("option", { name: "quokka-notes.md" })).toBeVisible();
  await search.fill("quokka tele");
  await expect(found.getByRole("option")).toHaveCount(1);
  await expect(found.getByRole("option", { name: "Quokka telemetry" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/tasks/${telemetry.id}$`));
  await expect(search).toHaveValue("");

  await page.keyboard.press("ControlOrMeta+K");
  await page.keyboard.type("quokka notes");
  await found.getByRole("option", { name: "quokka-notes.md" }).click();
  await expect(page.getByRole("dialog")).toContainText("Count the hops.");
  await page.keyboard.press("Escape");

  await page.keyboard.press("ControlOrMeta+K");
  await page.keyboard.type("quinta keep");
  await found.getByRole("option", { name: "Quinta · Quokka Keeper" }).click();
  await expect(page).toHaveURL(new RegExp(`/people/${keeper}$`));
});

test(
  "the top bar's search finds a Task by the first 8 characters of its ID and opens it",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Searched by ID", "SI");
    const task = await createdTask(page, project, "Wombat found by its ID");
    const search = page.getByRole("combobox", { name: "Search The Office" });
    const found = page.getByRole("listbox", { name: "Found" });

    await page.goto("/work");
    await search.click();
    await page.keyboard.type(task.id.slice(0, 8));
    await expect(found.getByRole("option").first()).toHaveAccessibleName("Wombat found by its ID");
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
  },
);

test(
  "a Task's page shows its record, takes Attachments of every kind and opens them",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Task page", "TP");
    const idea = await page.request.post("/api/ideas", {
      data: {
        title: "Sign-in keeps the page",
        notes: "Users land on the home page.",
        projectId: project.id,
      },
    });
    const ideaId = ((await idea.json()) as { id: string }).id;
    await page.request.post(`/api/ideas/${ideaId}/shape`, { data: { projectId: project.id } });
    await page.goto("/work");
    await page.getByRole("link", { name: "Sign-in keeps the page" }).click();

    await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]+$/);
    await expect(
      page.getByRole("heading", { name: "Sign-in keeps the page", level: 2 }),
    ).toBeVisible();
    const record = page.getByRole("region", { name: "Record" });
    // Out of Planning the blocks are folded to one line.
    await expect(record.getByText("Not written yet", { exact: true })).toBeVisible();
    await expect(record.getByText("No Plan yet", { exact: true })).toBeVisible();
    // Shaped from an Idea, it has no Pipeline yet, nor any Stages to show.
    const rail = page.getByRole("region", { name: "Pipeline · Not chosen yet" });
    await expect(rail).toContainText("Pipeline not chosen yet.");
    await expect(rail.getByRole("list", { name: "Stages" })).toHaveCount(0);
    // The Idea's notes are its Description; the Planner may not be hired yet. The Description
    // starts open, with the Task's Origin inside it.
    const description = record.getByRole("region", { name: "Description" });
    const descriptionFold = description.getByRole("button", { name: /^Description/ });
    const origin = description.getByRole("region", { name: "Origin" });
    await expect(descriptionFold).toHaveAttribute("aria-expanded", "true");
    await expect(description.locator(".task-plan-text")).toContainText(
      "Users land on the home page.",
    );
    await expect(origin.getByRole("link", { name: "Sign-in keeps the page" })).toBeVisible();
    await expect(origin.getByText("Users land on the home page.")).toBeVisible();

    // The fold is this browser's memory of this Task, so it survives a reload.
    await descriptionFold.click();
    await expect(descriptionFold).toHaveAttribute("aria-expanded", "false");
    await expect(origin).toBeHidden();
    await page.reload();
    await expect(descriptionFold).toHaveAttribute("aria-expanded", "false");
    await expect(origin).toBeHidden();
    await descriptionFold.click();
    await expect(origin).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Conversation" })).toContainText(
      /plans from the title and the Description|Planning opens one with/,
    );

    const files = [
      {
        name: "plan.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("# Plan\n\nKeep the path."),
      },
      { name: "screen.png", mimeType: "image/png", buffer: Buffer.from("not really a png") },
      { name: "themes.css", mimeType: "text/css", buffer: Buffer.from(THEMES_CSS) },
      { name: "export.zip", mimeType: "application/zip", buffer: Buffer.from([80, 75, 3, 4, 0]) },
    ];
    await page.getByRole("tab", { name: "Attachments" }).click();
    await expect(page).toHaveURL(/recordTab=attachments/);
    const attachments = page.getByRole("region", { name: "Attachments", exact: true });
    const addAttachment = attachments.getByRole("button", { name: "Add" });
    for (const file of files) {
      await addAttachment.click();
      await page.getByRole("menuitem", { name: "Upload files" }).click();
      await page.getByRole("dialog").getByLabel("File to attach").setInputFiles(file);
      await expect(page.getByText(`${file.name} attached.`)).toBeVisible();
    }
    await addAttachment.click();
    await page.getByRole("menuitem", { name: "Upload files" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Link", { exact: true }).click();
    await dialog.getByLabel("Address").fill("https://example.com/sign-in");
    await dialog.getByRole("button", { name: "Add the link" }).click();
    await expect(page.getByText("https://example.com/sign-in attached.")).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-task.png") });

    await expect(page.getByRole("tab", { name: "Attachments" })).toContainText("5");
    await page.reload();
    await attachments.getByRole("button", { name: "plan.md" }).click();
    const plan = page.getByRole("dialog").filter({ hasText: "plan.md" });
    await expect(plan.getByRole("heading", { name: "Plan", exact: true })).toBeVisible();
    await expect(plan).toContainText("Keep the path.");
    const [planDownload] = await Promise.all([
      page.waitForEvent("download"),
      plan.getByRole("link", { name: "Download" }).click(),
    ]);
    expect(planDownload.suggestedFilename()).toBe("plan.md");
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    // Any other text file opens in the same window, as plain text with its line numbers.
    await attachments.getByRole("button", { name: "themes.css" }).click();
    const themes = page.getByRole("dialog").filter({ hasText: "themes.css" });
    await expect(themes.locator(".plain-text-file-lines")).toHaveText(THEMES_CSS.trimEnd());
    await expect(themes.locator(".plain-text-file-numbers")).toHaveText("1\n2\n3\n4\n5\n6\n7");
    await expect(themes.getByRole("link", { name: "Download" })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-text-file.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-text-file.png") });
    await page.emulateMedia({ colorScheme: "light" });
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await attachments.getByRole("button", { name: "View screen.png" }).click();
    const viewer = page.getByRole("dialog").filter({ hasText: "screen.png" });
    const original = viewer.getByRole("link", { name: "Open the original" });
    const image = await page.request.get((await original.getAttribute("href")) ?? "");
    expect(image.headers()["content-type"]).toBe("image/png");
    const [imageDownload] = await Promise.all([
      page.waitForEvent("download"),
      viewer.getByRole("link", { name: "Download" }).click(),
    ]);
    expect(imageDownload.suggestedFilename()).toBe("screen.png");
    await page.keyboard.press("Escape");
    const download = page.waitForEvent("download");
    await attachments.getByRole("link", { name: "export.zip" }).click();
    expect((await download).suggestedFilename()).toBe("export.zip");
    await expect(
      attachments.getByRole("link", { name: "https://example.com/sign-in" }),
    ).toHaveAttribute("target", "_blank");

    await createFromTopBar(page, "Idea");
    await page.keyboard.type("Remember the page per tab");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Idea captured: Remember the page per tab.")).toBeVisible();
    await page.goto("/work/ideas");
    await expect(
      page.getByRole("article", { name: "Remember the page per tab" }).getByText("Task page"),
    ).toBeVisible();
  },
);

/** A text file that isn't Markdown, which the document window shows as plain text. */
const THEMES_CSS = `:root {
  --accent: #0a84ff;
  --surface: #ffffff;
}
.dark {
  --accent: #409cff;
}
`;

/** A PNG chunk: its length, type, data and checksum. */
function pngChunk(type: string, data: Buffer): Buffer {
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

/** A solid PNG of `rgb`, so a screenshot shows the images apart. */
function aPng(rgb: readonly [number, number, number], width = 320, height = 200): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill(rgb).flat())]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlib.deflateSync(Buffer.concat(Array(height).fill(row)))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function attachedImage(
  page: Page,
  task: Task,
  name: string,
  png: Buffer,
): Promise<Attachment> {
  const response = await page.request.post(
    `/api/tasks/${task.id}/attachments/files?${new URLSearchParams({ fileName: name, mediaType: "image/png" })}`,
    { headers: { "content-type": "application/octet-stream" }, data: png },
  );
  expect(response.status()).toBe(201);
  return attachmentSchema.parse(await response.json());
}

test("a recording shows among a Task's screenshots with a play mark and its length, and plays in the viewer", async ({
  page,
}) => {
  const project = await addedProject(page, "Recordings", "RC");
  const task = await createdTask(page, project, "Switch the kitchen lights");
  await attachedImage(page, task, "home-lights.png", aPng([232, 237, 247], 108, 240));
  // Two seconds of H.264, as screenrecord makes it.
  const recording = readFileSync(path.join(import.meta.dirname, "recording.mp4"));
  const uploaded = await page.request.post(
    `/api/tasks/${task.id}/attachments/files?${new URLSearchParams({ fileName: "kitchen-on.mp4", mediaType: "video/mp4" })}`,
    { headers: { "content-type": "application/octet-stream" }, data: recording },
  );
  expect(uploaded.status()).toBe(201);

  await page.goto(`/tasks/${task.id}?recordTab=attachments`);
  const attachments = page.getByRole("region", { name: "Attachments", exact: true });
  const thumbnail = attachments.getByRole("button", {
    name: "View kitchen-on.mp4, a recording of 0:02",
  });
  await expect(thumbnail).toContainText("0:02");
  expect(await thumbnail.boundingBox()).toMatchObject({ width: 160, height: 100 });
  await page.screenshot({ path: path.join(OFFICE_SCREENSHOTS, "task-gallery-recording.png") });

  await thumbnail.focus();
  await page.keyboard.press("Enter");
  const viewer = page.getByRole("dialog").filter({ hasText: "kitchen-on.mp4" });
  await expect(viewer).toContainText("2 of 2");
  const player = viewer.locator("video");
  await expect(player).toHaveAttribute("controls");
  // It plays on from the middle, which the browser reaches by asking for a range.
  await player.evaluate(async (video: HTMLVideoElement) => {
    video.currentTime = 1;
    await video.play();
  });
  await expect
    .poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime))
    .toBeGreaterThan(1);
  await player.evaluate((video: HTMLVideoElement) => video.pause());
  await page.screenshot({ path: path.join(OFFICE_SCREENSHOTS, "recording-viewer.png") });
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
});

test(
  "a Decision form with nothing to look at is answered in place: each choice at its recommendation, the open question in words, each with its comment",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Decisions in place", "DI");
    const task = await createdTask(page, project, "Pick an export format");
    const form = await seedDecision(task, [
      aChoice("Export as CSV or as JSON?", ["CSV", "JSON"], 0, "Accounting imports CSV."),
      aChoice("Keep the old export too?", ["Keep it", "Remove it"], 1, "Nobody reads it."),
      {
        kind: "open",
        question: "What should the file be called?",
        why: "The download needs a name.",
      },
    ]);
    const toAskAgain = await seedDecision(task, "Zip the export?");
    const answers = await catchAnswers(page, form);
    const askedAgain = await catchAnswers(page, toAskAgain);

    await page.goto(`/tasks/${task.id}`);
    const needsYou = page.getByRole("region", { name: "Needs you" });
    const card = needsYou.getByRole("region", {
      name: "Decision: Export as CSV or as JSON? (and 2 more questions)",
    });
    const format = card.getByRole("group", { name: "Question 1" });
    const oldExport = card.getByRole("group", { name: "Question 2" });
    const fileName = card.getByRole("group", { name: "Question 3" });
    await expect(card).toBeVisible();
    await expectNeedsYouInTheRecordColumn(page, needsYou);
    await page.setViewportSize({ width: 1100, height: 900 });
    await expectNeedsYouInTheRecordColumn(page, needsYou);
    await page.setViewportSize({ width: 1600, height: 900 });
    // Each choice starts at its recommended option, the one marked so, with "None of these" last.
    const formatChoice = format.getByRole("radiogroup", { name: "Export as CSV or as JSON?" });
    await expect(formatChoice.getByRole("radio")).toHaveCount(3);
    await expect(formatChoice.getByRole("radio", { name: /^CSV/ })).toBeChecked();
    await expect(formatChoice.getByRole("radio").last()).toHaveAccessibleName(
      "None of these: answer in words",
    );
    await expect(formatChoice.locator("label").filter({ hasText: "Recommended" })).toHaveText(
      /^CSV/,
    );
    await expect(format.getByText(/recommends “CSV”: Accounting imports CSV\./)).toBeVisible();
    const oldExportChoice = oldExport.getByRole("radiogroup", { name: "Keep the old export too?" });
    await expect(oldExportChoice.getByRole("radio", { name: /^Remove it/ })).toBeChecked();
    await expect(oldExportChoice.locator("label").filter({ hasText: "Recommended" })).toHaveText(
      /^Remove it/,
    );
    await expect(fileName.getByRole("radio")).toHaveCount(0);
    await expect(fileName).toContainText("The download needs a name.");

    // Submit waits for the open question, naming it, and the progress line leads there.
    const submit = card.getByRole("button", { name: "Submit", exact: true });
    const progress = card.locator(".decision-progress");
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAttribute("title", "Answer question 3 first.");
    await expect(progress).toContainText("2 of 3 answered");
    await card.getByRole("button", { name: "Question 3 needs an answer" }).click();
    const fileNameWords = fileName.getByRole("textbox", { name: /^Your answer\W*$/ });
    await expect(fileNameWords).toBeFocused();
    await card.scrollIntoViewIfNeeded();
    await screenshotScenario(page, "decision-form-in-place");

    // Another option with a comment; "None of these", whose words are then the answer; the words.
    await formatChoice.getByRole("radio", { name: "JSON", exact: true }).check();
    await format.getByRole("button", { name: "Add a comment" }).click();
    await format
      .getByRole("textbox", { name: "Comment", exact: true })
      .fill("The API clients read JSON.");
    await oldExportChoice.getByRole("radio", { name: "None of these: answer in words" }).check();
    await expect(oldExport.getByRole("button", { name: "Add a comment" })).toHaveCount(0);
    await fileNameWords.fill("invoices.json");
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAttribute("title", "Answer question 2 in its words first.");
    await expect(progress).toContainText("2 of 3 answered");
    await oldExport
      .getByRole("textbox", { name: /^Your answer in words/ })
      .fill("Keep it for a release, then remove it.");
    await expect(progress).toContainText("3 of 3 answered");
    await expect(progress).toContainText("Ready to submit");
    await card.getByRole("textbox", { name: "General comment" }).fill("Ship it with the release.");
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect
      .poll(() => answers)
      .toEqual([
        {
          kind: "submitted",
          answers: [
            { kind: "option", option: 1, comment: "The API clients read JSON." },
            { kind: "words", text: "Keep it for a release, then remove it." },
            { kind: "words", text: "invoices.json" },
          ],
          generalComment: "Ship it with the release.",
        },
      ]);

    // Ask me again asks what to explain or change first, and Cancel leaves the form as it was.
    const zip = needsYou.getByRole("region", { name: "Decision: Zip the export?" });
    const askAgainStep = zip.getByRole("region", { name: "Ask me again" });
    await zip.getByRole("button", { name: "Ask me again" }).click();
    await expect(zip.getByRole("button", { name: "Submit", exact: true })).toHaveCount(0);
    await askAgainStep.getByRole("button", { name: "Cancel" }).click();
    await expect(askAgainStep).toHaveCount(0);
    await expect(zip.getByRole("button", { name: "Submit", exact: true })).toBeEnabled();
    await zip.getByRole("button", { name: "Ask me again" }).click();
    await askAgainStep
      .getByRole("textbox", { name: /^What should .+ explain or change\?/ })
      .fill("One zip, or one per month?");
    await askAgainStep.getByRole("button", { name: "Ask me again" }).click();
    await expect
      .poll(() => askedAgain)
      .toEqual([{ kind: "asked-again", generalComment: "One zip, or one per month?" }]);
  },
);

test("a Decision with Attachments is accepted on its compact card, or answered in its window, its draft kept between", async ({
  page,
}) => {
  const project = await addedProject(page, "Decision pictures", "DP");
  const task = await createdTask(page, project, "Choose a look");
  const pictures = [];
  for (const [index, name] of ["today.png", "wider.png", "taller.png", "plain.png"].entries()) {
    pictures.push(await attachedImage(page, task, name, aPng([60 * index, 120, 200])));
  }
  const removed = await attachedImage(page, task, "removed.png", aPng([200, 60, 60]));
  const link = await page.request.post(`/api/tasks/${task.id}/attachments/links`, {
    data: { name: "The brand guide", url: "https://example.com/brand-guide" },
  });
  expect(link.status()).toBe(201);
  const { id: linkId } = attachmentSchema.parse(await link.json());
  const brief = await page.request.post(
    `/api/tasks/${task.id}/attachments/files?${new URLSearchParams({ fileName: "brief.md", mediaType: "text/markdown" })}`,
    {
      headers: { "content-type": "application/octet-stream" },
      data: Buffer.from("# Brief\n\nKeep it plain."),
    },
  );
  expect(brief.status()).toBe(201);
  const { id: briefId } = attachmentSchema.parse(await brief.json());
  const notNamed = await attachedImage(page, task, "not-named.png", aPng([10, 10, 10]));
  const question = "Which look should the export take?";
  const seeded = await seedDecision(task, question, [
    ...pictures.map(({ id }) => id),
    removed.id,
    linkId,
    briefId,
  ]);
  expect(
    (
      await page.request.post("/api/attachments/remove", {
        data: { attachmentIds: [removed.id] },
      })
    ).status(),
  ).toBe(204);
  const answers = await catchAnswers(page, seeded);

  // The compact card: the context's first line, question 1 with its recommendation, Accept, and
  // the way to the window, where the Attachments are.
  await page.goto(`/tasks/${task.id}`);
  const card = page
    .getByRole("region", { name: "Needs you" })
    .getByRole("region", { name: `Decision: ${question}` });
  const first = card.getByRole("region", { name: "Question 1" });
  await expect(card.locator(".decision-context")).toHaveText("Both work.");
  await expect(first).toContainText(question);
  await expect(first.locator(".decision-compact-recommended")).toHaveText(/^Yes/);
  await expect(first).toContainText("recommends it: It is simpler.");
  await expect(card.locator(".decision-compact-more")).toHaveText(
    "6 Attachments to look at in Open details",
  );
  await expect(card.getByRole("radio")).toHaveCount(0);
  await expect(card.getByRole("button", { name: /^View / })).toHaveCount(0);
  await screenshotScenario(page, "decision-form-compact");
  await card.getByRole("button", { name: "Accept" }).click();
  await expect
    .poll(() => answers)
    .toEqual([{ kind: "submitted", answers: [{ kind: "option", option: 0 }] }]);

  // The window: the context, the Attachments it names, the question with the recommended option
  // picked.
  await card.getByRole("button", { name: "Open details" }).click();
  const details = page.getByRole("dialog", { name: /^Decision/ });
  await expect(details).toContainText(question);
  await expect(details).toContainText("Both work.");
  const choice = details.getByRole("radiogroup", { name: question });
  await expect(choice.getByRole("radio", { name: /^Yes/ })).toBeChecked();
  await expect(
    choice.getByRole("radio", { name: "None of these: answer in words" }),
  ).not.toBeChecked();
  await expect(details.getByRole("button", { name: /^View / })).toHaveCount(4);
  await expect(details.getByRole("link", { name: "The brand guide" })).toBeVisible();
  await expect(details.getByRole("button", { name: `View ${notNamed.name}` })).toHaveCount(0);
  await expect(details.getByRole("button", { name: "View removed.png" })).toHaveCount(0);
  const size = await details.getByRole("button", { name: "View today.png" }).boundingBox();
  expect(size).toMatchObject({ width: 160, height: 100 });
  await screenshotScenario(page, "decision-form-window-attachments");

  // The Attachment viewer opens over the window, and Esc closes the viewer alone.
  await details.getByRole("button", { name: "View wider.png" }).click();
  await expect(page.getByRole("heading", { name: "wider.png" })).toBeVisible();
  await expect(page.getByText("2 of 4")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "taller.png" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "taller.png" })).toHaveCount(0);
  await expect(details).toBeVisible();

  // A document opens over the window just the same.
  await details.getByRole("button", { name: "brief.md" }).click();
  await expect(page.getByRole("heading", { name: "brief.md" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "brief.md" })).toHaveCount(0);
  await expect(details).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);

  // The Needs you panel shows the same card: over it, each Esc closes what is on top.
  await page
    .getByRole("status", { name: "Status strip" })
    .getByRole("button", { name: /needs? you/ })
    .click();
  const panel = page.getByRole("dialog").filter({ hasText: "oldest first" });
  await panel
    .getByRole("region", { name: `Decision: ${question}` })
    .getByRole("button", { name: "Open details" })
    .click();
  await details.getByRole("button", { name: "View wider.png" }).click();
  await expect(page.getByRole("heading", { name: "wider.png" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "wider.png" })).toHaveCount(0);
  await expect(details).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // Closing the window keeps the draft, and Accept waits while the draft differs from it.
  await card.getByRole("button", { name: "Open details" }).click();
  await choice.getByRole("radio", { name: "No", exact: true }).check();
  await details.getByRole("button", { name: "Add a comment" }).click();
  await details
    .getByRole("textbox", { name: "Comment", exact: true })
    .fill("Today's look is too busy.");
  await details.getByRole("button", { name: "Close", exact: true }).click();
  await expect(details).toHaveCount(0);
  await expect(card.getByText("Draft kept · 1 change")).toBeVisible();
  await expect(card.getByRole("button", { name: "Accept" })).toHaveCount(0);
  await card.getByRole("button", { name: "Open details" }).click();
  await expect(choice.getByRole("radio", { name: "No", exact: true })).toBeChecked();
  await expect(details.getByRole("textbox", { name: "Comment", exact: true })).toHaveValue(
    "Today's look is too busy.",
  );
  await details.getByRole("button", { name: "Submit", exact: true }).click();
  await expect
    .poll(() => answers.at(-1))
    .toEqual({
      kind: "submitted",
      answers: [{ kind: "option", option: 1, comment: "Today's look is too busy." }],
    });
  await expect(details).toHaveCount(0);
  // A sent draft is gone, so Accept is back.
  await expect(card.getByRole("button", { name: "Accept" })).toBeVisible();

  // None of these: Submit waits for the answer in words.
  await card.getByRole("button", { name: "Open details" }).click();
  await choice.getByRole("radio", { name: "None of these: answer in words" }).check();
  const submit = details.getByRole("button", { name: "Submit", exact: true });
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAttribute("title", "Pick an option or write your answer first.");
  await details
    .getByRole("textbox", { name: /^Your answer in words/ })
    .fill("Take today's look, a little wider.");
  await submit.click();
  await expect
    .poll(() => answers.at(-1))
    .toEqual({
      kind: "submitted",
      answers: [{ kind: "words", text: "Take today's look, a little wider." }],
    });
  await expect(details).toHaveCount(0);
});

test("a Decision of eight questions shows compact, is answered question by question in its window, and keeps its draft in the Needs you panel", async ({
  page,
}) => {
  const project = await addedProject(page, "Long Decision forms", "LF");
  const task = await createdTask(page, project, "Plan the invoice export");
  const questions: readonly DecisionQuestion[] = [
    aChoice("Which invoices go in the export?", ["Paid ones", "Every one"], 0, "Books close."),
    aChoice("Keep the old invoice export?", ["Keep it", "Remove it"], 1, "Nobody reads it."),
    { kind: "open", question: "What should the invoice file be called?" },
    aChoice("Where does the export button go?", ["The toolbar", "The menu"], 0, "Daily use."),
    aChoice("Zip large invoice exports?", ["Zip them", "Leave them plain"], 0, "They are big."),
    aChoice("Which dates are exported?", ["This month", "Any range"], 1, "Quarters close."),
    { kind: "open", question: "Who hears when an export fails?", why: "Someone must retry." },
    aChoice("Log each invoice export?", ["Log it", "Don't log it"], 0, "Audits ask."),
  ];
  const seeded = await seedDecision(task, questions);
  const answers = await catchAnswers(page, seeded);
  const name = "Decision: Which invoices go in the export? (and 7 more questions)";

  // Compact: question 1, how many more, the progress line, and no Accept with open questions.
  await page.goto(`/tasks/${task.id}`);
  const card = page.getByRole("region", { name: "Needs you" }).getByRole("region", { name });
  await expect(card.getByRole("region", { name: "Question 1" })).toContainText("Question 1 of 8");
  await expect(card.locator(".decision-compact-more")).toHaveText(
    "7 more questions, 2 of them open questions",
  );
  await expect(card.locator(".decision-progress")).toContainText("6 of 8 answered");
  await expect(card.getByRole("button", { name: "Accept" })).toHaveCount(0);
  await expect(card.getByRole("radio")).toHaveCount(0);
  await screenshotScenario(page, "decision-form-compact-long");

  // The progress line opens the window at the question that needs an answer.
  await card.getByRole("button", { name: "Question 3 needs an answer" }).click();
  const window = page.getByRole("dialog", { name: /^Decision/ });
  const overline = window.locator(".decision-window-overline");
  const list = window.getByRole("navigation", { name: "Questions" });
  await expect(overline).toHaveText("Question 3 of 8");
  await expect(list.getByRole("button")).toHaveCount(8);
  await expect(list.getByRole("button").nth(2)).toHaveAttribute("aria-current", "true");
  await window.getByRole("textbox", { name: /^Your answer\W*$/ }).fill("invoices-<month>.csv");
  await expect(list.getByRole("button").nth(2)).toContainText("invoices-<month>.csv");

  // Every question is reached by Next, from the first to the last.
  await list.getByRole("button").first().click();
  for (const [index, { question }] of questions.entries()) {
    await expect(overline).toHaveText(`Question ${index + 1} of 8`);
    await expect(window.getByRole("group", { name: `Question ${index + 1}` })).toContainText(
      question,
    );
    if (index < questions.length - 1) await window.getByRole("button", { name: "Next" }).click();
  }
  await expect(window.getByRole("button", { name: "Next" })).toHaveCount(0);
  await expect(
    window.locator(".decision-window-nav").getByRole("button", { name: "Submit", exact: true }),
  ).toBeVisible();
  await screenshotScenario(page, "decision-form-window-last-question");
  await window.getByRole("button", { name: "Previous" }).click();
  await expect(overline).toHaveText("Question 7 of 8");
  await window
    .getByRole("textbox", { name: /^Your answer\W*$/ })
    .fill("The person who started it.");
  await list.getByRole("button").nth(5).click();
  await window
    .getByRole("radiogroup", { name: "Which dates are exported?" })
    .getByRole("radio", { name: "This month", exact: true })
    .check();
  const progress = window.locator(".decision-progress");
  await expect(progress).toContainText("8 of 8 answered");
  await expect(progress).toContainText("Ready to submit");

  // In a narrow window the questions are a row of numbers.
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(list).toBeHidden();
  await window
    .getByRole("group", { name: "Questions by number" })
    .getByRole("button", { name: "Question 5" })
    .click();
  await expect(overline).toHaveText("Question 5 of 8");
  await page.setViewportSize({ width: 1600, height: 900 });
  await screenshotScenario(page, "decision-form-window");

  // Closing keeps the draft, which the same card in the Needs you panel shows and sends.
  await window.getByRole("button", { name: "Close", exact: true }).click();
  await expect(window).toHaveCount(0);
  await expect(card.getByText("Draft kept · 3 changes")).toBeVisible();
  await expect(card.locator(".decision-progress")).toContainText("8 of 8 answered");
  await page
    .getByRole("status", { name: "Status strip" })
    .getByRole("button", { name: /needs? you/ })
    .click();
  const panel = page.getByRole("dialog").filter({ hasText: "oldest first" });
  const inPanel = panel.getByRole("region", { name });
  await expect(inPanel.getByText("Draft kept · 3 changes")).toBeVisible();
  await expect(inPanel.locator(".decision-progress")).toContainText("Ready to submit");
  await inPanel.getByRole("button", { name: "Open details" }).click();
  await list.getByRole("button").nth(2).click();
  await expect(window.getByRole("textbox", { name: /^Your answer\W*$/ })).toHaveValue(
    "invoices-<month>.csv",
  );
  await window.getByRole("button", { name: "Submit", exact: true }).click();
  await expect
    .poll(() => answers)
    .toEqual([
      {
        kind: "submitted",
        answers: [
          { kind: "option", option: 0 },
          { kind: "option", option: 1 },
          { kind: "words", text: "invoices-<month>.csv" },
          { kind: "option", option: 0 },
          { kind: "option", option: 0 },
          { kind: "option", option: 0 },
          { kind: "words", text: "The person who started it." },
          { kind: "option", option: 0 },
        ],
      },
    ]);
  await expect(window).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});

test("a Decision of two questions folds in Now, stays in place on its Task, and is dismissed with a comment", async ({
  page,
}) => {
  const project = await addedProject(page, "Folded Decision forms", "FD");
  const task = await createdTask(page, project, "Plan the refund export");
  const seeded = await seedDecision(task, [
    aChoice("Which refunds go in the export?", ["Paid ones", "Every one"], 0, "Books close."),
    aChoice("Zip large refund exports?", ["Zip them", "Leave them plain"], 0, "They are big."),
  ]);
  const answers = await catchAnswers(page, seeded);
  const name = "Decision: Which refunds go in the export? (and 1 more question)";

  // On the Task page, two questions are answered in place.
  await page.goto(`/tasks/${task.id}`);
  const onTask = page.getByRole("region", { name: "Needs you" }).getByRole("region", { name });
  await expect(onTask.getByRole("radiogroup")).toHaveCount(2);
  await expect(onTask.getByRole("button", { name: "Open details" })).toHaveCount(0);

  // In Now, the same form folds, its window behind Open details.
  await page.goto("/now");
  const card = page.getByRole("region", { name: "Needs you" }).getByRole("region", { name });
  await expect(card.getByRole("radio")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Open details" })).toBeVisible();
  await screenshotScenario(page, "decision-feed-compact", { inView: card });
  await card.getByRole("button", { name: "Open details" }).click();
  const window = page.getByRole("dialog", { name: /^Decision/ });
  await expect(window.getByRole("heading", { name: /^Decision/ })).toContainText(task.title);
  await expect(window.getByRole("navigation", { name: "Questions" })).toBeVisible();
  await screenshotScenario(page, "decision-window-task-title");
  await window.getByRole("button", { name: "Close", exact: true }).click();

  // Dismiss is a step with an optional comment, which Cancel leaves.
  await card.getByRole("button", { name: "Dismiss" }).click();
  const step = card.getByRole("region", { name: "Dismiss" });
  await expect(step).toContainText("Closes the Decision unanswered.");
  await screenshotScenario(page, "decision-dismiss-step", { inView: step });
  await step.getByRole("button", { name: "Cancel" }).click();
  await expect(step).toHaveCount(0);
  await card.getByRole("button", { name: "Dismiss" }).click();
  await step.getByRole("textbox").fill("We export by month now.");
  await step.getByRole("button", { name: "Dismiss" }).click();
  await expect
    .poll(() => answers)
    .toEqual([{ kind: "dismissed", generalComment: "We export by month now." }]);
});

test("the user edits a Task's title in place on its page, Esc cancelling", async ({ page }) => {
  const project = await addedProject(page, "Titles in place", "TP");
  const task = await createdTask(page, project, "Export the refunds");
  await page.goto(`/tasks/${task.id}`);
  const heading = page.getByRole("heading", { level: 2, name: "Export the refunds" });
  await expect(heading).toBeVisible();

  await page.getByRole("button", { name: "Edit the title" }).click();
  const field = page.getByRole("textbox", { name: "Task title" });
  await field.fill("Export the refunds by month");
  await screenshotScenario(page, "task-title-edit");
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(heading).toBeVisible();

  await page.getByRole("button", { name: "Edit the title" }).click();
  await field.fill("Export the refunds by month");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { level: 2, name: "Export the refunds by month" }),
  ).toBeVisible();
  await expect(field).toHaveCount(0);
});

// Reads a Thread, which shows once the Planner is hired: run alone, after people.e2e.ts's hiring.
test("a sent Decision form reads in its Thread: each answer with its comment, the general comment, and who answered", async ({
  page,
}) => {
  const project = await addedProject(page, "Sent Decision forms", "SD");
  const task = await createdTask(page, project, "Export the invoices once");
  await seedAnsweredDecision(
    page,
    task,
    [
      aChoice("Which format should the export use?", ["CSV", "JSON"], 0, "Accounting asked."),
      aChoice("Keep the old export beside it?", ["Keep it", "Remove it"], 1, "Nobody reads it."),
      { kind: "open", question: "What should the downloaded file be called?" },
      aChoice("Zip the large exports?", ["Zip them", "Leave them plain"], 0, "They are big."),
    ],
    {
      kind: "submitted",
      answers: [
        { kind: "option", option: 0 },
        { kind: "option", option: 0, comment: "Two reports still read it." },
        { kind: "words", text: "invoices-<month>.csv" },
        { kind: "words", text: "Only past 10 MB." },
      ],
      generalComment: "Ship it with the next release.",
    },
  );

  await page.goto(`/tasks/${task.id}`);
  const card = page.getByRole("complementary", { name: "Conversation" }).getByRole("region", {
    name: "Decision: Which format should the export use? (and 3 more questions)",
  });
  await expect(card).toHaveClass(/\bsettled\b/);
  const answerWords = card.locator(".decision-answer-words");
  await expect(answerWords).toHaveText(["CSV (recommended)", "Keep it", "invoices-<month>.csv"]);
  await expect(card.locator(".decision-answer").nth(1)).toContainText(
    "Comment: Two reports still read it.",
  );
  await card.getByRole("button", { name: "Show all 4" }).click();
  await expect(answerWords).toHaveText([
    "CSV (recommended)",
    "Keep it",
    "invoices-<month>.csv",
    "Only past 10 MB.",
  ]);
  await expect(card).toContainText("General comment: Ship it with the next release.");
  await expect(card.locator(".decision-answered")).toHaveText("Answered by you");
  await expect(card.getByRole("button", { name: "Submit" })).toHaveCount(0);
  await card.scrollIntoViewIfNeeded();
  await screenshotScenario(page, "decision-form-answered-in-thread");
});

/** A moment of the morning a test's fixed Stage runs happened in. */
function at(minute: number): string {
  return new Date(Date.UTC(2026, 10, 3, 9, minute)).toISOString();
}

/** A run of a Stage, as GET /tasks/:id/stages answers it. */
function aStageRun(
  number: number,
  startedAt: string,
  endedAt: string | null,
  gateAction: StageRun["gateAction"] = null,
): StageRun {
  return {
    id: crypto.randomUUID(),
    number,
    startedAt,
    endedAt,
    waitingSince: null,
    threadId: null,
    session: null,
    engine: null,
    engineSwitches: [],
    tokens: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
    context: null,
    carriedFailure: null,
    route: null,
    choice: null,
    sentBack: null,
    restart: null,
    restarted: null,
    startedOver: null,
    earlierStart: false,
    commandRuns: [],
    gateAction,
    outcome: null,
  };
}

function anAgentStage(key: string, name: string): Stage {
  return {
    kind: "agent",
    key,
    name,
    optional: false,
    role: "developer",
    brief: "Do it.",
    session: "fresh",
    budget: 100_000,
  };
}

function stageInSmall(history: Locator, name: string): Locator {
  return history.getByRole("list", { name: "Stages" }).getByRole("button", { name, exact: true });
}

function runOf(history: Locator, number: number): Locator {
  return history.getByRole("list", { name: "Runs" }).getByRole("button", {
    name: new RegExp(`^Run ${number} `),
  });
}

function detailsOf(history: Locator, number: number): Locator {
  return history.getByRole("region", { name: `Run ${number}`, exact: true });
}

test(
  "selecting a Stage opens its history window, to move between Stages and runs and read a command's output",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Stage history", "SH");
    const task = await createdTask(page, project, "A Task that looped");
    await choosePipeline(page, task);
    const threadId = crypto.randomUUID();
    const implement: Stage = {
      kind: "agent",
      key: "implement",
      name: "Implement",
      optional: false,
      role: "developer",
      brief: "Do it.",
      session: "fresh",
      budget: 100_000,
    };
    const tests: Stage = {
      kind: "script",
      key: "tests",
      name: "Tests",
      optional: false,
      command: "test",
      routes: [
        {
          to: "implement",
          condition: { combine: "all", tests: [{ kind: "stage", stage: null, is: "failed" }] },
          limit: 3,
        },
        { to: "look", condition: null, limit: null },
      ],
    };
    const look: Stage = { kind: "gate", key: "look", name: "UI acceptance", optional: false };
    const tokens = { input: 40_000, output: 2_000, cacheRead: 900_000, cacheCreation: 0 };
    const noTokens = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
    const done = {
      status: "done",
      skipped: false,
      definitionOfDoneMet: null,
      pullRequestUrl: null,
      publishResult: null,
      handoverNote: null,
    } as const;
    const briefedWithTheFailure: StageRun = {
      ...aStageRun(3, at(6), at(9)),
      threadId,
      session: "resume",
      carriedFailure: { stageKey: "tests", round: 1, rounds: 3 },
      outcome: {
        ...done,
        summary: "Fixed the test.",
        handoverNote: "The **redirect** moved.",
      },
    };
    const stages: TaskStages = {
      stages: [
        {
          stage: implement,
          state: "done",
          tokens,
          wentBack: null,
          runs: [
            {
              ...aStageRun(1, at(0), at(5)),
              threadId,
              session: "fresh",
              tokens,
              outcome: { ...done, summary: "Moved the redirect." },
            },
            briefedWithTheFailure,
            {
              ...aStageRun(6, at(14), at(15)),
              threadId,
              session: "resume",
              sentBack: { gateKey: "look", feedback: "Make the buttons bigger." },
              outcome: { ...done, summary: "Made them bigger." },
            },
          ],
        },
        {
          stage: tests,
          state: "done",
          tokens: noTokens,
          wentBack: null,
          runs: [
            {
              ...aStageRun(2, at(5), at(6)),
              route: { to: "implement", times: 1, limit: 3 },
              commandRuns: [
                {
                  purpose: "command",
                  commandLine: "npm test",
                  outcome: "failed",
                  durationMs: 60_000,
                },
              ],
              outcome: {
                status: "failed",
                error: "2 tests failed.",
                budgetReached: null,
                interrupted: null,
                refusedTurn: null,
                afterPublishingFailed: null,
                publishResult: null,
                handoverNote: null,
              },
            },
            { ...aStageRun(4, at(9), at(10)), outcome: { ...done, summary: "Tests passed." } },
            { ...aStageRun(7, at(15), at(16)), outcome: { ...done, summary: "Tests passed." } },
          ],
        },
        {
          stage: look,
          state: "waiting-on-you",
          tokens: noTokens,
          wentBack: null,
          runs: [
            aStageRun(5, at(10), at(14), {
              kind: "send-back",
              stageKey: "implement",
              feedback: "Make the buttons bigger.",
            }),
            aStageRun(8, at(16), null),
          ],
        },
      ],
      editedForTask: false,
      lockedStages: 3,
      testResults: [],
      definitionOfDoneMet: [],
      definitionOfDoneYours: [],
      definitionOfDoneOutOfReach: [],
      gatesCheckingDefinitionOfDone: [],
    };
    await page.route(`**/api/tasks/${task.id}/stages`, (route) => route.fulfill({ json: stages }));
    await page.route(`**/api/tasks/${task.id}/stage-runs/*/command-outputs`, (route) =>
      route.fulfill({
        json: { outputs: ["… 6 KB cut from the start\n ✗ sign-in.test.ts\n Tests  2 failed"] },
      }),
    );
    await page.goto(`/tasks/${task.id}`);

    const rail = page.getByRole("region", { name: /^Pipeline · / });
    const stageButton = (name: string): Locator => rail.getByRole("button", { name, exact: true });
    const historyOf = (name: string): Locator =>
      page.getByRole("dialog", { name: new RegExp(`^Stage history: ${name}`) });
    // The Stages stand in the order they ran, each once: the work came back to Implement and Tests,
    // so they carry their rounds instead of arcs, and the Gate's send-back draws nothing.
    await expect(rail.getByRole("list", { name: "Stages" }).getByRole("listitem")).toHaveCount(3);
    await expect(rail.locator(".pipeline-rail-round > span[aria-hidden]")).toHaveText([
      "Round 3 of ≤4",
      "Round 3 of ≤4",
      "Round 2",
    ]);
    await expect(rail.locator(".pipeline-rail-round").first()).toContainText(
      "Round 3 of at most 4",
    );
    await expect(rail.locator(".pipeline-rail-now")).toHaveCount(1);
    await expect(stageButton("UI acceptance")).toHaveAttribute("aria-current", "step");

    // The window opens on the newest run, the Stage shown marked in the Pipeline in small.
    await stageButton("Tests").click();
    const testsHistory = historyOf("Tests");
    await expect(stageInSmall(testsHistory, "Tests")).toHaveAttribute("aria-pressed", "true");
    await expect(stageInSmall(testsHistory, "Tests")).toBeFocused();
    await expect(
      testsHistory.getByRole("list", { name: "Runs" }).getByRole("listitem"),
    ).toHaveCount(3);
    await expect(runOf(testsHistory, 7)).toHaveAttribute("aria-pressed", "true");
    await expect(detailsOf(testsHistory, 7)).toContainText("No commands ran.");

    // A Project command's run: its outcome, then each command with its whole output.
    await expect(runOf(testsHistory, 2)).toContainText("2 tests failed.");
    await runOf(testsHistory, 2).click();
    const failedRun = detailsOf(testsHistory, 2);
    await expect(failedRun).toContainText("2 tests failed.");
    // It names the route the walk left it by, with its count.
    await expect(failedRun).toContainText("Went back to Implement (1 of at most 3)");
    const npmTest = failedRun.getByRole("region", { name: "npm test" });
    await expect(npmTest).toContainText("failed");
    await expect(npmTest).toContainText("1m");
    await expect(npmTest.locator("pre")).toContainText("… 6 KB cut from the start");
    await expect(npmTest.locator("pre")).toContainText("Tests  2 failed");
    await expect(testsHistory.getByRole("tab")).toHaveCount(0);
    const windowHeight = (await testsHistory.boundingBox())?.height;
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-stage-history.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
    await animationsSettled(page);
    await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-stage-history.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // ← moves to the Stage before; the window keeps its height, and opens on Summary for an ended run.
    await page.keyboard.press("ArrowLeft");
    const implementHistory = historyOf("Implement");
    await expect(testsHistory).toHaveCount(0);
    await expect(stageInSmall(implementHistory, "Implement")).toBeFocused();
    await expect(implementHistory).toContainText("Agent Stage");
    expect((await implementHistory.boundingBox())?.height).toBe(windowHeight);
    await expect(implementHistory.getByRole("tab", { name: "Summary" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Newest first: each run's list item is a line or two, and the rest shows once it is picked.
    const newest = detailsOf(implementHistory, 6);
    await expect(newest).toContainText("Sent back from UI acceptance");
    await expect(newest).toContainText("Make the buttons bigger.");
    await expect(newest).toContainText("No Handover note.");
    await expect(runOf(implementHistory, 6)).toContainText("Made them bigger.");
    await expect(runOf(implementHistory, 6)).not.toContainText("Make the buttons bigger.");
    await expect(runOf(implementHistory, 3)).toContainText("Briefed with what failed");
    await runOf(implementHistory, 3).click();
    const carried = detailsOf(implementHistory, 3);
    await expect(carried).toContainText("Briefed with what failed in Tests, round 1 of 3");
    await expect(carried).toContainText("Fixed the test.");
    await expect(carried).toContainText("continued session");
    await expect(
      carried.getByRole("region", { name: "Handover note" }).locator("strong"),
    ).toHaveText("redirect");
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-stage-history-summary.png") });
    await expect(runOf(implementHistory, 1)).toContainText("42k tokens");
    await runOf(implementHistory, 1).click();
    await expect(detailsOf(implementHistory, 1)).toContainText("fresh session");

    // A run's tab is kept while the window is open.
    await runOf(implementHistory, 3).click();
    await implementHistory.getByRole("tab", { name: "Thread" }).click();
    await runOf(implementHistory, 1).click();
    await expect(implementHistory.getByRole("tab", { name: "Summary" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await runOf(implementHistory, 3).click();
    await expect(implementHistory.getByRole("tab", { name: "Thread" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // The keys stop at the ends and work after a press on the window's text; a Stage in small moves
    // too, and each Stage keeps the run picked.
    await page.keyboard.press("ArrowLeft");
    await expect(implementHistory).toBeVisible();
    await stageInSmall(implementHistory, "Tests").click();
    await expect(runOf(testsHistory, 2)).toHaveAttribute("aria-pressed", "true");
    await failedRun.getByText("2 tests failed.").click();
    await page.keyboard.press("ArrowRight");

    // A Gate's run: what it waits for and the way to Needs you, or what the user did.
    const gateHistory = historyOf("UI acceptance");
    const waiting = detailsOf(gateHistory, 8);
    await expect(waiting).toContainText("Waits for you to look at the changes");
    await runOf(gateHistory, 5).click();
    await expect(detailsOf(gateHistory, 5)).toContainText("You sent back to Implement");
    await runOf(gateHistory, 8).click();

    // Esc gives focus back to the Stage on the rail; so does the way to Needs you, and the window
    // doesn't stay over it.
    await page.keyboard.press("Escape");
    await expect(gateHistory).toHaveCount(0);
    await expect(stageButton("UI acceptance")).toBeFocused();

    // A press on a Stage's mark opens it too, as the mark is no control of its own.
    const implementMark = rail
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: "Implement", exact: true }) })
      .locator(".stage-mark");
    const markBox = await implementMark.boundingBox();
    if (!markBox) throw new Error("Implement's mark is not on the page");
    const markCentre = { x: markBox.x + markBox.width / 2, y: markBox.y + markBox.height / 2 };
    expect(
      await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.textContent ?? null,
        markCentre,
      ),
    ).toBe("Implement");
    await page.mouse.click(markCentre.x, markCentre.y);
    await expect(implementHistory).toBeVisible();

    // The Stages in small leave room above each mark for the running ring at its largest: 3px out
    // from the mark, scaled 1.9 times.
    const stagesInSmall = implementHistory.getByRole("list", { name: "Stages" });
    const stripTop = (await stagesInSmall.boundingBox())?.y ?? Number.NaN;
    const markInSmall = (await stagesInSmall.locator(".stage-mark").first().boundingBox()) ?? {
      y: Number.NaN,
      width: Number.NaN,
    };
    const ringReach = ((markInSmall.width + 6) * 1.9 - markInSmall.width) / 2;
    expect(markInSmall.y - stripTop).toBeGreaterThanOrEqual(ringReach);
    await page.keyboard.press("Escape");
    await expect(implementHistory).toHaveCount(0);
    await stageButton("UI acceptance").click();
    await waiting.getByRole("button", { name: "Answer it in Needs you" }).click();
    await expect(gateHistory).toHaveCount(0);

    // An address naming a run opens the window there; closing takes it off the address.
    await page.goto(`/tasks/${task.id}?taskThread=${briefedWithTheFailure.id}`);
    await expect(runOf(implementHistory, 3)).toHaveAttribute("aria-pressed", "true");
    await implementHistory.getByRole("button", { name: "Close", exact: true }).click();
    await expect(implementHistory).toHaveCount(0);
    await expect(page).not.toHaveURL(/taskThread/);

    // Open diagram shows the whole Pipeline read only, each Stage's state and the route taken back.
    const openDiagram = rail.getByRole("button", { name: "Open diagram" });
    await openDiagram.click();
    const diagram = page.getByRole("dialog", { name: "Pipeline diagram" });
    await expect(diagram.getByRole("list", { name: "Legend" })).toContainText("Waiting on you");
    await expect(diagram.getByRole("list", { name: "The walk" }).getByRole("listitem")).toHaveCount(
      8,
    );
    await expect(diagram.locator(".flow-canvas-route-line--taken")).not.toHaveCount(0);
    // A step of the walk picks its Stage in the side panel.
    await diagram.getByRole("list", { name: "The walk" }).getByRole("button").nth(1).click();
    await expect(diagram.getByRole("heading", { name: "Tests", exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-pipeline-diagram.png") });
    await expect(diagram).toContainText("1 of ≤3");
    await expect(diagram.locator(".flow-canvas-stage-pick")).toHaveCount(3);
    await diagram.getByRole("button", { name: "Close", exact: true }).click();
    await expect(diagram).toHaveCount(0);
    await expect(openDiagram).toBeFocused();

    // In a phone's width the panes stack, and nothing but the rows made to scrolls sideways.
    await page.setViewportSize({ width: 420, height: 800 });
    await stageButton("Tests").evaluate((button: HTMLElement) => button.click());
    await expect(testsHistory).toBeVisible();
    await expect
      .poll(() =>
        testsHistory
          .locator(".dialog-body")
          .evaluate((body) => body.scrollWidth - body.clientWidth),
      )
      .toBe(0);
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-420-stage-history.png") });
    await page.keyboard.press("Escape");
    await expect(testsHistory).toHaveCount(0);

    // In a window too narrow for the Stages the rail scrolls sideways.
    const stagesScroller = rail.locator(".pipeline-rail-scroll");
    await expect
      .poll(() => stagesScroller.evaluate((view) => view.scrollWidth - view.clientWidth))
      .toBeGreaterThan(0);
    await stagesScroller.evaluate((view) => {
      view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2;
    });
    await rail.screenshot({ path: path.join(SCREENSHOTS, "light-420-rail-scrolled.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
    await animationsSettled(page);
    await rail.screenshot({ path: path.join(SCREENSHOTS, "dark-420-rail-scrolled.png") });
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1600, height: 900 });
  },
);

function timelineTime(clock: string): string {
  return new Date(`2026-12-22T${clock}:00`).toISOString();
}

/** A Task that took 6 h 12 min on Tue 22 Dec 2026, planned before it, and mostly waited on the user. */
function aTimeline(): TaskTimeline {
  const stretch = (
    kind: TimelineStretch["kind"],
    from: string,
    to: string,
    stageKey: string | null,
    round: number | null,
    what: string,
  ): TimelineStretch => ({
    kind,
    from: timelineTime(from),
    to: timelineTime(to),
    stageKey,
    round,
    what,
    also: [],
    opens: null,
  });
  return {
    stages: [
      { key: "implement", name: "Implement", kind: "agent" },
      { key: "tests", name: "Tests", kind: "script" },
      { key: "look", name: "Your review", kind: "gate" },
      { key: "publish", name: "Publish", kind: "publish" },
    ],
    starts: [
      {
        number: 1,
        from: timelineTime("09:12"),
        to: timelineTime("15:24"),
        running: false,
        startedOver: null,
        planning: [{ from: timelineTime("08:00"), to: timelineTime("08:48") }],
        stretches: [
          stretch("queued", "09:12", "09:30", null, null, "The Project ran its limit of Tasks."),
          stretch("working", "09:30", "09:44", "implement", 1, "Jim wrote the change."),
          stretch("working", "09:44", "09:47", "tests", 1, "2 tests failed."),
          stretch("retrying", "09:47", "10:39", "implement", 2, "Jim fixed the tests."),
          stretch("working", "10:39", "10:52", "tests", 1, "All tests passed."),
          stretch("waiting-on-you", "10:52", "14:11", "look", 1, "You sent it back to Implement."),
          stretch("retrying", "14:11", "14:15", "implement", 3, "Jim started on your notes."),
          {
            ...stretch("paused", "14:15", "14:45", "implement", 3, "You paused it."),
            also: [
              {
                kind: "waiting-on-you",
                from: timelineTime("14:20"),
                to: timelineTime("14:40"),
                what: "Jim asked you something.",
              },
            ],
          },
          stretch("retrying", "14:45", "14:55", "implement", 3, "Jim made the changes."),
          stretch("waiting-on-you", "14:55", "15:21", "look", 2, "You approved it."),
          stretch("working", "15:21", "15:24", "publish", 1, "It landed on main."),
        ],
        partlyKept: false,
      },
    ],
  };
}

test(
  "the Timeline shows where a Task's hours went, short under the rail and whole in its window",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Timeline", "TL");
    const task = await createdTask(page, project, "Sort the Archived table by when it ended");
    await choosePipeline(page, task);
    await page.route(`**/api/tasks/${task.id}/timeline`, (route) =>
      route.fulfill({ json: aTimeline() }),
    );
    await page.goto(`/tasks/${task.id}`);
    const shot = (name: string): Promise<Buffer> =>
      page.screenshot({ path: path.join(SCREENSHOTS, `${name}.png`) });

    const strip = page.getByRole("group", { name: "Timeline", exact: true });
    await expect(strip).toContainText("6 h 12 min");
    await expect(strip).toContainText("Waiting on you 3 h 45 min");
    await shot("light-1600-timeline-strip");
    const openTimeline = strip.getByRole("button", { name: "Open Timeline" });
    await openTimeline.click();

    // The longest stretch is picked at first, and the arrow keys go to the next.
    const timeline = page.getByRole("dialog", { name: `Timeline: ${task.title}` });
    await expect(timeline).toContainText("Mostly waiting on you: 3 h 45 min of 6 h 12 min.");
    const details = timeline.getByRole("complementary", { name: "The stretch picked" });
    await expect(details).toContainText("6 of 11");
    await animationsSettled(page);
    await shot("light-1600-timeline-window");
    await timeline.getByRole("group", { name: /^Timeline\. Left and Right/ }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(details).toContainText("Also waiting on you");
    await timeline.getByRole("switch").first().click();
    await timeline.getByRole("switch").nth(1).click();
    await expect(timeline.getByRole("group", { name: "Planning", exact: true })).toBeVisible();
    await expect(timeline).toContainText("Waits over an hour are folded");
    await animationsSettled(page);
    await shot("light-1600-timeline-folded-with-planning");
    await timeline.getByRole("button", { name: "Show as a table" }).click();
    await expect(timeline.getByRole("table").getByRole("row")).toHaveCount(13);
    await shot("light-1600-timeline-table");
    await timeline.getByRole("button", { name: "Close", exact: true }).first().click();
    await expect(timeline).toHaveCount(0);
    await expect(openTimeline).toBeFocused();

    // On a phone a list of the stretches stands in the lanes' place, and nothing scrolls sideways.
    await page.setViewportSize({ width: 420, height: 800 });
    await strip.scrollIntoViewIfNeeded();
    await shot("light-420-timeline-strip");
    await openTimeline.click();
    await expect(timeline.getByRole("list", { name: "Stretches" })).toBeVisible();
    await expect
      .poll(() =>
        timeline.locator(".dialog-body").evaluate((body) => body.scrollWidth - body.clientWidth),
      )
      .toBe(0);
    await animationsSettled(page);
    await shot("light-420-timeline-window");
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.emulateMedia({ colorScheme: "dark" });
    await animationsSettled(page);
    await shot("dark-1600-timeline-window");
    await page.emulateMedia({ colorScheme: "light" });
  },
);

test(
  "Continue with notes at a Gate sends them on, and the Gate's run shows them in its Stage history",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Gate notes", "GN");
    const task = await createdTask(page, project, "A design to pick from");
    await choosePipeline(page, task);
    const design = anAgentStage("design", "Design");
    const look: Stage = { kind: "gate", key: "look", name: "Design review", optional: false };
    const implement = anAgentStage("implement", "Implement");
    const noTokens = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
    const gateReached: StageRun["outcome"] = {
      status: "done",
      summary: "The Task reached the Gate and waited for the user.",
      skipped: false,
      definitionOfDoneMet: null,
      pullRequestUrl: null,
      publishResult: null,
      handoverNote: null,
    };
    const designed: TaskStage = {
      stage: design,
      state: "done",
      tokens: noTokens,
      wentBack: null,
      runs: [
        { ...aStageRun(1, at(0), at(5)), outcome: { ...gateReached, summary: "Two versions." } },
      ],
    };
    const gateRun = { ...aStageRun(2, at(5), at(5)), outcome: gateReached };
    const notes = "The design is accepted: implement version B.";
    const stagesWith = (
      gateAction: StageRun["gateAction"],
      implementState: TaskStage["state"],
    ): TaskStages => ({
      stages: [
        designed,
        {
          stage: look,
          state: gateAction ? "done" : "waiting-on-you",
          tokens: noTokens,
          wentBack: null,
          runs: [{ ...gateRun, gateAction }],
        },
        { stage: implement, state: implementState, tokens: noTokens, wentBack: null, runs: [] },
      ],
      editedForTask: false,
      lockedStages: 2,
      testResults: [],
      definitionOfDoneMet: [],
      definitionOfDoneYours: [],
      definitionOfDoneOutOfReach: [],
      gatesCheckingDefinitionOfDone: [],
    });
    let stages = stagesWith(null, "pending");
    await page.route(`**/api/tasks/${task.id}/stages`, (route) => route.fulfill({ json: stages }));
    const continued: unknown[] = [];
    await page.route(`**/api/tasks/${task.id}/gate/continue`, (route) => {
      continued.push(route.request().postDataJSON());
      stages = stagesWith({ kind: "continue", feedback: notes }, "running");
      return route.fulfill({ json: stages });
    });
    await page.goto(`/tasks/${task.id}`);

    // The card's Continue stays one click; the window offers notes, as an Agent Stage comes next.
    const gate = page.getByRole("region", { name: "Gate · Design review" });
    await expect(gate.getByRole("button", { name: "Continue to Implement" })).toBeVisible();
    await expect(gate.getByRole("button", { name: "Continue with notes…" })).toHaveCount(0);
    await gate.getByRole("button", { name: "Show details" }).click();
    const details = page.getByRole("dialog", { name: /Before Implement/ });
    await details.getByRole("button", { name: "Continue with notes…" }).click();
    const notesField = details.getByLabel("Your notes");
    await expect(notesField).toBeFocused();
    const continueWithNotes = details.getByRole("button", { name: "Continue to Implement" });
    await expect(continueWithNotes).toBeDisabled();
    await notesField.fill(notes);
    await expect(continueWithNotes).toBeEnabled();
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-gate-continue-notes.png") });
    await continueWithNotes.click();
    await expect(page.getByText("Continuing to Implement.")).toBeVisible();
    await expect(details).toHaveCount(0);
    expect(continued).toEqual([{ feedback: notes }]);

    // The Gate's run shows what the user did, with the notes, as Send back's shows its feedback.
    await page
      .getByRole("region", { name: /^Pipeline · / })
      .getByRole("button", { name: "Design review", exact: true })
      .click();
    const gateHistory = page.getByRole("dialog", { name: /^Stage history: Design review/ });
    await expect(detailsOf(gateHistory, 2)).toContainText("You continued, with notes");
    await expect(detailsOf(gateHistory, 2)).toContainText(notes);
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-gate-notes-history.png") });
  },
);

test(
  "a Gate just before Publish is the Definition of Done check: it lists what isn't reported met, and Continue publishes anyway",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Gate check", "GC");
    const task = await createdTask(page, project, "Export the usage");
    await choosePipeline(page, task);
    const definitionOfDoneSaved = await page.request.put(
      `/api/tasks/${task.id}/definition-of-done`,
      {
        data: {
          definitionOfDone: [
            "The usage exports as a file.",
            "The file keeps the dates.",
            "The export runs on Windows.",
            "You check: the file opens in a spreadsheet.",
          ],
        },
      },
    );
    expect(definitionOfDoneSaved.status()).toBe(200);
    const implement = anAgentStage("implement", "Implement");
    const look: Stage = { kind: "gate", key: "look", name: "Review", optional: false };
    const publish: Stage = {
      kind: "publish",
      key: "publish",
      name: "Publish",
      optional: false,
    };
    const noTokens = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
    const gateReached: StageRun["outcome"] = {
      status: "done",
      summary: "The Task reached the Gate and waited for the user.",
      skipped: false,
      definitionOfDoneMet: null,
      pullRequestUrl: null,
      publishResult: null,
      handoverNote: null,
    };
    const stages: TaskStages = {
      stages: [
        {
          stage: implement,
          state: "done",
          tokens: noTokens,
          wentBack: null,
          runs: [
            {
              ...aStageRun(1, at(0), at(5)),
              outcome: { ...gateReached, summary: "Exported.", definitionOfDoneMet: [1] },
            },
          ],
        },
        {
          stage: look,
          state: "waiting-on-you",
          tokens: noTokens,
          wentBack: null,
          runs: [{ ...aStageRun(2, at(5), at(5)), outcome: gateReached }],
        },
        { stage: publish, state: "pending", tokens: noTokens, wentBack: null, runs: [] },
      ],
      editedForTask: false,
      lockedStages: 2,
      testResults: [],
      definitionOfDoneMet: [1],
      definitionOfDoneYours: [3, 4],
      definitionOfDoneOutOfReach: [{ statement: 3, why: "It needs a Windows machine." }],
      gatesCheckingDefinitionOfDone: ["look"],
    };
    await page.route(`**/api/tasks/${task.id}/stages`, (route) => route.fulfill({ json: stages }));
    await page.goto(`/tasks/${task.id}`);

    const gate = page.getByRole("region", { name: "Gate · Review" });
    const unmet = gate.getByRole("region", { name: "Definition of Done not reported met" });
    await expect(unmet.getByRole("listitem")).toHaveText(["The file keeps the dates."]);
    const yours = gate.getByRole("region", { name: "Definition of Done yours to check" });
    await expect(yours.getByRole("listitem")).toHaveText([
      "The export runs on Windows.Out of reach: It needs a Windows machine.",
      "You check: the file opens in a spreadsheet.",
    ]);
    await expect(gate.getByRole("button", { name: "Continue and publish anyway" })).toBeVisible();
    await gate.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-gate-checks-definition-of-done.png"),
    });

    await gate.getByRole("button", { name: "Show details" }).click();
    const details = page.getByRole("dialog", { name: /Before Publish/ });
    await expect(
      details
        .getByRole("region", { name: "Definition of Done not reported met" })
        .getByRole("listitem"),
    ).toHaveCount(1);
    await expect(
      details
        .getByRole("region", { name: "Definition of Done yours to check" })
        .getByRole("listitem"),
    ).toHaveCount(2);
    await expect(
      details.getByRole("button", { name: "Continue and publish anyway" }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-gate-window-checks-definition-of-done.png"),
    });
  },
);

test("a Task's images show by round, the Gate shows the current one, and the viewer steps through them", async ({
  page,
}) => {
  const project = await addedProject(page, "Gallery rounds", "GR");
  const task = await createdTask(page, project, "Gallery of two rounds");
  await choosePipeline(page, task);
  const workStarted = new Date(Date.now() - 60_000).toISOString();
  const firstLook = await attachedImage(page, task, "first-look.png", aPng([230, 120, 60]));
  const firstDetail = await attachedImage(page, task, "first-detail.png", aPng([60, 140, 200]));
  const sentBackAt = new Date(Date.parse(firstDetail.addedAt) + 1).toISOString();
  const secondLook = await attachedImage(page, task, "second-look.png", aPng([80, 170, 90]));
  expect(Date.parse(secondLook.addedAt)).toBeGreaterThan(Date.parse(sentBackAt));
  expect(Date.parse(firstLook.addedAt)).toBeGreaterThan(Date.parse(workStarted));
  // A send-back is a Gate run's, which only a walk of Agent sessions makes: the Stages are answered
  // as a walk would leave them, waiting at the Gate again after one send-back.
  const implement: Stage = {
    kind: "agent",
    key: "implement",
    name: "Implement",
    optional: false,
    role: "developer",
    brief: "Do it.",
    session: "fresh",
    budget: 100_000,
  };
  const look: Stage = { kind: "gate", key: "look", name: "UI acceptance", optional: false };
  const noTokens = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
  const gateReached: StageRun["outcome"] = {
    status: "done",
    summary: "The Task reached the Gate and waited for the user.",
    skipped: false,
    definitionOfDoneMet: null,
    pullRequestUrl: null,
    publishResult: null,
    handoverNote: null,
  };
  const stages: TaskStages = {
    stages: [
      {
        stage: implement,
        state: "done",
        tokens: noTokens,
        wentBack: null,
        runs: [aStageRun(1, workStarted, sentBackAt), aStageRun(3, sentBackAt, sentBackAt)],
      },
      {
        stage: look,
        state: "waiting-on-you",
        tokens: noTokens,
        wentBack: null,
        runs: [
          {
            ...aStageRun(2, sentBackAt, sentBackAt, {
              kind: "send-back",
              stageKey: "implement",
              feedback: "Make the buttons bigger.",
            }),
            outcome: gateReached,
          },
          { ...aStageRun(4, secondLook.addedAt, null), outcome: gateReached },
        ],
      },
    ],
    editedForTask: false,
    lockedStages: 2,
    testResults: [],
    definitionOfDoneMet: [],
    definitionOfDoneYours: [],
    definitionOfDoneOutOfReach: [],
    gatesCheckingDefinitionOfDone: [],
  };
  await page.route(`**/api/tasks/${task.id}/stages`, (route) => route.fulfill({ json: stages }));
  await page.goto(`/tasks/${task.id}`);

  await page
    .getByRole("region", { name: "Gate · UI acceptance" })
    .getByRole("button", { name: "Show details" })
    .click();
  const gateWindow = page.getByRole("dialog", { name: /UI acceptance/ });
  const gate = gateWindow.getByRole("region", { name: "Attachments" });
  await expect(gate.getByRole("button", { name: /^View / })).toHaveCount(1);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-gate-attachments.png") });
  // The Attachment viewer is the one window that opens on another, and Esc closes it first.
  await gate.getByRole("button", { name: "View second-look.png" }).click();
  await expect(page.getByRole("heading", { name: "second-look.png" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "second-look.png" })).toHaveCount(0);
  await gateWindow.getByRole("button", { name: "Close", exact: true }).click();
  await expect(gateWindow).toHaveCount(0);

  await page.getByRole("tab", { name: "Attachments" }).click();
  const attachments = page.getByRole("region", { name: "Attachments", exact: true });
  const roundTwo = attachments.getByRole("group", { name: "Round 2" });
  const roundOne = attachments.getByRole("group", { name: "Round 1" });
  await expect(roundTwo).toContainText("Sent back: Make the buttons bigger.");
  await expect(roundTwo.getByRole("button", { name: "View second-look.png" })).toBeVisible();
  await expect(roundOne.getByRole("button", { name: "View first-look.png" })).toBeHidden();
  await roundOne.getByText("Round 1").click();
  await expect(roundOne.getByRole("button", { name: "View first-look.png" })).toBeVisible();
  await expect(roundOne.getByRole("button", { name: "View first-detail.png" })).toBeVisible();
  await attachments.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(SCREENSHOTS, "light-1600-task-attachment-rounds.png"),
  });

  await roundOne.getByRole("button", { name: "View first-look.png" }).click();
  const viewer = page.getByRole("dialog");
  await expect(viewer.getByRole("heading", { name: "first-look.png" })).toBeVisible();
  await expect(viewer).toContainText("1 of 3 · Round 1 · Added by You");
  await expect(viewer.getByRole("link", { name: "Open the original" })).toHaveAttribute(
    "href",
    `/api/attachments/${firstLook.id}/content`,
  );
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-attachment-viewer.png") });
  await viewer.getByRole("button", { name: "Next" }).click();
  await expect(viewer.getByRole("heading", { name: "first-detail.png" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByRole("heading", { name: "second-look.png" })).toBeVisible();
  await expect(viewer).toContainText("3 of 3 · Round 2");
  await expect(viewer.getByRole("button", { name: "Next" })).toBeDisabled();
  await page.keyboard.press("ArrowLeft");
  await expect(viewer.getByRole("heading", { name: "first-detail.png" })).toBeVisible();
  await viewer.getByRole("button", { name: "Previous" }).click();
  await expect(viewer.getByRole("heading", { name: "first-look.png" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
});

test("a Task's Changes tab lists the files its branch changed with their lines and the diff, and opens them in the editor while the Task has its worktree", async ({
  page,
}) => {
  const project = await addedProject(page, "Changes", "CH");
  const task = await createdTask(page, project, "Back off on reconnect");
  await commitOnTaskBranch(
    repository,
    task.id,
    "backoff.ts",
    "export const BACKOFF_MS = 30_000;\nexport const RETRIES = 5;\n",
  );
  await page.goto(`/tasks/${task.id}`);

  await page.getByRole("tab", { name: /Changes/ }).click();

  await expect(page).toHaveURL(/recordTab=changes/);
  const changes = page.getByRole("region", { name: "Changes" });
  await expect(changes.getByText("Files changed · 1")).toBeVisible();
  await expect(changes.getByRole("listitem")).toContainText(["backoff.ts+2−0"]);
  // Each file starts folded to its header; a click unfolds it, and "Fold all" folds it again.
  const diff = changes.getByLabel("Diff of backoff.ts against the base branch");
  await expect(diff).toHaveCount(0);
  await changes.getByRole("button", { name: /backoff\.ts/ }).click();
  await expect(diff).toContainText("+export const BACKOFF_MS = 30_000;");
  await changes.getByRole("button", { name: "Fold all", exact: true }).click();
  await expect(diff).toHaveCount(0);
  await changes.getByRole("button", { name: "Unfold all" }).click();
  await expect(diff).toBeVisible();
  await expect(changes.getByText("Tests:")).toBeVisible();
  await expect(changes.getByText("not run yet")).toBeVisible();
  // The branch has no worktree yet, so there is nothing to open.
  await expect(changes.getByRole("link", { name: "Open in editor" })).toHaveCount(0);
  await expect(changes.getByRole("link", { name: "Open backoff.ts in the editor" })).toHaveCount(0);

  addTaskWorktree(repository, task.id, taskWorktreePath(project.id, task.id));
  await page.reload();

  const worktreeUrl = `^vscode://file/[^\\\\]+/worktrees/${project.id}/${task.id}`;
  await expect(changes.getByRole("link", { name: "Open in editor" })).toHaveAttribute(
    "href",
    new RegExp(`${worktreeUrl}$`),
  );
  await expect(
    changes.getByRole("link", { name: "Open backoff.ts in the editor" }),
  ).toHaveAttribute("href", new RegExp(`${worktreeUrl}/backoff\\.ts$`));
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-task-changes.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-palette", "dark");
  await page.screenshot({ path: path.join(SCREENSHOTS, "dark-1600-task-changes.png") });
  await page.emulateMedia({ colorScheme: "light" });

  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.getByRole("region", { name: "Record" })).toBeVisible();
});

test("the user stops a started Task, then restarts it from a later Stage: its half-done edits go, and it goes on from that Stage", async ({
  page,
}) => {
  const project = await addedProject(page, "Restart from", "RF");
  const task = await createdTask(page, project, "Rerun the invoice export");
  await choosePipeline(page, task);
  // Started without a walk: an Implement run that ended, then a Review Gate, so going on from the
  // Gate opens no session. The Caretaker works Implement, as the one person sure to be hired here.
  const implement: Stage = {
    kind: "agent",
    key: "implement",
    name: "Implement",
    optional: false,
    role: "caretaker",
    brief: "Do it.",
    session: "fresh",
    budget: 100_000,
  };
  const review: Stage = { kind: "gate", key: "review", name: "Review", optional: false };
  await queryOfficeDatabase(
    `insert into task_stages (task_id, pipeline_id, stages, made_at)
       select id, pipeline_id, $2, now() from tasks where id = $1`,
    [task.id, JSON.stringify([implement, review])],
  );
  await queryOfficeDatabase(
    `insert into stage_runs (id, task_id, stage_key, number, role_key, session, outcome, started_at, ended_at)
       values ($1, $2, 'implement', 1, 'caretaker', 'fresh', $3, now() - interval '1 minute', now())`,
    [crypto.randomUUID(), task.id, { status: "done", summary: "Exported the usage." }],
  );
  await commitOnTaskBranch(repository, task.id, "export.ts", "export const EXPORT = true;\n");
  const worktree = taskWorktreePath(project.id, task.id);
  addTaskWorktree(repository, task.id, worktree);
  const halfDone = path.join(worktree, "half-done.ts");
  writeFileSync(halfDone, "export const HALF = 1;\n");
  await queryOfficeDatabase(`update tasks set state = 'in-progress' where id = $1`, [task.id]);
  const stateOf = async (): Promise<string> =>
    taskSchema.parse(await (await page.request.get(`/api/tasks/${task.id}`)).json()).state;

  try {
    await page.goto(`/tasks/${task.id}`);
    const head = page.getByRole("region", { name: "Controls" });
    await head.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(
      page.getByText("Stopped: the Stage's uncommitted edits are discarded."),
    ).toBeVisible();
    await expect.poll(stateOf).toBe("paused");

    // Held by the user's own Stop: Restart from… and Start over are in Resume's menu.
    await expect(head.getByRole("button", { name: /^Resume/ })).toBeVisible();
    await head.getByRole("button", { name: "More ways to resume" }).click();
    await expect(page.getByRole("menu").getByRole("button", { name: "Start over" })).toBeVisible();
    await page.getByRole("menu").getByRole("button", { name: "Restart from…" }).click();
    const dialog = page.getByRole("dialog", { name: `Restart ${task.title} from…` });
    const from = dialog.getByLabel("Restart from");
    await expect(from).toBeEnabled();
    await expect(from.locator("option")).toHaveText(["Implement", "Review"]);
    await from.selectOption({ label: "Review" });
    await dialog.getByLabel("Feedback").fill("The export is done: look at it again.");
    await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-restart-from.png") });
    const restarted = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/tasks/${task.id}/restart`) &&
        response.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: "Restart", exact: true }).click();

    expect((await restarted).status()).toBe(200);
    await expect(page.getByText("Restarted from Review.")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    // The edits Stop's held run left are discarded, and the walk goes on from Review, its Gate.
    expect(existsSync(halfDone)).toBe(false);
    await expect.poll(stateOf).toBe("waiting-on-you");
    await expect(page.getByRole("region", { name: "Gate · Review" })).toBeVisible();

    // The held run keeps the Restart from…, in the Stage history.
    await page
      .getByRole("region", { name: /^Pipeline · / })
      .getByRole("button", { name: "Implement", exact: true })
      .click();
    const history = page.getByRole("dialog", { name: /^Stage history: Implement/ });
    await expect(detailsOf(history, 1)).toContainText(`Restarted from Review by ${E2E_USER.name}`);
  } finally {
    await page.request.post(`/api/tasks/${task.id}/drop`);
  }
});

test("the user reopens a Dropped Task to Backlog from its page", async ({ page }) => {
  const project = await addedProject(page, "Reopen", "RO");
  const task = await createdTask(page, project, "Reopen the dropped import");
  expect((await page.request.post(`/api/tasks/${task.id}/drop`)).status()).toBe(200);

  await page.goto(`/tasks/${task.id}`);
  const bar = page.getByRole("region", { name: "Controls" });
  await expect(bar.getByRole("button", { name: "Reopen…", exact: true })).toBeVisible();
  await bar.getByRole("button", { name: "Reopen…", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: `Reopen ${task.title}?` });
  const to = dialog.getByRole("radiogroup", { name: "Reopen to" });
  await expect(to.getByRole("radio", { name: "To Backlog" })).toBeChecked();
  // No Plan, Definition of Done or Pipeline confirmed: To Ready says why it can't be picked.
  await expect(to.getByRole("radio", { name: "To Ready" })).toBeDisabled();
  await expect(dialog).toContainText("To Ready:");
  // It never started, so there is no branch to reset.
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await page.screenshot({ path: path.join(SCREENSHOTS, "light-1600-reopen-task.png") });
  await dialog.getByRole("button", { name: "Reopen the Task" }).click();

  await expect(page.getByText("Reopened to Backlog.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.locator(".task-head-title").getByText("Backlog", { exact: true }),
  ).toBeVisible();
  expect(
    taskSchema.parse(await (await page.request.get(`/api/tasks/${task.id}`)).json()).state,
  ).toBe("backlog");
  await expect(bar.getByRole("button", { name: "Reopen…", exact: true })).toHaveCount(0);
});

/** What git prints, trimmed, run in the repository's remote. */
function gitOnRemote(
  repositoryWithRemote: TemporaryRepositoryWithRemote,
  ...gitArguments: string[]
): string {
  return execFileSync("git", gitArguments, {
    cwd: repositoryWithRemote.remote,
    encoding: "utf8",
  }).trim();
}

/** What `git rev-parse` names in the repository. */
function revisionIn(repositoryPath: string, revision: string): string {
  return execFileSync("git", ["rev-parse", revision], {
    cwd: repositoryPath,
    encoding: "utf8",
  }).trim();
}

test("a shaping Initiative's Pipelines block, edited as a whole, takes a branch, its name and a Pipeline, and Confirm makes the branch at the base", async ({
  page,
}) => {
  // A repository of its own, as the branch is made in it and Short names are Office-wide.
  const own = await createTemporaryRepository();
  try {
    const word = aWordOfItsOwn();
    const project = await addedProject(page, `Branched ${word}`, "BR", own.path);
    const initiativeId = await seedInitiative(page, `Branched release ${word}`, {
      state: "shaping",
      createdAt: new Date().toISOString(),
    });
    const title = `Branched step ${word}`;
    await seedTaskOf(page, project, title, initiativeId);
    await queryOfficeDatabase(`update tasks set state = 'shaping' where title = $1`, [title]);
    const base = revisionIn(own.path, "main");

    await page.goto(`/work/initiatives/${initiativeId}`);
    const block = page.getByRole("region", { name: "Pipelines", exact: true });
    // Edit opens the block as one form: the branch per Project, its name, then its Pipeline.
    await block.getByRole("button", { name: "Edit", exact: true }).click();
    await block
      .getByRole("list", { name: "Initiative's branch, per Project" })
      .getByRole("listitem")
      .filter({ hasText: project.name })
      .getByRole("switch")
      .click();
    const projectBlock = block.getByRole("listitem", { name: project.name, exact: true });
    const picker = `${project.name}'s Pipeline`;
    await pickPipeline(projectBlock, picker, "Full");
    await expect(projectBlock.getByRole("combobox", { name: picker, exact: true })).toHaveText(
      "Full",
    );
    const shortName = `branched-${word}`;
    await block.getByLabel("Short name").fill(shortName);
    await screenshotScenario(page, "initiative-pipelines-editing", { fullPage: true });
    await block.getByRole("button", { name: "Save", exact: true }).click();
    await expect(block.getByText(`initiative/${shortName}`, { exact: true })).toBeVisible();
    await expect(projectBlock.getByText(/^Full · \d+ Stages/)).toBeVisible();
    await screenshotScenario(page, "initiative-pipelines-shaping", { fullPage: true });

    await page.getByRole("button", { name: "Confirm the Initiative" }).click();
    await expect(page.getByRole("button", { name: "Confirm the Initiative" })).toHaveCount(0);
    // Active, the block stays editable: only its Pipelines, the branch fixed at Confirm.
    await expect(block.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    await expect(projectBlock.getByText(/^Full · \d+ Stages/)).toBeVisible();
    await expect(block.getByText(`initiative/${shortName}`, { exact: true })).toBeVisible();
    await expect(block.getByRole("combobox")).toHaveCount(0);
    expect(revisionIn(own.path, `initiative/${shortName}`)).toBe(base);
  } finally {
    await own.remove();
  }
});

/** A library Pipeline of the test's own, by its Stages. */
async function addedPipeline(
  page: Page,
  name: string,
  stages: readonly Stage[],
): Promise<{ readonly id: string }> {
  const response = await page.request.post("/api/pipelines", {
    data: { name, description: "", stages },
  });
  expect(response.status()).toBe(201);
  return pipelineSchema.parse(await response.json());
}

async function initiativeOf(page: Page, id: string): Promise<Initiative> {
  return initiativeSchema.parse(await (await page.request.get(`/api/initiatives/${id}`)).json());
}

/**
 * A Stage Thread on the Task, as an Agent Stage leaves one: a Pipeline without one has no Thread
 * for the walk's Decisions, which are only kept there, waking nobody.
 */
async function seedStageThread(taskId: string): Promise<void> {
  await queryOfficeDatabase(
    `insert into threads (id, home_kind, home_id, role_key, state, stage_thread, tokens, started_at)
     values ($1, 'task', $2, 'developer', 'waiting', true, $3, now())`,
    [crypto.randomUUID(), taskId, { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }],
  );
}

/**
 * Lets the Task finish by the Definition of Done Decision its walk opens, as the user does, no Agent
 * Stage having reported the statements met: "Mark the Task Done" past the last Stage of a Pipeline
 * whose first Stage is Publish, "Call it met and publish" before any other Publish.
 */
async function markDoneByItsDecision(page: Page, taskId: string): Promise<void> {
  const openOn = async () =>
    decisionListSchema
      .parse(await (await page.request.get("/api/decisions/open")).json())
      .filter((decision) => decision.taskId === taskId);
  await expect.poll(async () => (await openOn()).length).toBe(1);
  const [decision] = await openOn();
  // Kept before the reply reads the Thread's Brief, which needs its Role filled: run alone, this
  // file hires nobody, so the walk going on is what tells.
  await page.request.post(`/api/decisions/${decision?.id}/answer`, {
    data: { kind: "submitted", answers: [{ kind: "option", option: 1 }] },
  });
  await expect
    .poll(
      async () =>
        taskSchema.parse(await (await page.request.get(`/api/tasks/${taskId}`)).json()).state,
    )
    .toBe("done");
}

async function publishingTasksOf(page: Page, initiativeId: string): Promise<TaskSummary[]> {
  const tasks = taskListSchema.parse(await (await page.request.get("/api/tasks")).json());
  return tasks.filter(
    (task) => task.initiativeId === initiativeId && task.madeFor === "publishing",
  );
}

test("an Initiative's Task lands on its branch as one commit with its message, and its last Task Done adds its Publishing Task, whose Gate shows the whole change and whose Publish carries it into main", async ({
  page,
}) => {
  const own = await createTemporaryRepositoryWithRemote();
  try {
    const stamp = Date.now();
    const publishStage: Stage = {
      kind: "publish",
      key: "publish",
      name: "Publish",
      optional: false,
    };
    const reviewStage: Stage = { kind: "gate", key: "review", name: "Review", optional: false };
    const publishOnly = await addedPipeline(page, `Publish only ${stamp}`, [publishStage]);
    const reviewed = await addedPipeline(page, `Review and publish ${stamp}`, [
      reviewStage,
      publishStage,
    ]);
    const project = projectSchema.parse(
      await (
        await page.request.post("/api/projects", {
          data: {
            name: `Exports ${stamp}`,
            path: own.path,
            baseBranch: "main",
            mark: { label: "EX", colour: "teal" },
            installCommand: "",
            commands: [],
            installInputs: [],
            publishingMode: "merge",
            defaultPipeline: reviewed.id,
          } satisfies NewProject,
        })
      ).json(),
    );

    // An Initiative with one Task in the Project, on the reviewed Pipeline there.
    const shapedId = await seedInitiative(page, `Usage exports ${stamp}`, {
      state: "shaping",
      createdAt: new Date().toISOString(),
      outcome: "Every account exports its usage.",
    });
    const task = taskSchema.parse(
      await (
        await page.request.post(`/api/initiatives/${shapedId}/tasks`, {
          data: {
            title: "Export the usage",
            projectId: project.id,
            priority: "normal",
            blockedBy: [],
          },
        })
      ).json(),
    );
    // Each Project the Initiative spans chooses its own Pipeline.
    const chosen = await page.request.put(`/api/initiatives/${shapedId}/pipeline`, {
      data: { projectId: project.id, pipelineId: reviewed.id },
    });
    expect(chosen.status()).toBe(200);
    expect((await page.request.post(`/api/initiatives/${shapedId}/confirm`)).status()).toBe(200);
    const initiative = await initiativeOf(page, shapedId);
    const branch = `initiative/${initiative.shortName}`;

    // The Task, on the Publish only Pipeline, publishes its work into the Initiative's branch.
    await page.request.put(`/api/tasks/${task.id}/plan`, { data: { plan: "Export it." } });
    await page.request.put(`/api/tasks/${task.id}/definition-of-done`, {
      data: { definitionOfDone: ["The usage exports as a file."] },
    });
    await page.request.post(`/api/tasks/${task.id}/plan/confirm`);
    await page.request.post(`/api/tasks/${task.id}/definition-of-done/confirm`);
    await choosePipeline(page, task, publishOnly.id);
    expect((await page.request.post(`/api/tasks/${task.id}/ready`)).status()).toBe(200);
    const commitMessage = "feat(usage): export the usage\n\nAdds the usage export file.";
    const written = await page.request.put(`/api/tasks/${task.id}/commit-message`, {
      data: { message: commitMessage },
    });
    expect(taskSchema.parse(await written.json()).state).toBe("ready");
    await commitOnTaskBranch(own, task.id, "usage-export.txt", "exported\n");
    // No Agent Stage opens a Thread, so the user's Decision past Publish needs one seeded.
    await seedStageThread(task.id);
    // Past the limits, as the Tasks of the tests alongside may hold every desk: the queue is
    // queue.e2e.ts's to test.
    expect(
      (
        await page.request.post(`/api/tasks/${task.id}/start`, { data: START_PAST_LIMITS })
      ).status(),
    ).toBe(200);
    await expect.poll(async () => fileOnRemote(own, branch, "usage-export.txt")).toBe("exported\n");
    // Its Stage commit stays on its branch: the Initiative's branch gains one commit of its own.
    expect(gitOnRemote(own, "rev-list", "--count", `main..${branch}`)).toBe("1");
    expect(gitOnRemote(own, "log", "--format=%B", "--max-count=1", branch)).toBe(commitMessage);
    const landed = gitOnRemote(own, "rev-parse", branch);
    await markDoneByItsDecision(page, task.id);
    const published = taskSchema.parse(
      await (await page.request.get(`/api/tasks/${task.id}`)).json(),
    );
    expect(published.commitMessagePublishedAt).not.toBeNull();
    await page.goto(`/tasks/${task.id}`);
    const commitMessageBlock = page.getByRole("region", { name: "Commit message" });
    await commitMessageBlock.getByRole("button", { name: /Commit message/ }).click();
    await expect(commitMessageBlock).toContainText("Published as one commit.");
    await expect(commitMessageBlock.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await commitMessageBlock.scrollIntoViewIfNeeded();
    await screenshotScenario(page, "task-commit-message-published");

    // Its Done adds the Publishing Task, which the Initiative page lists as Ready.
    await expect.poll(async () => (await publishingTasksOf(page, initiative.id)).length).toBe(1);
    const [publishing] = await publishingTasksOf(page, initiative.id);
    if (!publishing) throw new Error("No Publishing Task was added.");
    expect(publishing.title).toBe(`${initiative.name} → ${project.name}`);
    await page.goto(`/work/initiatives/${initiative.id}`);
    // Each Project's Publishing Task is in its block of the Pipelines card.
    const listed = page
      .getByRole("region", { name: "Pipelines", exact: true })
      .getByRole("listitem", { name: project.name, exact: true });
    await expect(
      listed.getByRole("link", { name: `${initiative.name} → ${project.name}` }),
    ).toBeVisible();
    await expect(listed).toContainText("Ready");
    await expect(
      listed.getByRole("group", { name: `Review and publish ${stamp} in ${project.name}` }),
    ).toBeVisible();
    await screenshotScenario(page, "initiative-pipelines-publishing", { fullPage: true });

    // Started, its Gate shows the whole change, and Continue publishes it into main.
    await seedStageThread(publishing.id);
    expect(
      (
        await page.request.post(`/api/tasks/${publishing.id}/start`, { data: START_PAST_LIMITS })
      ).status(),
    ).toBe(200);
    await page.goto(`/tasks/${publishing.id}`);
    const gate = page.getByRole("region", { name: "Gate · Review" });
    // No Agent Stage reported the Definition of Done met, and this Gate is its check before Publish.
    const continueAnyway = gate.getByRole("button", { name: "Continue and publish anyway" });
    await expect(continueAnyway).toBeVisible();
    // On the Initiative page, its Project's track waits on you at the Gate.
    await page.goto(`/work/initiatives/${initiative.id}`);
    await expect(
      listed.getByRole("button", { name: /Waiting on you/ }).and(listed.locator("[aria-current]")),
    ).toBeVisible();
    await screenshotScenario(page, "initiative-pipelines-at-gate", { fullPage: true });
    await page.goto(`/tasks/${publishing.id}`);
    await page.getByRole("tab", { name: /Changes/ }).click();
    const changes = page.getByRole("region", { name: "Changes" });
    await expect(changes.getByText("Files changed · 1")).toBeVisible();
    await expect(changes.getByRole("listitem")).toContainText(["usage-export.txt+1−0"]);
    // Continue at the check calls the Definition of Done met: Publish runs with no Decision.
    await continueAnyway.click();
    await expect
      .poll(
        async () =>
          taskSchema.parse(await (await page.request.get(`/api/tasks/${publishing.id}`)).json())
            .state,
      )
      .toBe("done");

    expect(fileOnRemote(own, "main", "usage-export.txt")).toBe("exported\n");
    // The Publishing Task carries the Task's one commit into main unchanged.
    expect(gitOnRemote(own, "merge-base", "--is-ancestor", landed, "main")).toBe("");
    await expect.poll(async () => (await initiativeOf(page, initiative.id)).state).toBe("done");
  } finally {
    await own.remove();
  }
});

test("a Project Pipeline is chosen for a Backlog Task, and one Broken before The Office updated is listed but can't be, nor started on", async ({
  page,
}) => {
  const project = await addedProject(page, "Linux checked", "LC");
  const base = await addedBasePipeline(page, "Checked");
  const own = await addedProjectPipeline(page, project.id, base, "Checked on Linux");
  const otherBase = await addedBasePipeline(page, "Spec");
  const broken = await addedProjectPipeline(page, project.id, otherBase, "Spec change");
  const why = `Inserts Verify on Linux after Tests, which ${otherBase.name} no longer has.`;
  await flaggedBrokenBeforeUpdate(broken, [why]);
  const task = await createdTask(page, project, "Run the checks on Linux too");
  await page.goto(`/tasks/${task.id}`);

  // The Project's own Pipelines come first, the Broken one with why, then the office-wide ones.
  await page
    .getByRole("region", { name: "Pipeline · Not chosen yet" })
    .getByRole("button", { name: "Choose a Pipeline" })
    .click();
  const choosing = page.getByRole("dialog");
  const pipelines = await openPipelinePicker(choosing, "Pipeline");
  const ownGroup = pipelines.getByRole("group", { name: `${project.name}'s Pipelines` });
  await expect(
    ownGroup.getByRole("option", { name: own.name, exact: true }),
  ).toHaveAccessibleDescription("Build → Tests → Verify on Linux · copied from " + base.name);
  const brokenOption = ownGroup.getByRole("option", { name: broken.name, exact: true });
  await expect(brokenOption).toHaveAttribute("aria-disabled", "true");
  await expect(brokenOption).toContainText(
    `Broken before The Office updated: ${why} Save it once in ${project.name}'s Pipelines to choose it.`,
  );
  await expect(pipelines.getByRole("group", { name: "Office-wide Pipelines" })).toBeVisible();
  // Forced, as Playwright waits for a disabled option to be enabled: clicking it chooses nothing,
  // and the picker keeps the default for the Task's Kind it opened on.
  const picker = choosing.getByRole("combobox", { name: "Pipeline", exact: true });
  const openedOn = (await picker.textContent()) ?? "";
  await brokenOption.click({ force: true });
  await expect(picker).toHaveText(openedOn);
  await expect(picker).not.toHaveText(broken.name);
  await ownGroup.getByRole("option", { name: own.name, exact: true }).click();
  await choosing.getByRole("button", { name: "Save for this Task" }).click();
  await expect(page.getByRole("region", { name: `Pipeline · ${own.name}` })).toBeVisible();

  // Ready on it, then flagged Broken before The Office updated: the rail says why and offers another.
  for (const [method, part, data] of [
    ["PUT", "plan", { plan: "Run the checks on Linux too." }],
    ["PUT", "definition-of-done", { definitionOfDone: ["The Linux run passes."] }],
    ["POST", "plan/confirm", {}],
    ["POST", "definition-of-done/confirm", {}],
    ["POST", "ready", {}],
  ] as const) {
    const response = await page.request.fetch(`/api/tasks/${task.id}/${part}`, { method, data });
    expect(response.ok()).toBe(true);
  }
  const ownWhy = `Inserts Verify on Linux after Tests, which ${base.name} no longer has.`;
  await flaggedBrokenBeforeUpdate(own, [ownWhy]);
  await page.reload();

  await expect(
    page.getByText(`${own.name} was Broken before The Office updated`, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      `${ownWhy} The Task can't start until it is saved in ${project.name}'s Pipelines, or another Pipeline is chosen for it.`,
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose another Pipeline" })).toBeVisible();
  await expect(
    page.getByText(
      `${own.name} was Broken before The Office updated: ${ownWhy} Save it once in ${project.name}'s Pipelines, or choose another Pipeline.`,
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
});

const OFFICE_SCREENSHOTS = path.resolve(import.meta.dirname, "../../../.office/screenshots");

/** Whether the repository at `cwd` has the ref; `git show-ref` exits 1 when it hasn't. */
function hasRef(cwd: string, ref: string): boolean {
  try {
    execFileSync("git", ["show-ref", "--verify", "--quiet", ref], { cwd, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

test("the user deletes a Done Task's branch, here and on origin, from the Task menu's Delete branch…", async ({
  page,
}) => {
  const own = await createTemporaryRepositoryWithRemote();
  try {
    const project = await addedProject(page, "Branch cleanup", "BC", own.path);
    const task = await createdTask(page, project, "Tidy the branch of a finished export");
    const branch = `office/${task.id}`;
    // Its branch holds nothing main lacks, here and on origin, as after a merge.
    execFileSync("git", ["branch", branch, "main"], { cwd: own.path, stdio: "ignore" });
    execFileSync("git", ["push", "--quiet", "origin", branch], {
      cwd: own.path,
      stdio: "ignore",
    });
    await queryOfficeDatabase(`update tasks set state = 'done' where id = $1`, [task.id]);

    await page.goto(`/tasks/${task.id}`);
    await page.getByRole("button", { name: `More for ${task.title}` }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "Delete branch…" }).click();
    const dialog = page.getByRole("dialog", { name: `Delete ${branch}?` });
    await expect(dialog.getByText("Everything on it is in main.")).toBeVisible();
    await expect(dialog.getByText(branch, { exact: true })).toBeVisible();
    await expect(dialog.getByText(`origin/${branch}`, { exact: true })).toBeVisible();
    await dialog.screenshot({ path: path.join(OFFICE_SCREENSHOTS, "delete-branch-window.png") });

    await dialog.getByRole("button", { name: "Delete branch", exact: true }).click();
    await expect(page.getByText(`Branch ${branch} deleted.`)).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(hasRef(own.path, `refs/heads/${branch}`)).toBe(false);
    expect(hasRef(own.remote, `refs/heads/${branch}`)).toBe(false);
    await page.getByRole("button", { name: `More for ${task.title}` }).click();
    await expect(
      page.getByRole("menu").getByRole("menuitem", { name: "Delete branch…" }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");

    // The Project page's Publish group turns Delete branches once merged On and Off.
    await page.goto(`/projects/${project.id}/commands`);
    const publish = page.getByRole("group", { name: "Publish", exact: true });
    // The switch beside its label (the design system's Switch carries no name).
    const setting = publish
      .locator("label", { hasText: "Delete branches once merged" })
      .getByRole("switch");
    await expect(setting).not.toBeChecked();
    await publish.screenshot({
      path: path.join(OFFICE_SCREENSHOTS, "project-delete-merged-branches.png"),
    });
    await setting.click();
    // Turning it on deletes at once, so it asks first; Close leaves it off.
    const confirmation = page.getByRole("dialog", { name: "Delete branches once merged?" });
    await expect(confirmation).toContainText("their copies on the remote");
    await confirmation.screenshot({
      path: path.join(OFFICE_SCREENSHOTS, "project-delete-merged-branches-confirmation.png"),
    });
    await confirmation.getByRole("button", { name: "Close", exact: true }).click();
    await expect(confirmation).toBeHidden();
    await expect(setting).not.toBeChecked();
    await setting.click();
    await confirmation.getByRole("button", { name: "Turn on and delete" }).click();
    await expect(
      page.getByText(`Branches of ${project.name} are deleted once merged.`),
    ).toBeVisible();
    await expect(setting).toBeChecked();
    await setting.click();
    await expect(page.getByText(`Branches of ${project.name} are kept after merge.`)).toBeVisible();
    await expect(setting).not.toBeChecked();
  } finally {
    await own.remove();
  }
});

test(
  "the user removes the Attachments they added, several by Select or one from the viewer, and the History keeps a line for each",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Removed work", "RW");
    const task = await createdTask(page, project, "Tidy the Attachments");
    const mine = await attachedImage(page, task, "mine.png", aPng([60, 120, 200]));
    const alsoMine = await attachedImage(page, task, "also-mine.png", aPng([200, 160, 60]));
    const byDeveloper = await attachedImage(page, task, "by-developer.png", aPng([60, 160, 90]));
    await queryOfficeDatabase("UPDATE attachments SET added_by = $2 WHERE id = $1", [
      byDeveloper.id,
      JSON.stringify({ kind: "person", roleKey: "developer" }),
    ]);
    const notes = await page.request.post(
      `/api/tasks/${task.id}/attachments/files?${new URLSearchParams({ fileName: "notes.md", mediaType: "text/markdown" })}`,
      { headers: { "content-type": "application/octet-stream" }, data: Buffer.from("# Notes") },
    );
    expect(notes.status()).toBe(201);

    await page.goto(`/tasks/${task.id}`);
    await page.getByRole("tab", { name: "Attachments" }).click();
    const attachments = page.getByRole("region", { name: "Attachments", exact: true });
    await attachments.getByRole("button", { name: "Select" }).click();
    const bar = page.getByRole("toolbar", { name: "Selected Attachments" });
    await expect(bar).toContainText("0 selected");
    await expect(bar.getByRole("button", { name: "Remove" })).toBeDisabled();
    await expect(
      attachments.getByRole("checkbox", { name: /by-developer\.png, added by/ }),
    ).toHaveAttribute("aria-disabled", "true");
    await attachments.getByRole("checkbox", { name: "mine.png", exact: true }).click();
    await attachments.getByRole("checkbox", { name: "notes.md" }).click();
    await expect(bar).toContainText("2 selected");
    await screenshotScenario(page, "remove-attachments-select", { inView: bar });

    // Esc leaves the selection; Select starts it again with nothing picked.
    await page.keyboard.press("Escape");
    await expect(bar).toBeHidden();
    await attachments.getByRole("button", { name: "Select" }).click();
    await attachments.getByRole("checkbox", { name: "mine.png", exact: true }).click();
    await attachments.getByRole("checkbox", { name: "notes.md" }).click();
    await bar.getByRole("button", { name: "Remove" }).click();
    const window = page.getByRole("dialog", { name: "Remove 2 Attachments?" });
    await expect(window).toContainText("A message that carried a removed image shows");
    await screenshotScenario(page, "remove-attachments-window");
    await window.getByRole("button", { name: "Remove 2 Attachments" }).click();
    await expect(page.getByText("2 Attachments removed")).toBeVisible();
    await expect(bar).toBeHidden();
    await expect(attachments.getByRole("button", { name: "View mine.png" })).toHaveCount(0);
    expect((await page.request.get(`/api/attachments/${mine.id}/content`)).status()).toBe(404);

    // One at a time from the viewer; another's image can't be removed there.
    await attachments.getByRole("button", { name: "View also-mine.png" }).click();
    const viewer = page.getByRole("dialog").filter({ hasText: "also-mine.png" });
    await viewer.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(viewer).toContainText("Remove “also-mine.png” for good?");
    await screenshotScenario(page, "remove-attachment-viewer-step");
    await viewer.getByRole("button", { name: "Remove the image" }).click();
    await expect(page.getByText("Attachment removed", { exact: true })).toBeVisible();
    const developersImage = page.getByRole("dialog").filter({ hasText: "by-developer.png" });
    await expect(
      developersImage.getByRole("button", { name: "Remove", exact: true }),
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(attachments.getByRole("button", { name: "Select" })).toBeDisabled();

    const history = historySchema.parse(
      await (await page.request.get(`/api/tasks/${task.id}/history`)).json(),
    );
    expect(
      history.flatMap((entry) => (entry.kind === "attachment-removal" ? [entry.name] : [])),
    ).toEqual(["mine.png", "notes.md", "also-mine.png"]);
    expect((await page.request.get(`/api/attachments/${alsoMine.id}/content`)).status()).toBe(404);
  },
);

test(
  "an Idea's More › Remove Attachments… picks the Attachments the user added on its card",
  { tag: "@smoke" },
  async ({ page }) => {
    const title = `Idea with Attachments ${Date.now()}`;
    const captured = await page.request.post("/api/ideas", {
      data: { title, notes: "", projectId: null },
    });
    expect(captured.status()).toBe(201);
    const { id: ideaId } = (await captured.json()) as { id: string };
    for (const name of ["First sketch", "Second sketch"]) {
      const link = await page.request.post(`/api/ideas/${ideaId}/attachments/links`, {
        data: { name, url: "https://example.com/sketch" },
      });
      expect(link.status()).toBe(201);
    }
    await page.goto("/work/ideas");
    const card = page.getByRole("article", { name: title });
    await card.getByRole("button", { name: `More for ${title}` }).click();
    await page.getByRole("menu").getByRole("button", { name: "Remove Attachments…" }).click();
    const bar = card.getByRole("toolbar", { name: "Selected Attachments" });
    await bar.getByText("Select all yours").click();
    await expect(bar).toContainText("2 selected");
    await screenshotScenario(page, "remove-attachments-idea", { inView: card });

    await bar.getByRole("button", { name: "Remove" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove 2 Attachments" }).click();
    await expect(page.getByText("2 Attachments removed")).toBeVisible();
    await expect(card.getByText("First sketch")).toHaveCount(0);
  },
);
