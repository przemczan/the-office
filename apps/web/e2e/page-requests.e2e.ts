import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import {
  EVENTS_PATH,
  projectSchema,
  taskSchema,
  type Project,
  type Task,
} from "@the-office/contracts";
import { queryOfficeDatabase } from "./office-database.ts";
import { seedInitiative } from "./seeded-initiative.ts";
import { createTemporaryRepository } from "./temporary-repository.ts";

// How many requests one load of a page sends (docs/design/page-speed.md, "How a regression is
// noticed"): a part that asks once per Task, or reads again what the page has read, goes over its
// page's limit. No test opens an engine session.

type LimitedPage = "Now" | "Work board" | "Task" | "Initiative" | "Project";

/**
 * The most /api requests one load may send: the most seen over repeated runs, alone and beside
 * other files, and one more. It varies by a few, as a part that mounts after a list has arrived
 * reads the list again, and one that mounts before doesn't. Only lower them.
 */
const MOST_REQUESTS: Readonly<Record<LimitedPage, number>> = {
  Now: 32,
  "Work board": 37,
  Task: 60,
  Initiative: 47,
  Project: 47,
};

/** The requests a page may not cancel, as one does to send it again when its parts mount anew. */
const NEVER_CANCELLED: Readonly<Record<LimitedPage, RegExp>> = {
  Now: /readiness/,
  // Not every one: the cards' /api/usage-estimates is now and then cancelled as they mount anew.
  "Work board": /readiness/,
  Task: /readiness/,
  Initiative: /readiness/,
  Project: /./,
};

/**
 * How many Tasks the Initiative has, and how many are in none: the board folds an Initiative's into
 * one block, so only the others are a card each. More than a limit's headroom, so a request per
 * Task goes over it.
 */
const TASKS = 10;

/** A page has loaded once it has sent no request for this long. */
const QUIET_MS = 700;

interface PageLoad {
  /** Every /api request sent, cancelled ones included, as "GET /api/tasks". */
  readonly sent: readonly string[];
  /** Those the page cancelled. */
  readonly cancelled: readonly string[];
}

test(
  "a load of Now, the Work board, a Task, an Initiative and a Project sends no more requests than its limit",
  { tag: "@smoke" },
  async ({ page }) => {
    await withoutOthersEvents(page);
    const repository = await createTemporaryRepository();
    const name = `Request limits ${Date.now()}`;
    const project = await addedProject(page, name, repository.path);
    const initiativeId = await seedInitiative(page, name, {
      state: "shaping",
      createdAt: new Date().toISOString(),
    });
    const loose: Task[] = [];
    try {
      const planned: Task[] = [];
      for (let number = 1; number <= TASKS; number += 1) {
        const inInitiative = `/api/initiatives/${initiativeId}/tasks` as const;
        planned.push(await addedTask(page, inInitiative, project, `${name}, planned ${number}`));
        loose.push(await addedTask(page, "/api/tasks", project, `${name}, loose ${number}`));
      }
      const [firstPlanned] = planned;
      const [firstLoose] = loose;
      if (!firstPlanned || !firstLoose) throw new Error("No Task was added.");
      // The checklist before Ready is asked for in Backlog and in Planning: half the Tasks in each.
      await queryOfficeDatabase(`update tasks set state = 'planning' where id = any($1)`, [
        [...planned.slice(0, TASKS / 2), ...loose.slice(0, TASKS / 2)].map(({ id }) => id),
      ]);

      const heading = (title: string): Locator =>
        page.getByRole("heading", { level: 1, name: title, exact: true });
      await expectFewRequests(page, "Now", "/now", page.getByRole("heading", { level: 1 }));
      const card = page.getByRole("article", { name: firstLoose.title, exact: true });
      await expectFewRequests(page, "Work board", "/work", card);
      await expectFewRequests(
        page,
        "Task",
        `/tasks/${firstPlanned.id}`,
        heading(firstPlanned.title),
      );
      const initiative = `/work/initiatives/${initiativeId}`;
      await expectFewRequests(page, "Initiative", initiative, heading(name));
      await expectFewRequests(page, "Project", `/projects/${project.id}`, heading(name));
    } finally {
      const dropped = await page.request.post(`/api/initiatives/${initiativeId}/drop`);
      expect.soft(dropped.status()).toBe(200);
      for (const { id } of loose) {
        expect.soft((await page.request.post(`/api/tasks/${id}/drop`)).status()).toBe(200);
      }
      await repository.remove();
    }
  },
);

/**
 * Keeps every event from the page, which still subscribes to them: the files running beside this
 * one change the same Office, and each event makes the page read again.
 */
async function withoutOthersEvents(page: Page): Promise<void> {
  await page.routeWebSocket(
    (url) => url.pathname === EVENTS_PATH,
    (socket) => {
      const service = socket.connectToServer();
      service.onMessage((message) => {
        const { type } = JSON.parse(message.toString()) as { readonly type: string };
        if (type !== "event") socket.send(message);
      });
    },
  );
}

/** Opens the page once to warm it up, then expects its next load to be within its limit. */
async function expectFewRequests(
  page: Page,
  limited: LimitedPage,
  address: string,
  shown: Locator,
): Promise<void> {
  await test.step(limited, async () => {
    await page.goto(address);
    await expect(shown).toBeVisible();
    const loaded = await loadedAgain(page, address, shown);
    const problems = problemsOf(limited, loaded);
    expect.soft(problems.join("\n"), `requests of one load of ${limited}`).toBe("");
  });
}

async function loadedAgain(page: Page, address: string, shown: Locator): Promise<PageLoad> {
  const sent: string[] = [];
  const cancelled: string[] = [];
  let lastSentAt = Date.now();
  const onSent = (request: Request): void => {
    if (!isApiRequest(request)) return;
    sent.push(addressOf(request));
    lastSentAt = Date.now();
  };
  const onFailed = (request: Request): void => {
    if (isApiRequest(request) && request.failure()?.errorText === "net::ERR_ABORTED") {
      cancelled.push(addressOf(request));
    }
  };
  // Only once the old page is gone, as leaving it cancels its own requests.
  await page.goto("about:blank");
  page.on("request", onSent);
  page.on("requestfailed", onFailed);
  try {
    await page.goto(address);
    await expect(shown).toBeVisible();
    await expect
      .poll(() => Date.now() - lastSentAt, { intervals: [100] })
      .toBeGreaterThan(QUIET_MS);
  } finally {
    page.off("request", onSent);
    page.off("requestfailed", onFailed);
  }
  return { sent, cancelled };
}

function isApiRequest(request: Request): boolean {
  return new URL(request.url()).pathname.startsWith("/api/");
}

function addressOf(request: Request): string {
  const { pathname, search } = new URL(request.url());
  return `${request.method()} ${pathname}${search}`;
}

function problemsOf(limited: LimitedPage, load: PageLoad): readonly string[] {
  const most = MOST_REQUESTS[limited];
  const problems: string[] = [];
  if (load.sent.length > most) problems.push(`${load.sent.length} requests, at most ${most}`);
  const cancelled = load.cancelled.filter((address) => NEVER_CANCELLED[limited].test(address));
  if (cancelled.length > 0) problems.push(`cancelled: ${cancelled.join(", ")}`);
  return problems.length > 0 ? [...problems, listed(load)] : [];
}

function times(addresses: readonly string[], address: string): number {
  return addresses.filter((other) => other === address).length;
}

/** The requests, one line per address, the most often sent first. */
function listed({ sent, cancelled }: PageLoad): string {
  return [...new Set(sent)]
    .toSorted((one, other) => times(sent, other) - times(sent, one) || one.localeCompare(other))
    .map((address) => {
      const aborted = times(cancelled, address);
      return `${times(sent, address)}x ${address}${aborted > 0 ? ` (${aborted} cancelled)` : ""}`;
    })
    .join("\n");
}

async function addedProject(page: Page, name: string, path: string): Promise<Project> {
  const response = await page.request.post("/api/projects", {
    data: {
      name,
      path,
      baseBranch: "main",
      mark: { label: "RL", colour: "teal" },
      installCommand: "npm ci",
      commands: [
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

async function addedTask(
  page: Page,
  address: "/api/tasks" | `/api/initiatives/${string}/tasks`,
  project: Project,
  title: string,
): Promise<Task> {
  const response = await page.request.post(address, {
    // Only an Initiative's Task reads blockedBy.
    data: { title, projectId: project.id, priority: "normal", blockedBy: [] },
  });
  expect(response.status()).toBe(201);
  return taskSchema.parse(await response.json());
}
