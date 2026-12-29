import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  projectSchema,
  taskSchema,
  type NewProject,
  type StatsEstimatedTask,
  type StatsEstimates,
  type Task,
} from "@the-office/contracts";
import { addLocalDiskFilesSpace } from "./files-space.ts";
import { screenshotScenario } from "./task-screenshots.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// The e2e Office's own engine, there from the start: a Claude Code engine, so it has Usage
// windows. Other files may add engines meanwhile, so this asserts only on it.
const OWN_ENGINE = "Claude Code";

const ESTIMATES = "Estimates against tokens used";

/** Done Tasks as a few months leave them: most learnt estimates about right, the Planner's low. */
function estimatesOfSomeMonths(): StatsEstimates {
  const pipelineId = "full";
  const taskOf =
    (basis: StatsEstimatedTask["basis"], name: string) =>
    ([thousands, ratio]: readonly [number, number], index: number): StatsEstimatedTask => ({
      taskId: crypto.randomUUID(),
      title: `${name} ${index + 1}: sort the Archived table by when it ended`,
      projectId: "e2e-estimates",
      pipelineId,
      estimatedTokens: thousands * 1_000,
      usedTokens: Math.round(thousands * ratio * 1_000),
      basis,
    });
  const learnt = [
    [210, 0.9],
    [340, 1.2],
    [180, 1.05],
    [520, 1.4],
    [760, 0.8],
    [1_100, 1.1],
    [250, 2.6],
    [2_400, 0.42],
  ] as const;
  const planners = [
    [80, 2.1],
    [150, 1.4],
    [120, 3.2],
    [100, 4.6],
    [450, 0.9],
  ] as const;
  return {
    tasks: [
      ...learnt.map(taskOf({ source: "history", tasks: 14 }, "Learnt")),
      ...planners.map(taskOf({ source: "planner" }, "Planned")),
    ].toSorted((first, second) => first.estimatedTokens - second.estimatedTokens),
    leftOut: [{ pipelineId, startedBefore: 9, noEstimate: 5 }],
    pipelines: [{ id: pipelineId, name: "Full with a Gate" }],
    keptSince: "2026-12-19T12:00:00.000Z",
  };
}

test.describe("the Stats", () => {
  test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

  test(
    "opens from the rail with the basic stats, and its message leads to Settings › Telemetry",
    { tag: "@smoke" },
    async ({ page }) => {
      // Twenty-four screenshots of a page that other files' workers slow down.
      test.setTimeout(180_000);
      await page.goto("/now");
      await page
        .getByRole("navigation", { name: "Surfaces" })
        .getByRole("link", { name: "Stats", exact: true })
        .click();

      await expect(page).toHaveURL(/\/stats$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stats");
      await expect(page.getByRole("heading", { level: 2, name: "Stats" })).toBeVisible();

      // The database is shared with every other file, so no count is asserted.
      const tokensPerDay = page.getByRole("region", { name: "Tokens per day", exact: true });
      const usageWindows = page.getByRole("region", { name: "Usage windows now", exact: true });
      const topTasks = page.getByRole("region", {
        name: "The Tasks with the most tokens this week",
        exact: true,
      });
      const thisWeek = page.getByRole("region", { name: "This week", exact: true });
      const estimates = page.getByRole("region", { name: ESTIMATES, exact: true });
      for (const block of [tokensPerDay, usageWindows, topTasks, thisWeek, estimates]) {
        await expect(block).toBeVisible();
      }
      await expect(tokensPerDay.getByText("Office-wide", { exact: true })).toBeVisible();
      await expect(usageWindows.getByText("Office-wide", { exact: true })).toBeVisible();

      // The chart, and the same days as a table.
      await expect(tokensPerDay.getByRole("img")).toBeVisible();
      await tokensPerDay.getByRole("button", { name: "Show as a table" }).click();
      await expect(tokensPerDay.getByRole("table")).toBeVisible();
      await tokensPerDay.getByRole("button", { name: "Show as a chart" }).click();
      await expect(tokensPerDay.getByRole("img")).toBeVisible();

      // The Office's own engine has Usage windows: its meters, or "Not read yet" until read.
      await expect(usageWindows.getByText(OWN_ENGINE, { exact: true })).toBeVisible();
      await expect(usageWindows).not.toContainText("None of your engines has Usage windows.");
      const ownEngine = usageWindows
        .locator(".stats-engine")
        .filter({ has: page.getByText(OWN_ENGINE, { exact: true }) });
      await expect(
        ownEngine
          .getByRole("meter", { name: "5-hour window" })
          .or(ownEngine.getByText("Not read yet", { exact: true })),
      ).toBeVisible();

      await expect(thisWeek.getByText("Tasks done", { exact: true })).toBeVisible();
      await expect(thisWeek.getByText("Stage retries", { exact: true })).toBeVisible();
      await expect(thisWeek).toContainText(/since Mon \d{1,2} [A-Z][a-z]{2}/);

      // Telemetry is Off in the e2e Office (First-run setup chose it), so the message shows.
      const message = page.getByRole("region", { name: "The full stats", exact: true });
      await expect(message).toBeVisible();
      // The page scrolls inside the shell, so its top and its foot are taken apart.
      await screenshotScenario(page, "stats");
      await screenshotScenario(page, "stats-foot", { inView: message });

      await message.getByRole("link", { name: "Settings › Telemetry" }).click();
      await expect(page).toHaveURL(/\/settings\/telemetry$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
    },
  );

  test(
    "sets each done Task's estimated tokens against those it used, one tab stop through the Tasks",
    { tag: "@smoke" },
    async ({ page }) => {
      // Twelve screenshots of a page that other files' workers slow down.
      test.setTimeout(120_000);
      // The service answers from the shared database, whose done Tasks this can't choose.
      const answer = await page.request.get("/api/stats/estimates?range=90d");
      expect(answer.status()).toBe(200);
      await page.route("**/api/stats/estimates?*", (route) =>
        route.fulfill({ json: estimatesOfSomeMonths() }),
      );
      await page.goto("/stats");
      const block = page.getByRole("region", { name: ESTIMATES, exact: true });
      const picked = block.getByRole("complementary", { name: "The picked Task" });

      await expect(block).toContainText("Learnt from earlier Tasks: about right");
      await expect(block).toContainText("The Planner's own: too low");
      await expect(picked).toContainText("4.6 times its estimate");
      await screenshotScenario(page, "stats-estimates", { inView: picked });

      const chart = block.getByRole("group", { name: /^Each Task's estimated tokens/ });
      await chart.focus();
      await page.keyboard.press("End");
      await expect(picked).toContainText("0.42 times its estimate");
      await chart.getByRole("button", { name: /^Planned 3:/ }).click();
      await expect(picked).toContainText("3.2 times its estimate");
      await page.keyboard.press("Home");
      await expect(picked).toContainText("2.1 times its estimate");

      await block.getByRole("button", { name: "Show as a table" }).click();
      await expect(block.getByRole("table").getByRole("row").nth(1)).toContainText("4.6");
      await screenshotScenario(page, "stats-estimates-table", {
        inView: block.getByRole("table"),
      });

      // On a phone the Task column stays in place, and the last column's words fit beside it.
      await page.setViewportSize({ width: 390, height: 900 });
      const cells = block.getByRole("row").nth(1).getByRole("cell");
      await cells.last().scrollIntoViewIfNeeded();
      const task = await cells.first().boundingBox();
      const words = await cells.last().evaluate((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getBoundingClientRect().x;
      });
      expect(words).toBeGreaterThanOrEqual(task!.x + task!.width);
    },
  );

  test(
    "goes between Tokens and cost and System health in the rail, whose last hour needs no Grafana",
    { tag: "@smoke" },
    async ({ page }) => {
      await page.goto("/stats");
      const sections = page.getByRole("list", { name: "Stats' sections" });
      await expect(sections.getByRole("link", { name: "Tokens and cost" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(page.locator(".shell-top-crumb")).toHaveText("Tokens and cost");

      await sections.getByRole("link", { name: "System health" }).click();
      await expect(page).toHaveURL(/\/stats\/system-health$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stats");
      await expect(page.locator(".shell-top-crumb")).toHaveText("System health");
      await expect(sections.getByRole("link", { name: "System health" })).toHaveAttribute(
        "aria-current",
        "page",
      );

      // Telemetry is Off in the e2e Office, yet the last hour comes from The Office's own readings.
      for (const name of [
        "Load now",
        "Responsiveness",
        "CPU and memory",
        "Requests",
        "Database",
        "External calls",
      ]) {
        const block = page.getByRole("region", { name, exact: true });
        await expect(block).toBeVisible();
        await expect(block.getByText("Office-wide", { exact: true })).toBeVisible();
      }
      await expect(page.getByText(/^From The Office's own Health readings/)).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Load now", exact: true }).getByText("Sessions running"),
      ).toBeVisible();
      // The Office answered this page's own requests, so its routes are listed.
      const requests = page.getByRole("region", { name: "Requests", exact: true });
      await expect(requests.getByText("Slowest routes")).toBeVisible();
      await expect(requests.getByRole("table")).toBeVisible();

      // The longer ranges read Grafana, which is off: they say so and lead back to the last hour.
      await page.getByRole("group", { name: "Range" }).getByRole("tab", { name: "24 h" }).click();
      await expect(page).toHaveURL(/\/stats\/system-health\?range=24h$/);
      const longer = page.getByRole("region", { name: "The longer ranges", exact: true });
      await expect(longer).toContainText("Turn on Grafana in Settings › Telemetry to see more.");
      await longer.getByRole("button", { name: "Show the last hour" }).click();
      await expect(page).toHaveURL(/\/stats\/system-health$/);
      await expect(page.getByRole("region", { name: "Responsiveness", exact: true })).toBeVisible();

      await sections.getByRole("link", { name: "Tokens and cost" }).click();
      await expect(page).toHaveURL(/\/stats$/);
      await expect(page.getByRole("region", { name: "Tokens per day", exact: true })).toBeVisible();
    },
  );

  test(
    "lists a local-disk Files space in System health as OK, with its space left, on every range",
    { tag: "@smoke" },
    async ({ page }) => {
      // Other files add Files spaces of their own: this reads only its own row.
      const name = `Stats space ${crypto.randomUUID().slice(0, 8)}`;
      await addLocalDiskFilesSpace(page.request, name);

      await page.goto("/stats/system-health");
      const block = page.getByRole("region", { name: "Files spaces", exact: true });
      await expect(block).toBeVisible();
      await expect(block.getByText("Office-wide", { exact: true })).toBeVisible();
      await expect(block).toContainText("the same on every range");
      const row = block.locator(".stats-files-space").filter({ hasText: name });
      await expect(row.getByText("OK", { exact: true })).toBeVisible();
      await expect(row).toContainText(/Last answered \d\d:\d\d/);
      // The local disk reports its free space by statfs.
      await expect(row).toContainText(/\d+(\.\d)? (bytes|KB|MB|GB) left/);
      await expect(row).not.toContainText("Not reported");
      // `.shell-main` scrolls the page: the row's hidden "Space left: ", far below the fold, doesn't
      // stretch the document past the shell.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const root = document.documentElement;
            return root.scrollHeight - root.clientHeight;
          }),
        )
        .toBe(0);
      await screenshotScenario(page, "stats-files-spaces-block", { inView: block });

      await page.getByRole("group", { name: "Range" }).getByRole("tab", { name: "24 h" }).click();
      await expect(
        page
          .getByRole("region", { name: "Files spaces", exact: true })
          .locator(".stats-files-space")
          .filter({ hasText: name }),
      ).toContainText("OK");
    },
  );
});

// The e2e Office's own engine's id, which has Usage windows.
const OWN_ENGINE_ID = "claude-code";

const HOUR_MS = 60 * 60 * 1000;

/** An instant `hours` before now, as the scripted Grafana takes it. */
function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * HOUR_MS).toISOString();
}

/** Sets what the scripted Grafana holds for the full stats, replacing all it held. */
async function scriptGrafana(page: Page, stats: Record<string, unknown>): Promise<void> {
  const response = await page.request.post("/api/e2e/stats-source", { data: stats });
  expect(response.status()).toBe(204);
}

async function chooseTelemetry(page: Page, kind: "off" | "bundled-grafana"): Promise<void> {
  const response = await page.request.put("/api/settings/telemetry", { data: { kind } });
  expect(response.ok()).toBe(true);
}

/**
 * The scripted Grafana's data: tokens and cost over two models, a Task's two runs (the first on
 * the own engine and on one no longer known), the windows.
 */
function grafanaHolding(task: Task): Record<string, unknown> {
  const spend = (hours: readonly number[], value: number) =>
    hours.map((hour) => ({ at: hoursAgo(hour), value }));
  return {
    usage: {
      tokens: [
        { name: "claude-sonnet-5-5", points: spend([2, 30, 80], 1_200_000) },
        { name: "claude-haiku-5-5", points: spend([3, 50], 400_000) },
      ],
      estimatedCostUsd: [
        { name: "claude-sonnet-5-5", points: spend([2, 30, 80], 9.5) },
        { name: "claude-haiku-5-5", points: spend([3, 50], 0.8) },
      ],
    },
    costliest: {
      tasks: [
        {
          taskId: task.id,
          tokens: 2_000_000,
          estimatedCostUsd: 12.4,
          runs: [
            {
              stageName: "Implement",
              stageRun: "1",
              engineId: OWN_ENGINE_ID,
              model: "claude-opus-5-5",
              firstAt: hoursAgo(30),
              tokens: 900_000,
              estimatedCostUsd: 5,
            },
            {
              stageName: "Implement",
              stageRun: "1",
              engineId: "e2e-stats-removed-engine",
              model: "claude-sonnet-5-5",
              firstAt: hoursAgo(29),
              tokens: 300_000,
              estimatedCostUsd: 2.1,
            },
            {
              stageName: "Implement",
              stageRun: "2",
              engineId: OWN_ENGINE_ID,
              model: "claude-sonnet-5-5",
              firstAt: hoursAgo(5),
              tokens: 800_000,
              estimatedCostUsd: 5.3,
            },
          ],
        },
      ],
      initiatives: [],
    },
    windows: [
      {
        engineId: OWN_ENGINE_ID,
        window: "five_hour",
        points: Array.from({ length: 48 }, (_, index) => ({
          at: hoursAgo(48 - index),
          value: (index % 10) * 9,
        })),
      },
      {
        engineId: OWN_ENGINE_ID,
        window: "seven_day",
        points: Array.from({ length: 48 }, (_, index) => ({
          at: hoursAgo(48 - index),
          value: 20 + index,
        })),
      },
    ],
  };
}

/** A Project on a new repository with one Task, for the scripted Grafana to name. */
async function projectWithTask(
  request: APIRequestContext,
  name: string,
  label: string,
  title: string,
): Promise<{ readonly repository: TemporaryRepository; readonly task: Task }> {
  const repository = await createTemporaryRepository();
  const newProject: NewProject = {
    name,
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
  };
  const added = await request.post("/api/projects", { data: newProject });
  expect(added.status(), await added.text()).toBe(201);
  const project = projectSchema.parse(await added.json());
  const created = await request.post("/api/tasks", {
    data: { title, projectId: project.id, priority: "normal" },
  });
  expect(created.status()).toBe(201);
  return { repository, task: taskSchema.parse(await created.json()) };
}

/** Waits until Stats' full stats answer in `state`. */
async function fullStatsAre(page: Page, state: string): Promise<void> {
  await expect
    .poll(async () => {
      const answer = await page.request.get("/api/stats/full");
      return ((await answer.json()) as { state: string }).state;
    })
    .toBe(state);
}

/** A row of the scripted Grafana's slowest External calls. */
function externalCall(
  service: string,
  operation: string,
  project: string | null,
  [count, failed, p95Ms, maxMs, totalMs]: readonly [number, number, number, number, number],
) {
  return { service, operation, project, count, failed, p95Ms, maxMs, totalMs };
}

test.describe("the full stats from the bundled Grafana", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

  let repository: TemporaryRepository;
  let task: Task;

  test.beforeAll(async ({ request }) => {
    ({ repository, task } = await projectWithTask(
      request,
      "Stats full",
      "SF",
      "Price the full stats",
    ));
  });

  test.afterAll(async ({ request }) => {
    await request.put("/api/settings/telemetry", { data: { kind: "off" } });
    await request.post("/api/e2e/stats-source", { data: {} });
    await repository.remove();
  });

  test(
    "shows the full stats once Grafana answers, by the range and split picked",
    { tag: "@smoke" },
    async ({ page }) => {
      // Eighteen screenshots of a page that other files' workers slow down.
      test.setTimeout(240_000);
      await scriptGrafana(page, grafanaHolding(task));
      await chooseTelemetry(page, "bundled-grafana");
      await fullStatsAre(page, "full");

      await page.goto("/stats");
      const usage = page.getByRole("region", {
        name: "Tokens and estimated cost over time",
        exact: true,
      });
      const costliest = page.getByRole("region", { name: "The most expensive", exact: true });
      const windows = page.getByRole("region", { name: "Usage windows over time", exact: true });
      for (const block of [usage, costliest, windows]) await expect(block).toBeVisible();
      await expect(
        page.getByText(
          "The full stats cover what The Office has sent Grafana since it started sending it.",
        ),
      ).toBeVisible();
      // Tokens per day and the top Tasks give way to their full versions.
      await expect(page.getByRole("region", { name: "Tokens per day", exact: true })).toHaveCount(
        0,
      );
      await expect(
        page.getByRole("region", { name: "Usage windows now", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("region", { name: "This week", exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: ESTIMATES, exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "The full stats", exact: true })).toHaveCount(
        0,
      );

      await expect(usage).toContainText(/estimated\s*·\s*7 days/);
      await expect(usage).toContainText("claude-sonnet-5-5");
      await expect(usage.getByRole("img")).toBeVisible();

      // The split asks Grafana again, and the range is kept in the address.
      const byRole = page.waitForRequest((request) => request.url().includes("split=role"));
      await usage
        .getByRole("group", { name: "Split by" })
        .getByRole("tab", { name: "Role", exact: true })
        .click();
      await byRole;
      const over30Days = page.waitForRequest((request) => request.url().includes("range=30d"));
      await page
        .getByRole("group", { name: "Range" })
        .getByRole("tab", { name: "30 d", exact: true })
        .click();
      await over30Days;
      await expect(page).toHaveURL(/\/stats\?range=30d$/);
      await expect(usage).toContainText(/estimated\s*·\s*30 days/);
      await usage.getByRole("button", { name: "Show as a table" }).click();
      await expect(usage.getByRole("table")).toBeVisible();
      await usage.getByRole("button", { name: "Show as a chart" }).click();

      // The Task's cost per Stage, its retry worded as one.
      const fold = costliest.getByRole("button", { name: "Cost per Stage: Price the full stats" });
      await fold.click();
      await expect(fold).toHaveAttribute("aria-expanded", "true");
      // Each try also says what it ran on, most cost first, by the engines' names; the Task has no
      // Stage run records here, so the names are the engines' now and nothing is a stand-in.
      await expect(
        costliest.getByText(
          "Run 1 · $7.10 · Opus 5.5 on Claude Code, Sonnet 5.5 on Removed engine",
          {
            exact: true,
          },
        ),
      ).toBeVisible();
      await expect(
        costliest.getByText("Run 2 · retry · $5.30 · Sonnet 5.5 on Claude Code", { exact: true }),
      ).toBeVisible();
      await expect(costliest).not.toContainText("Stand-in for");
      await expect(costliest).toContainText("Retries: $5.30, 43%");

      // The own engine's windows, and the lane of what ran on it: Office-wide, so other files'
      // Stage runs may be in it.
      await expect(windows.getByText("Office-wide", { exact: true })).toBeVisible();
      await expect(windows.getByText("What was running on Claude Code")).toBeVisible();
      await expect(windows.getByRole("img")).toBeVisible();
      await expect(
        windows
          .locator(".stats-lane-bar")
          .first()
          .or(windows.getByText("Nothing ran on Claude Code in the last 30 days.")),
      ).toBeVisible();

      await screenshotScenario(page, "stats-full");
      await screenshotScenario(page, "stats-full-costliest", { inView: costliest });
      await screenshotScenario(page, "stats-full-windows", { inView: windows });

      await costliest.getByRole("link", { name: "Price the full stats", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
    },
  );

  test(
    "a line chart's tooltip shows the values of the point hovered and follows the pointer",
    { tag: "@smoke" },
    async ({ page }) => {
      await scriptGrafana(page, grafanaHolding(task));
      await chooseTelemetry(page, "bundled-grafana");
      await fullStatsAre(page, "full");
      await page.goto("/stats");
      const windows = page.getByRole("region", { name: "Usage windows over time", exact: true });
      const plot = windows.locator(".stats-lines-plot").first();
      await plot.scrollIntoViewIfNeeded();
      const tooltip = page.getByRole("tooltip");

      /** The plot's box now: the regions above it may still grow as their answers come in. */
      const plotBox = async (): Promise<{
        x: number;
        y: number;
        width: number;
        height: number;
      }> => {
        const box = await plot.boundingBox();
        if (box === null) throw new Error("The Usage windows chart has no box.");
        return box;
      };

      /** Hovers the plot at `share` of its width, answering the tooltip's words and its centre. */
      const hoverAt = async (share: number): Promise<{ words: string; centre: number }> => {
        let pointerX = 0;
        // Measured again on each try, so a page still laying out doesn't leave the pointer off the plot.
        await expect(async () => {
          const box = await plotBox();
          pointerX = box.x + box.width * share;
          await page.mouse.move(pointerX, box.y + box.height / 2);
          await expect(tooltip).toBeVisible({ timeout: 1_000 });
        }).toPass();
        // The scripted points are an hour apart, so the nearest one is within a few pixels.
        await expect
          .poll(async () => {
            const shown = await tooltip.boundingBox();
            return shown === null ? Infinity : Math.abs(shown.x + shown.width / 2 - pointerX);
          })
          .toBeLessThan(12);
        const shown = await tooltip.boundingBox();
        return {
          words: await tooltip.innerText(),
          centre: (shown?.x ?? 0) + (shown?.width ?? 0) / 2,
        };
      };

      // The scripted windows cover the last 48 hours of the 7 days, at the plot's right.
      const earlier = await hoverAt(0.75);
      const later = await hoverAt(0.9);

      expect(earlier.words).toMatch(/%/);
      expect(later.words).not.toBe(earlier.words);
      expect(later.centre - earlier.centre).toBeGreaterThan((await plotBox()).width * 0.1);
    },
  );

  test(
    "lists the External calls of a longer range by operation and Project, with how many failed",
    { tag: "@smoke" },
    async ({ page }) => {
      const steps = Array.from({ length: 60 }, (_, index) => ({
        at: hoursAgo(6 - index / 12),
        failed: index % 20 === 7 ? 2 : 0,
        perMinute: 2 + (index % 7) * 0.4,
        p95Ms: index % 20 === 7 ? 281_000 : 1_800 + (index % 5) * 240,
      }));
      const pointsOf = (figure: "failed" | "perMinute" | "p95Ms") =>
        steps.map((step) => ({ at: step.at, value: step[figure] }));
      await scriptGrafana(page, {
        systemHealth: {
          "external-calls": {
            perMinute: pointsOf("perMinute"),
            p95Ms: pointsOf("p95Ms"),
            failed: pointsOf("failed"),
            total: 962,
            totalFailed: 6,
            totalP95Ms: 2_760,
            slowest: [
              externalCall("git", "fetch", "The Office", [612, 5, 2_900, 300_000, 2_140_000]),
              externalCall("GitHub", "read checks", "The Office", [240, 1, 620, 1_900, 98_000]),
              externalCall("git", "push", "Stats full", [18, 0, 3_100, 4_200, 41_000]),
              externalCall("Files space storage", "list folder", null, [80, 0, 210, 480, 9_600]),
              externalCall("ssh", "check connection", null, [12, 0, 340, 390, 3_100]),
            ],
          },
        },
      });
      await chooseTelemetry(page, "bundled-grafana");
      await fullStatsAre(page, "no-data");

      await page.goto("/stats/system-health?range=24h");
      const block = page.getByRole("region", { name: "External calls", exact: true });
      await expect(block).toContainText(
        /962\s*External calls in the last 24 hours · p95 2\.76 s · 6 failed/,
      );
      const rows = block.getByRole("table").getByRole("row");
      await expect(rows.nth(1)).toContainText("git fetch");
      await expect(rows.nth(1)).toContainText("The Office");
      await expect(rows.nth(4).getByRole("cell").first()).toHaveText("–");
      await block.getByRole("button", { name: "Sort by Max" }).click();
      await expect(rows.nth(2)).toContainText("git push");
      await block.getByRole("button", { name: "Sort by Total time" }).click();
      await screenshotScenario(page, "stats-external-calls", { inView: block });
    },
  );

  test(
    "says when Grafana can't be reached, with Try again, the basic stats staying",
    { tag: "@smoke" },
    async ({ page }) => {
      test.setTimeout(180_000);
      await scriptGrafana(page, {
        failure: { kind: "unreachable", problem: "No answer within 10 seconds." },
      });
      await page.goto("/stats");

      await expect(page.getByText(/^Couldn't reach Grafana at /)).toBeVisible();
      await expect(page.getByText("No answer within 10 seconds.")).toBeVisible();
      await expect(page.getByRole("region", { name: "Tokens per day", exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "This week", exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "The full stats", exact: true })).toHaveCount(
        0,
      );
      await screenshotScenario(page, "stats-unreachable");

      const again = page.waitForRequest((request) => request.url().includes("/api/stats/full"));
      await page.getByRole("button", { name: "Try again" }).click();
      await again;
      await expect(page.getByRole("link", { name: "Settings › Telemetry" })).toBeVisible();
    },
  );
});

const READ_ADDRESS = "https://grafana.example.com";

test.describe("the full stats from your own Grafana", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

  let repository: TemporaryRepository;
  let task: Task;

  test.beforeAll(async ({ request }) => {
    ({ repository, task } = await projectWithTask(
      request,
      "Stats own",
      "SO",
      "Price your own Grafana",
    ));
  });

  test.afterAll(async ({ request }) => {
    await request.put("/api/settings/telemetry", { data: { kind: "off" } });
    await request.post("/api/e2e/stats-source", { data: {} });
    await repository.remove();
  });

  test(
    "gives Settings › Telemetry a read address and token, tests and saves them, and Stats shows the full stats",
    { tag: "@smoke" },
    async ({ page }) => {
      // Six screenshots of a page that other files' workers slow down.
      test.setTimeout(240_000);
      await chooseTelemetry(page, "off");
      await scriptGrafana(page, grafanaHolding(task));
      await page.goto("/settings/telemetry");
      const card = page.getByRole("form", { name: "Telemetry" });
      await card.getByRole("radio", { name: "Your own endpoint, over OTLP/HTTP" }).check();
      await card.getByLabel("Endpoint URL").fill("https://otlp.example.com");

      const stats = card.getByRole("group", { name: "Stats", exact: true });
      await expect(stats).toBeVisible();
      const testButton = stats.getByRole("button", { name: "Test", exact: true });
      await expect(testButton).toBeDisabled();
      await expect(testButton).toHaveAttribute(
        "title",
        "Give the Grafana read address to test it.",
      );
      await stats.getByLabel("Grafana read address").fill(READ_ADDRESS);
      await stats.getByLabel("Read token", { exact: true }).fill("glsa_e2e-read-token");
      await expect(card).toContainText(
        "Stats' read address and token apply as soon as they're saved.",
      );

      await testButton.click();
      await expect(stats.getByText(`Grafana answered at ${READ_ADDRESS}.`)).toBeVisible();
      await expect(stats.getByText("Found Prometheus “Prometheus” and Loki “Loki”.")).toBeVisible();
      await screenshotScenario(page, "telemetry-own-grafana", { inView: stats });

      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/settings/telemetry") &&
          response.request().method() === "PUT",
      );
      await card.getByRole("button", { name: "Save", exact: true }).click();
      expect((await saved).ok()).toBe(true);
      // The token never comes back: its field shows it saved.
      await expect(stats.getByLabel("Read token", { exact: true })).toHaveAttribute(
        "placeholder",
        "Saved",
      );
      await expect(stats.getByLabel("Read token", { exact: true })).toHaveValue("");
      await expect(stats.getByLabel("Grafana read address")).toHaveValue(READ_ADDRESS);
      await expect(stats.getByRole("button", { name: "Remove", exact: true })).toBeVisible();

      // The read address applies at once, with no restart.
      await fullStatsAre(page, "full");
      await page.goto("/stats");
      const usage = page.getByRole("region", {
        name: "Tokens and estimated cost over time",
        exact: true,
      });
      await expect(usage).toBeVisible();
      await expect(usage).toContainText("claude-sonnet-5-5");
      await expect(
        page.getByRole("region", { name: "The most expensive", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("region", { name: "The full stats", exact: true })).toHaveCount(
        0,
      );
    },
  );

  test(
    "says when your Grafana refuses the read token, leading to Settings › Telemetry",
    { tag: "@smoke" },
    async ({ page }) => {
      await scriptGrafana(page, { failure: { kind: "rejected" } });
      await fullStatsAre(page, "rejected");
      await page.goto("/stats");

      await expect(page.getByText("Grafana refused the read token")).toBeVisible();
      await expect(
        page.getByText(`Grafana at ${READ_ADDRESS} answered 401.`, { exact: false }),
      ).toBeVisible();
      await expect(page.getByRole("region", { name: "Tokens per day", exact: true })).toBeVisible();

      await page.getByRole("link", { name: "Settings › Telemetry" }).click();
      await expect(page).toHaveURL(/\/settings\/telemetry$/);
      await expect(
        page.getByRole("group", { name: "Stats", exact: true }).getByLabel("Grafana read address"),
      ).toHaveValue(READ_ADDRESS);
    },
  );
});
