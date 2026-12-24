import { expect, test, type Page } from "@playwright/test";
import {
  projectSchema,
  taskSchema,
  type DecisionQuestion,
  type Project,
  type Stage,
  type StageRun,
  type Task,
  type TaskStage,
  type TaskStages,
} from "@the-office/contracts";
import { queryOfficeDatabase } from "./office-database.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// Now, a Decision and a Gate at 390x844 (the `phone` project): windows fill the screen, the rest of
// a window's actions are in More, and Back closes what is open.
test.use({ colorScheme: "light" });

let repository: TemporaryRepository;

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

async function addedProject(page: Page, name: string, label: string): Promise<Project> {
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
    },
  });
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

function aChoice(question: string, options: readonly string[]): DecisionQuestion {
  return {
    kind: "choice",
    question,
    options: [...options],
    recommendation: { option: 0, reason: "It is simpler." },
  };
}

/** An open Decision of the Task, in a Thread of its own, as a Stage's session would ask it. */
async function seedDecision(
  task: Task,
  questions: readonly DecisionQuestion[],
): Promise<{ threadId: string; decisionId: string }> {
  const [first] = questions;
  if (first === undefined) throw new Error("A Decision asks a question.");
  const threadId = crypto.randomUUID();
  const decisionId = crypto.randomUUID();
  await queryOfficeDatabase(
    `insert into threads (id, home_kind, home_id, role_key, title, state, tokens, started_at)
     values ($1, 'task', $2, 'developer', 'Implement', 'waiting', $3, now())`,
    [threadId, task.id, { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }],
  );
  const recommendation =
    first.kind === "open" ? { option: 0, reason: first.why ?? "" } : first.recommendation;
  await queryOfficeDatabase(
    `insert into decisions (id, thread_id, task_id, role_key, kind, question, context, options, recommendation, questions, attachment_ids, asked_at)
     values ($1, $2, $3, 'developer', 'question', $4, 'Both work.', $5, $6, $7, '[]', now())`,
    [
      decisionId,
      threadId,
      task.id,
      first.question,
      JSON.stringify(first.kind === "open" ? [] : first.options),
      JSON.stringify(recommendation),
      JSON.stringify(questions),
    ],
  );
  return { threadId, decisionId };
}

/** Catches the answers before they reach the service, and answers as it does, with the Thread. */
async function catchAnswers(
  page: Page,
  seeded: { threadId: string; decisionId: string },
): Promise<unknown[]> {
  const thread: unknown = await (await page.request.get(`/api/threads/${seeded.threadId}`)).json();
  const answers: unknown[] = [];
  await page.route(`**/api/decisions/${seeded.decisionId}/answer`, async (route) => {
    answers.push(route.request().postDataJSON());
    await route.fulfill({ json: thread });
  });
  return answers;
}

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.window);
}

async function expectFillsTheViewport(page: Page, window: ReturnType<Page["locator"]>) {
  const box = await window.boundingBox();
  const size = page.viewportSize();
  expect(box?.x).toBeCloseTo(0, 0);
  expect(box?.width).toBeCloseTo(size?.width ?? 0, 0);
  expect(box?.height).toBeGreaterThan((size?.height ?? 0) - 120);
}

const QUESTIONS = (suffix: string): DecisionQuestion[] => [
  aChoice(`Which refunds go in the export ${suffix}?`, ["Paid ones", "Every one"]),
  { kind: "open", question: `Who hears when an export fails ${suffix}?` },
];

test("a Decision of two questions is answered by options and in words, one question at a time in a full-screen window", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone Decision", "PD");
  const task = await createdTask(page, project, "Plan the phone export");
  const seeded = await seedDecision(task, [
    aChoice("Which phone refunds go in the export?", ["Paid ones", "Every one"]),
    aChoice("Zip large phone exports?", ["Zip them", "Leave them plain"]),
  ]);
  const answers = await catchAnswers(page, seeded);
  await page.goto("/now");
  const card = page
    .getByRole("region", { name: "Needs you" })
    .getByRole("region", { name: /^Decision: Which phone refunds go in the export\?/ });
  await expectNoSidewaysScroll(page);

  await card.getByRole("button", { name: "Open details" }).click();
  const window = page.getByRole("dialog", { name: /^Decision/ });
  await expectFillsTheViewport(page, window);
  await expect(window.getByRole("button", { name: "Maximize" })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  const first = window.getByRole("radiogroup", { name: "Which phone refunds go in the export?" });
  await expect(first).toBeVisible();
  for (const radio of await first.getByRole("radio").all()) {
    expect(
      (await radio.locator("xpath=ancestor::label[1]").boundingBox())?.height,
    ).toBeGreaterThanOrEqual(48);
  }
  await first.getByRole("radio", { name: /^Paid ones/ }).check();
  await window.getByRole("button", { name: "Next" }).click();
  await window
    .getByRole("radiogroup", { name: "Zip large phone exports?" })
    .getByRole("radio", { name: "Leave them plain", exact: true })
    .check();
  await window
    .getByRole("contentinfo")
    .getByRole("button", { name: "Submit", exact: true })
    .click();

  await expect
    .poll(() => answers)
    .toEqual([
      {
        kind: "submitted",
        answers: [
          { kind: "option", option: 0 },
          { kind: "option", option: 1 },
        ],
      },
    ]);
  await expect(window).toHaveCount(0);
});

test("a Decision is answered in words, and Ask me again and Dismiss are in More", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone words", "PW");
  const task = await createdTask(page, project, "Plan the phone notices");
  const seeded = await seedDecision(task, [
    { kind: "open", question: "Who hears when a phone export fails?" },
  ]);
  const answers = await catchAnswers(page, seeded);
  await page.goto("/now");
  const card = page
    .getByRole("region", { name: "Needs you" })
    .getByRole("region", { name: /^Decision: Who hears when a phone export fails\?/ });
  await expectNoSidewaysScroll(page);
  await card.getByPlaceholder("Your answer in words").fill("The person who started it.");
  await card.getByRole("button", { name: "Submit", exact: true }).click();
  await expect
    .poll(() => answers)
    .toEqual([
      { kind: "submitted", answers: [{ kind: "words", text: "The person who started it." }] },
    ]);

  const again = await seedDecision(task, QUESTIONS("again"));
  await catchAnswers(page, again);
  await page.reload();
  await page
    .getByRole("region", { name: "Needs you" })
    .getByRole("region", { name: /^Decision: Which refunds go in the export again\?/ })
    .getByRole("button", { name: "Open details" })
    .click();
  const window = page.getByRole("dialog", { name: /^Decision/ });
  await window.getByRole("button", { name: "More actions" }).click();
  const more = page.getByRole("dialog", { name: "More actions" });
  await expect(more.getByRole("menu")).toHaveCount(0);
  await expect(more.getByRole("button", { name: "Ask me again" })).toBeVisible();
  await expect(more.getByRole("button", { name: "Dismiss" })).toBeVisible();
});

test("a Decision's window closes by ×, by Escape and by Back, and the address stays /now", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone closing", "PC");
  const task = await createdTask(page, project, "Plan the phone closing");
  await seedDecision(task, QUESTIONS("closing"));
  await page.goto("/now");
  const open = async () => {
    await page
      .getByRole("region", { name: "Needs you" })
      .getByRole("region", { name: /^Decision: Which refunds go in the export closing\?/ })
      .getByRole("button", { name: "Open details" })
      .click();
    await expect(page.getByRole("dialog", { name: /^Decision/ })).toBeVisible();
  };
  const closed = async () => {
    await expect(page.getByRole("dialog", { name: /^Decision/ })).toHaveCount(0);
    await expect(page).toHaveURL(/\/now$/);
  };

  await open();
  await page
    .getByRole("dialog", { name: /^Decision/ })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await closed();

  await open();
  await page.keyboard.press("Escape");
  await closed();

  await open();
  await page.goBack();
  await closed();
  await expectNoSidewaysScroll(page);
});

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

/** A Gate waiting in front of an Agent Stage, after one, with the Gate's routes stubbed. */
async function stubbedGate(page: Page, task: Task) {
  const look: Stage = { kind: "gate", key: "look", name: "Design review", optional: false };
  const noTokens = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
  const aRun = (number: number, endedAt: string | null): StageRun => ({
    id: crypto.randomUUID(),
    number,
    startedAt: "2026-11-03T09:00:00.000Z",
    endedAt,
    waitingSince: null,
    threadId: null,
    session: null,
    engine: null,
    engineSwitches: [],
    tokens: noTokens,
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
    gateAction: null,
    outcome: null,
  });
  const stageOf = (stage: Stage, state: TaskStage["state"], runs: StageRun[] = []): TaskStage => ({
    stage,
    state,
    tokens: noTokens,
    wentBack: null,
    runs,
  });
  const stages: TaskStages = {
    stages: [
      stageOf(anAgentStage("design", "Design"), "done", [aRun(1, "2026-11-03T09:05:00.000Z")]),
      stageOf(look, "waiting-on-you", [aRun(2, "2026-11-03T09:05:00.000Z")]),
      stageOf(anAgentStage("implement", "Implement"), "pending"),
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
  const posted: { path: string; body: unknown }[] = [];
  await page.route(`**/api/tasks/${task.id}/gate/*`, (route) => {
    posted.push({
      path: new URL(route.request().url()).pathname,
      body: route.request().postDataJSON(),
    });
    return route.fulfill({ json: stages });
  });
  return posted;
}

test("Continue at a Gate shows a full-width toast above the tab bar, and More holds the rest", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone Gate", "PG");
  const task = await createdTask(page, project, "A phone design to pick from");
  await page.request.put(`/api/tasks/${task.id}/pipeline`, { data: { pipelineId: "full" } });
  const posted = await stubbedGate(page, task);
  await page.goto(`/tasks/${task.id}`);
  const gate = page.getByRole("region", { name: "Gate · Design review" });
  await gate.getByRole("button", { name: "Show details" }).click();
  const window = page.getByRole("dialog", { name: /Before Implement/ });
  await expectFillsTheViewport(page, window);
  await expect(window.getByRole("button", { name: "Continue to Implement" })).toBeVisible();

  await window.getByRole("button", { name: "More actions" }).click();
  const more = page.getByRole("dialog", { name: "More actions" });
  await expect(more.getByRole("menu")).toHaveCount(0);
  for (const name of [/Open Changes/, /Continue with notes/, /Send back with notes/, /Drop/]) {
    await expect(more.getByRole("button", { name })).toBeVisible();
  }
  await page.keyboard.press("Escape");

  await window.getByRole("button", { name: "Continue to Implement" }).click();
  const toast = page.getByText("Continuing to Implement.");
  await expect(toast).toBeVisible();
  const toastBox = await page.locator(".toasts > *").first().boundingBox();
  const tabBox = await page.getByRole("navigation", { name: "Tab bar" }).boundingBox();
  expect(toastBox?.width).toBeGreaterThanOrEqual(360);
  expect((toastBox?.y ?? 0) + (toastBox?.height ?? 0)).toBeLessThanOrEqual(tabBox?.y ?? 0);
  expect(posted.map(({ path }) => path.split("/").pop())).toEqual(["continue"]);
});

test("Open Changes, from More, closes the window and shows the Changes tab", async ({ page }) => {
  const project = await addedProject(page, "Phone open changes", "PC");
  const task = await createdTask(page, project, "A phone design to look at");
  await page.request.put(`/api/tasks/${task.id}/pipeline`, { data: { pipelineId: "full" } });
  await stubbedGate(page, task);
  await page.goto(`/tasks/${task.id}`);
  await page
    .getByRole("region", { name: "Gate · Design review" })
    .getByRole("button", { name: "Show details" })
    .click();
  const window = page.getByRole("dialog", { name: /Before Implement/ });
  await window.getByRole("button", { name: "More actions" }).click();
  await page
    .getByRole("dialog", { name: "More actions" })
    .getByRole("button", { name: /Open Changes/ })
    .click();

  await expect(window).toHaveCount(0);
  await expect(page).toHaveURL(/recordTab=changes/);
  await expect(page.getByRole("region", { name: "Changes" })).toBeVisible();
});

test("Send back with notes, from More, is a step in the window: Back returns to the Gate", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone send back", "PS");
  const task = await createdTask(page, project, "A phone design to send back");
  await page.request.put(`/api/tasks/${task.id}/pipeline`, { data: { pipelineId: "full" } });
  const posted = await stubbedGate(page, task);
  await page.goto(`/tasks/${task.id}`);
  await page
    .getByRole("region", { name: "Gate · Design review" })
    .getByRole("button", { name: "Show details" })
    .click();
  const window = page.getByRole("dialog", { name: /Before Implement/ });
  const openStep = async () => {
    await window.getByRole("button", { name: "More actions" }).click();
    await page
      .getByRole("dialog", { name: "More actions" })
      .getByRole("button", { name: /Send back with notes/ })
      .click();
  };

  await openStep();
  await expect(window.getByLabel("Your feedback")).toBeVisible();
  await page.goBack();
  await expect(window.getByLabel("Your feedback")).toHaveCount(0);
  await expect(window.getByRole("button", { name: "Continue to Implement" })).toBeVisible();

  await openStep();
  await window.getByLabel("Your feedback").fill("Use version B.");
  await window.getByRole("button", { name: /^Send back/ }).click();
  await expect
    .poll(() => posted.map(({ body }) => body))
    .toEqual([{ stageKey: "design", feedback: "Use version B." }]);
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}`));
});
