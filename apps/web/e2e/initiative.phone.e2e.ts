import { expect, test, type Locator, type Page } from "@playwright/test";
import { projectSchema, taskSchema, type NewProject, type Project } from "@the-office/contracts";
import { queryOfficeDatabase } from "./office-database.ts";
import { seedInitiative } from "./seeded-initiative.ts";
import { screenshotScenario } from "./task-screenshots.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// The Initiative page at 390x844 (the `phone` project): the Tasks as a list in the order they can
// start, each saying what it waits for; the head and every fold fit; Add a Task's window and the
// conversation fill the screen and close with Back. No test opens an engine session.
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
  const newProject: NewProject = {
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
  };
  const response = await page.request.post("/api/projects", { data: newProject });
  expect(response.status()).toBe(201);
  return projectSchema.parse(await response.json());
}

/** A shaping Initiative of the Project's Tasks, `waitsFor` naming earlier ones by index. */
async function initiativeOf(
  page: Page,
  project: Project,
  name: string,
  plans: readonly { readonly title: string; readonly waitsFor?: readonly number[] }[],
): Promise<string> {
  const initiativeId = await seedInitiative(page, name, {
    state: "shaping",
    createdAt: new Date().toISOString(),
  });
  const ids: string[] = [];
  for (const { title, waitsFor = [] } of plans) {
    const added = await page.request.post(`/api/initiatives/${initiativeId}/tasks`, {
      data: {
        title,
        projectId: project.id,
        priority: "normal",
        blockedBy: waitsFor.map((index) => ids[index]),
      },
    });
    expect(added.status()).toBe(201);
    ids.push(taskSchema.parse(await added.json()).id);
  }
  return initiativeId;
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

async function sizeOf(locator: Locator): Promise<[number, number]> {
  const box = await locator.boundingBox();
  return [Math.round(box?.width ?? 0), Math.round(box?.height ?? 0)];
}

/** A Thread of the CTO's on the Initiative, as a shaping session would have started it. */
async function seedInitiativeThread(initiativeId: string, title: string): Promise<void> {
  await queryOfficeDatabase(
    `insert into threads (id, home_kind, home_id, role_key, title, state, tokens, started_at)
     values ($1, 'initiative', $2, 'cto', $3, 'waiting', $4, now())`,
    [
      crypto.randomUUID(),
      initiativeId,
      title,
      { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
    ],
  );
}

test(
  "the Initiative's Tasks are a list in the order they can start, each saying what it waits for",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addedProject(page, "Phone initiative", "PI");
    const initiativeId = await initiativeOf(page, project, `Phone list ${Date.now()}`, [
      { title: "Quartz schema" },
      { title: "Basalt endpoint", waitsFor: [0] },
      { title: "Granite screen", waitsFor: [1] },
      { title: "Marble docs" },
    ]);

    await page.goto(`/work/initiatives/${initiativeId}`);

    const list = page.getByRole("group", { name: "Tasks in the order they can start" });
    await expect(list).toBeVisible();
    await expect(page.getByRole("group", { name: "Task graph" })).toHaveCount(0);
    await expect(list.getByRole("link")).toHaveCount(4);
    // Depth first: the Tasks waiting for nothing, then the ones waiting for them.
    await expect(list.locator(".task-list-title")).toHaveText([
      /Quartz schema/,
      /Marble docs/,
      /Basalt endpoint/,
      /Granite screen/,
    ]);
    await expect(list.locator(".task-list-waits")).toHaveText([
      "Waits for nothing",
      "Waits for nothing",
      "Waits for “Quartz schema”",
      "Waits for “Basalt endpoint”",
    ]);
    await expectNoSidewaysScroll(page);
  },
);

test("Add a Task's window fills the screen, and Back closes it on the same page", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone initiative window", "PW");
  const initiativeId = await initiativeOf(page, project, `Phone window ${Date.now()}`, [
    { title: "Onyx schema" },
  ]);
  await page.goto(`/work/initiatives/${initiativeId}`);

  await page.getByRole("button", { name: "Add a Task", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  expect(box?.width).toBeGreaterThanOrEqual((viewport?.width ?? 0) - 1);
  expect(box?.height).toBeGreaterThanOrEqual((viewport?.height ?? 0) * 0.9);

  await page.goBack();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/work/initiatives/${initiativeId}$`));
});

test("the head and every fold fit the phone, with fold heads and side buttons a touch target high", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone initiative folds", "PF");
  const initiativeId = await initiativeOf(
    page,
    project,
    `Phone folds ${Date.now()}: an Initiative whose name is far too long for one line of a phone`,
    [
      { title: "Cobalt schema" },
      { title: "Cobalt endpoint", waitsFor: [0] },
      { title: "Cobalt screen", waitsFor: [1] },
      { title: "Cobalt docs" },
      { title: "Cobalt migration", waitsFor: [0] },
      { title: "Cobalt release notes", waitsFor: [2, 3] },
    ],
  );
  await page.goto(`/work/initiatives/${initiativeId}`);

  const list = page.getByRole("group", { name: "Tasks in the order they can start" });
  await expect(list.getByRole("link")).toHaveCount(4);
  await page.getByRole("button", { name: "Show 2 more" }).click();
  await expect(list.getByRole("link")).toHaveCount(6);

  const heads = await page.locator(".record-fold-head").all();
  for (const head of heads) {
    if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
    await expect(head).toHaveAttribute("aria-expanded", "true");
  }
  for (const head of heads) {
    expect((await head.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  const sideButtons = await page.locator(".record-fold-side button").all();
  expect(sideButtons.length).toBeGreaterThan(0);
  for (const button of sideButtons) {
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  // A fold hides what sticks out of it, so each one's body is checked for room as well.
  for (const body of await page.locator(".record-fold-body:not([hidden])").all()) {
    const cut = await body.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(cut).toBe(0);
  }
  await expectNoSidewaysScroll(page);

  await screenshotScenario(page, "initiative-page-phone", { inView: page.locator(".task-head") });
});

test("the conversation opens full screen from its button and from the address, and closes with Back", async ({
  page,
}) => {
  const project = await addedProject(page, "Phone initiative conversation", "PC");
  const initiativeId = await initiativeOf(page, project, `Phone conversation ${Date.now()}`, [
    { title: "Jasper schema" },
  ]);
  await seedInitiativeThread(initiativeId, "Shaping the outcome");
  await seedInitiativeThread(initiativeId, "Shaping the Tasks");
  await page.goto(`/work/initiatives/${initiativeId}`);

  const drawer = page.getByRole("complementary", { name: "Conversation" });
  await page.getByRole("button", { name: /^Conversation/ }).click();
  await expect(drawer).toBeVisible();
  await expect.poll(() => sizeOf(drawer)).toEqual([390, 844]);
  // On touch a chapter's rename shows without hover.
  await expect(drawer.locator(".chapter-head .thread-rename").first()).toHaveCSS("opacity", "1");

  await page.goBack();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/work/initiatives/${initiativeId}$`));

  await page.goto(`/work/initiatives/${initiativeId}?initiativeThread=cto`);
  await expect(drawer).toBeVisible();
  await expect.poll(() => sizeOf(drawer)).toEqual([390, 844]);

  // The drawer's own history entry goes; the address still names the tab it showed.
  await page.goBack();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(
    new RegExp(`/work/initiatives/${initiativeId}\\?initiativeThread=cto$`),
  );
});
