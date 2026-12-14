import { expect, test, type Locator, type Page } from "@playwright/test";
import { ideaSchema, projectSchema, type NewProject, type Project } from "@the-office/contracts";
import { seedInitiative } from "./seeded-initiative.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// Work › Roadmaps (docs/spec/screens/roadmaps.md): a Roadmap made in its window, its items drawn
// in the order they can be done with their marks, an item's menu, and Archive and Restore. Ideas are captured and
// Initiatives seeded through the API, never shaped, so no test here opens a session.

let repository: TemporaryRepository;

test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

async function addedProject(page: Page, name: string, label: string): Promise<Project> {
  const newProject: NewProject = {
    name: `${name} ${crypto.randomUUID().slice(0, 8)}`,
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
  };
  const response = await page.request.post("/api/projects", { data: newProject });
  expect(response.status(), await response.text()).toBe(201);
  return projectSchema.parse(await response.json());
}

/** A new Idea in the Project, captured through the API; gives its id. */
async function capturedIdea(page: Page, title: string, projectId: string): Promise<string> {
  const response = await page.request.post("/api/ideas", {
    data: { title, notes: "", projectId },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ideaSchema.parse(await response.json()).id;
}

/** A word no other test's records hold, so a search finds only this test's. */
function aWordOfItsOwn(): string {
  return `w${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function diagramOf(page: Page): Locator {
  return page.getByRole("group", { name: "Roadmap diagram" });
}

/** An item's node in the Diagram, by its link's name. */
function nodeOf(page: Page, name: string): Locator {
  return diagramOf(page)
    .locator(".roadmap-node")
    .filter({ has: page.getByRole("link", { name }) });
}

/** Add an item: finds the record by its name in the window and adds it. */
async function addItem(page: Page, roadmap: string, name: string): Promise<void> {
  await page.getByRole("button", { name: "Add an item", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: `Add to ${roadmap}` });
  await dialog.getByRole("textbox", { name: "Idea or Initiative" }).fill(name);
  // Its checkbox is named by the whole row, Project chip included: the name is pressed. The
  // Initiatives come before the Ideas, and a seeded Initiative's own Idea holds the same name.
  await dialog
    .getByRole("group", { name: "Ideas and Initiatives" })
    .getByText(name, { exact: true })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(`${name} is in the Roadmap ${roadmap}.`)).toBeVisible();
  await expect(dialog).toBeHidden();
}

test(
  "a Roadmap made in its window lists its items in the order they can be done, then is archived and restored",
  { tag: "@smoke" },
  async ({ page }) => {
    const word = aWordOfItsOwn();
    const project = await addedProject(page, "Roadmaps", "RM");
    const accounts = `Accounts ${word}`;
    const sync = `Sync ${word}`;
    const exportIdea = `Export ${word}`;
    const accountsId = await seedInitiative(page, accounts, {
      state: "active",
      createdAt: new Date().toISOString(),
    });
    const syncId = await capturedIdea(page, sync, project.id);
    await capturedIdea(page, exportIdea, project.id);
    const waited = await page.request.post("/api/waits", {
      data: { waitingId: syncId, waitsForId: accountsId },
    });
    expect(waited.status(), await waited.text()).toBe(200);

    const roadmap = `NotHomeAlone ${word}`;
    await page.goto("/work/roadmaps");
    await expect(
      page.getByText("A plan of Ideas and Initiatives, in the order they can be done."),
    ).toBeVisible();
    await page.getByRole("button", { name: "New Roadmap", exact: true }).click();
    const newRoadmap = page.getByRole("dialog", { name: "New Roadmap" });
    const create = newRoadmap.getByRole("button", { name: "Create", exact: true });
    await newRoadmap.getByLabel("Name").fill(roadmap);
    await expect(create).toBeDisabled();
    await newRoadmap.getByLabel("Goal").fill("A family can use it daily");
    // Other tests' Projects may be in the Office, so the filter's "all" chooses none first.
    await newRoadmap
      .getByRole("group", { name: "Projects" })
      .getByRole("checkbox", { name: project.name, exact: true })
      .check();
    await expect(create).toBeEnabled();
    await create.click();

    await expect(page.getByText(`Roadmap created: ${roadmap}.`)).toBeVisible();
    await expect(page).toHaveURL(/\/work\/roadmaps\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: roadmap, level: 2 })).toBeVisible();
    await expect(page.getByText("No item yet")).toBeVisible();

    // Sync is added first, yet stands after Accounts, which it waits for.
    await addItem(page, roadmap, sync);
    await addItem(page, roadmap, accounts);
    await addItem(page, roadmap, exportIdea);

    // The Diagram draws each item as a link, Sync after Accounts, which it waits for.
    const diagram = diagramOf(page);
    await expect(diagram.getByRole("link")).toHaveCount(3);
    await expect(page.getByRole("tab", { name: "Diagram" })).toHaveCount(0);
    const accountsNode = nodeOf(page, accounts);
    const syncNode = nodeOf(page, sync);
    const exportNode = nodeOf(page, exportIdea);
    await expect(accountsNode.getByRole("link")).toHaveAttribute(
      "href",
      `/work/initiatives/${accountsId}`,
    );
    await expect(syncNode.getByRole("link")).toHaveAttribute("href", `/work/ideas?idea=${syncId}`);
    await expect(accountsNode).toContainText("Active");
    await expect(syncNode).toContainText("Waiting");
    await expect(exportNode).toContainText("Ready to shape");
    const accountsBox = await accountsNode.boundingBox();
    const syncBox = await syncNode.boundingBox();
    expect(accountsBox?.x ?? 0).toBeLessThan(syncBox?.x ?? 0);
    await expect(page.getByText("must be Done or Dropped first")).toBeVisible();
    await expect(page.getByText("0 of 3 done")).toBeVisible();

    // A new Idea's menu carries the Ideas page's actions; an Initiative's doesn't.
    const shape = { name: "Shape into a Feature Task", exact: true };
    await exportNode.getByRole("button", { name: `More for ${exportIdea}`, exact: true }).click();
    await expect(page.getByRole("menuitem", shape)).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Remove from the Roadmap" })).toBeVisible();
    await page.keyboard.press("Escape");
    await accountsNode.getByRole("button", { name: `More for ${accounts}`, exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Remove from the Roadmap" })).toBeVisible();
    await expect(page.getByRole("menuitem", shape)).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: `More for ${roadmap}` }).click();
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page.getByText(`${roadmap} is archived.`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Restore", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(diagram.getByRole("button")).toHaveCount(0);

    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(page.getByText(`${roadmap} is back among the Roadmaps.`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();

    await page.goto("/work/roadmaps");
    const row = page.getByRole("article", { name: roadmap, exact: true });
    await expect(row).toContainText("A family can use it daily");
    await expect(row).toContainText("0 of 3 done");
    await expect(row).toContainText("1 ready to shape · 1 waiting");
  },
);

test("an item is removed from its Roadmap once confirmed, and an Idea's card adds it to one", async ({
  page,
}) => {
  const word = aWordOfItsOwn();
  const project = await addedProject(page, "Roadmap items", "RI");
  const idea = `Battery level ${word}`;
  const ideaId = await capturedIdea(page, idea, project.id);
  const roadmap = `Plan ${word}`;
  const made = await page.request.post("/api/roadmaps", {
    data: { name: roadmap, goal: "Ship it", projectIds: [project.id] },
  });
  expect(made.status(), await made.text()).toBe(201);

  await page.goto(`/work/ideas?idea=${ideaId}`);
  const card = page.getByRole("article", { name: idea, exact: true });
  await card.getByRole("button", { name: `More for ${idea}` }).click();
  await page.getByRole("button", { name: "Add to a Roadmap…" }).click();
  const dialog = page.getByRole("dialog", { name: `Add ${idea} to a Roadmap` });
  await dialog.getByLabel("Roadmap").selectOption({ label: roadmap });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(`${idea} is in the Roadmap ${roadmap}.`)).toBeVisible();
  await card.getByRole("link", { name: `Roadmap ${roadmap}` }).click();

  await expect(page.getByRole("heading", { name: roadmap, level: 2 })).toBeVisible();
  await page.getByRole("button", { name: `More for ${idea}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Remove from the Roadmap" }).click();
  const removal = page.getByRole("dialog", { name: `Remove ${idea} from the Roadmap?` });
  await expect(removal).toContainText(
    `${idea} stays as it is; only ${roadmap} no longer lists it.`,
  );
  await removal.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText(`${idea} is no longer in the Roadmap ${roadmap}.`)).toBeVisible();
  await expect(page.getByText("Nothing in this Roadmap yet.")).toBeVisible();
});
