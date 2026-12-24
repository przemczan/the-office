import { expect, test, type Locator, type Page } from "@playwright/test";
import { projectSchema, roleSchema, serverSchema, type Project } from "@the-office/contracts";
import { E2E_USER } from "./e2e-user.ts";
import { addLocalDiskFilesSpace } from "./files-space.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// Projects, People, Settings and Account at 390x844 (the `phone` project): the list first, then
// the open item on its own page with Back in the top bar; tables stacked into labelled rows, or in
// a box of their own with the first column kept in view; and inputs of 16 pixels.
test.use({ colorScheme: "light" });

let repository: TemporaryRepository;

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

const tabBar = (page: Page) => page.getByRole("navigation", { name: "Tab bar" });
const more = (page: Page) => tabBar(page).getByRole("button", { name: "More", exact: true });
const sheet = (page: Page) => page.getByRole("dialog", { name: E2E_USER.name });
const back = (page: Page, to: string) =>
  page.locator("header.shell-top").getByRole("link", { name: `Back to ${to}`, exact: true });

async function openFromMore(page: Page, name: string): Promise<void> {
  await more(page).click();
  await sheet(page).getByRole("link", { name, exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
}

async function addedProject(page: Page): Promise<Project> {
  // A retry's Project is its own: the first try's, of the same name, stays in the list.
  const { retry } = test.info();
  const response = await page.request.post("/api/projects", {
    data: {
      name: retry === 0 ? "Phone settings" : `Phone settings (try ${retry + 1})`,
      path: repository.path,
      baseBranch: "main",
      mark: { label: "PS", colour: "teal" },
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

/** Whether the page, the one thing that scrolls, has nothing to scroll sideways. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>(".shell-main");
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      main: main ? main.scrollWidth - main.clientWidth : 0,
    };
  });
  expect(overflow).toEqual({ page: 0, main: 0 });
}

async function heightOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("Not drawn");
  return box.height;
}

test.describe("Projects", () => {
  test("a Project opens alone with Back to Projects, and Back returns to the list @smoke", async ({
    page,
  }) => {
    const project = await addedProject(page);
    await page.goto("/now");

    await openFromMore(page, "Projects");
    await page
      .getByRole("navigation", { name: "Projects" })
      .getByRole("link", { name: project.name })
      .click();

    await expect(page).toHaveURL(new RegExp(`/projects/${project.id}`));
    await expect(page.getByRole("navigation", { name: "Projects" })).toBeHidden();
    await expect(page.getByText("‹ All Projects")).toBeHidden();
    await back(page, "Projects").click();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(page.getByRole("navigation", { name: "Projects" })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});

test.describe("People", () => {
  test("a person opens with Back to People, the head's actions full width, and Back returns", async ({
    page,
  }) => {
    await page.goto("/now");
    await openFromMore(page, "People");

    await page
      .locator(".person-tile", { hasText: "Built in" })
      .getByRole("link", { name: "Sam", exact: true })
      .click();

    await expect(page).toHaveURL(/\/people\/caretaker$/);
    await expect(back(page, "People")).toBeVisible();
    await expect(page.getByRole("button", { name: "Open the chat" })).toBeVisible();
    expect(
      await heightOf(page.getByRole("button", { name: "Open the chat" })),
    ).toBeGreaterThanOrEqual(44);
    await expectNoSidewaysScroll(page);
    await back(page, "People").click();
    await expect(page).toHaveURL(/\/people$/);
  });

  test("a hired person's Let go is under More, and the head's buttons share its row", async ({
    page,
  }) => {
    const { retry } = test.info();
    const name = retry === 0 ? "Pia" : `Pia${retry + 1}`;
    const { card: developer } = roleSchema.parse(
      await (await page.request.get("/api/roles/developer")).json(),
    );
    const hired = await page.request.post("/api/roles", {
      data: {
        card: {
          ...developer,
          name,
          title: `Phone Tester ${retry + 1}`,
          skills: [],
          capabilities: { ...developer.capabilities, chat: true },
        },
      },
    });
    expect(hired.status()).toBe(201);
    const { key } = roleSchema.parse(await hired.json());

    await page.goto(`/people/${key}`);

    const head = page.locator(".person-head-actions");
    const headWidth = (await head.boundingBox())?.width ?? 0;
    const chat = head.getByRole("button", { name: "Open the chat" });
    const edit = head.getByRole("button", { name: "Edit Role" });
    const moreFor = head.getByRole("button", { name: `More for ${name}` });
    await expect(head.getByRole("button", { name: "Let go", exact: true })).toHaveCount(0);
    expect(await heightOf(moreFor)).toBeGreaterThanOrEqual(44);
    const [chatBox, editBox, moreBox] = await Promise.all(
      [chat, edit, moreFor].map((each) => each.boundingBox()),
    );
    // The three fill one row: from the chat's left edge to More's right edge.
    expect(chatBox?.y).toBe(editBox?.y);
    expect((moreBox?.x ?? 0) + (moreBox?.width ?? 0) - (chatBox?.x ?? 0)).toBeGreaterThanOrEqual(
      headWidth - 1,
    );

    await moreFor.click();
    await page
      .getByRole("dialog", { name: `More for ${name}` })
      .getByRole("button", { name: "Let go" })
      .click();
    const letGo = page.getByRole("dialog").filter({ hasText: `Let ${name} go?` });
    await letGo.getByRole("button", { name: `Let ${name} go` }).click();
    await expect(page.getByText(`${name} was let go`, { exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test("a person's Work tab sits in a box of its own, its first cell held in view", async ({
    page,
  }) => {
    await page.goto("/people/caretaker/work");

    const box = page.locator(".data-table-box");
    await expect(box).toBeVisible();
    await expect(box.locator("th").first()).toHaveCSS("position", "sticky");
    await expect(box.locator("td").first()).toHaveCSS("position", "sticky");
    await expectNoSidewaysScroll(page);
  });
});

test.describe("Settings", () => {
  test("/settings shows its menu alone, Duties opens alone and Back returns @smoke", async ({
    page,
  }) => {
    await page.goto("/settings");

    const menu = page.getByRole("navigation", { name: "Settings" });
    await expect(page).toHaveURL(/\/settings$/);
    await expect(menu).toBeVisible();
    for (const row of await menu.getByRole("link").all()) {
      expect(await heightOf(row)).toBeGreaterThanOrEqual(48);
      await expect(row.locator(".section-menu-chevron")).toBeVisible();
    }
    await expect(page.locator(".section-body")).toBeHidden();

    await menu.getByRole("link", { name: "Duties" }).click();

    await expect(page).toHaveURL(/\/settings\/duties$/);
    await expect(menu).toBeHidden();
    await expect(back(page, "Settings")).toBeVisible();
    await expect(page.locator("header.shell-top h1")).toHaveText("Duties");
    await expectNoSidewaysScroll(page);
    await back(page, "Settings").click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(menu).toBeVisible();
  });

  test("Duties' selects are as wide as their rows", async ({ page }) => {
    await page.goto("/settings/duties");

    const rows = page.locator(".duty-row");
    await expect(rows.first()).toBeVisible();
    for (const row of await rows.all()) {
      const rowBox = await row.boundingBox();
      const selectBox = await row.getByRole("combobox").boundingBox();
      expect(rowBox).not.toBeNull();
      expect(selectBox?.width).toBeGreaterThanOrEqual((rowBox?.width ?? 0) - 1);
    }
  });

  test("Files spaces lists them alone in rows 48 high, opens one alone, and All Files spaces returns", async ({
    page,
  }) => {
    const { filesSpace } = await addLocalDiskFilesSpace(
      page.request,
      `Phone shelf ${crypto.randomUUID().slice(0, 8)}`,
    );
    await page.goto("/settings/files-spaces");

    const list = page.getByRole("navigation", { name: "Files spaces", exact: true });
    const row = list.getByRole("link", { name: filesSpace.name });
    await expect(row).toBeVisible();
    expect(await heightOf(row)).toBeGreaterThanOrEqual(48);
    await expect(page.locator(".library-detail")).toBeHidden();
    await expectNoSidewaysScroll(page);

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/settings/files-spaces/${filesSpace.id}$`));
    await expect(list).toBeHidden();
    await expect(
      page.getByRole("heading", { level: 2, name: filesSpace.name, exact: true }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.getByRole("link", { name: "All Files spaces" }).click();
    await expect(page).toHaveURL(/\/settings\/files-spaces$/);
    await expect(list).toBeVisible();
  });

  test("a Server's host key to confirm has buttons 44 high", async ({ page }) => {
    const added = await page.request.post("/api/servers", {
      data: {
        name: `phone-server-${crypto.randomUUID().slice(0, 8)}`,
        address: "phone-server.lan",
        port: 22,
      },
    });
    expect(added.ok(), await added.text()).toBe(true);
    const { id } = serverSchema.parse(await added.json());
    await page.goto(`/settings/servers/${id}`);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await expect(button("They differ")).toBeVisible();

    for (const name of ["Copy the command", "They are the same", "They differ"]) {
      expect(await heightOf(button(name)), name).toBeGreaterThanOrEqual(44);
    }
    await button("They differ").click();
    await expect(button("Compare again")).toBeVisible();
    expect(await heightOf(button("Compare again"))).toBeGreaterThanOrEqual(44);
  });

  test("Users stacks its rows, hides the header and labels each value", async ({ page }) => {
    await page.goto("/settings/users");

    await expect(page.locator(".data-table-stack thead")).toBeHidden();
    await expect(page.locator(".data-table-stack-label").first()).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});

test.describe("Account", () => {
  test("/account shows its menu alone", async ({ page }) => {
    await page.goto("/account");

    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("navigation", { name: "Account" })).toBeVisible();
    await expect(page.locator(".section-body")).toBeHidden();
  });

  test("Notifications stacks each routing row into labelled cells", async ({ page }) => {
    await page.goto("/account/notifications");

    const grid = page.locator(".routing-grid");
    await expect(grid).toBeVisible();
    await expect(grid.locator("thead")).toBeHidden();
    const cell = grid.locator("td.routing-column").first();
    const label = await cell.evaluate((each) => getComputedStyle(each, "::before").content);
    expect(label).toMatch(/\S/);
    expect(label).not.toBe("none");
    await expectNoSidewaysScroll(page);
  });

  test("an input reads 16 pixels, and a form's buttons are full width and 44 high", async ({
    page,
  }) => {
    await page.goto("/account/profile");

    const input = page.locator(".section-body input").first();
    await expect(input).toBeVisible();
    const fontSize = await input.evaluate((each) => parseFloat(getComputedStyle(each).fontSize));
    expect(fontSize).toBe(16);

    const actions = page.locator(".account-form-actions").first();
    const actionsWidth = (await actions.boundingBox())?.width ?? 0;
    const buttons = await actions.getByRole("button").all();
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect((await button.boundingBox())?.width).toBeGreaterThanOrEqual(actionsWidth - 1);
      expect(await heightOf(button)).toBeGreaterThanOrEqual(44);
    }
  });
});
