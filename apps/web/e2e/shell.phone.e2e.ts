import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { Now } from "@the-office/contracts";
import { E2E_USER, NOT_SIGNED_IN } from "./e2e-user.ts";

// The phone shell at 390x844 (the `phone` project): the tab bar in the rail's place, the More
// sheet, and a top bar that keeps its 44px buttons.
test.use({ colorScheme: "light" });

/** Pins the Now's Needs you to `count` Gates, in the read and in every `now.changed`. */
async function stubNeedsYou(page: Page, count: number): Promise<void> {
  const needsYou: Now["needsYou"] = Array.from({ length: count }, () => ({
    kind: "gate" as const,
    taskId: randomUUID(),
    projectId: randomUUID(),
    stageKey: "look",
    waitingSince: new Date().toISOString(),
  }));
  await page.route(/\/api\/now$/, async (route) => {
    const now = (await (await route.fetch()).json()) as Now;
    await route.fulfill({ json: { ...now, needsYou } });
  });
  await page.routeWebSocket(/\/api\/events$/, (stream) => {
    const service = stream.connectToServer();
    service.onMessage((message) => {
      if (typeof message !== "string") return void stream.send(message);
      const sent = JSON.parse(message) as { type?: string; event?: { type?: string; now?: Now } };
      if (sent.type !== "event" || sent.event?.type !== "now.changed" || !sent.event.now) {
        return void stream.send(message);
      }
      const now = { ...sent.event.now, needsYou };
      stream.send(JSON.stringify({ ...sent, event: { ...sent.event, now } }));
    });
  });
}

const tabBar = (page: Page) => page.getByRole("navigation", { name: "Tab bar" });
const sheet = (page: Page) => page.getByRole("dialog", { name: E2E_USER.name });

test.describe("the tab bar", () => {
  test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

  test("replaces the rail with five tabs in order", { tag: "@smoke" }, async ({ page }) => {
    await page.goto("/now");

    await expect(tabBar(page)).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Surfaces" })).toBeHidden();
    const tabs = tabBar(page).locator(".shell-tab");
    await expect(tabs).toHaveCount(5);
    await expect(tabs.nth(0)).toHaveAccessibleName("Now");
    await expect(tabs.nth(1)).toHaveAccessibleName("Work");
    await expect(tabs.nth(2)).toHaveAccessibleName(/^Chat: /);
    await expect(tabs.nth(3)).toHaveAccessibleName(/^Needs you/);
    await expect(tabs.nth(4)).toHaveAccessibleName("More");
  });

  test("Now and Work navigate and are lit on their pages", async ({ page }) => {
    await page.goto("/now");
    const now = tabBar(page).getByRole("link", { name: "Now", exact: true });
    const work = tabBar(page).getByRole("link", { name: "Work", exact: true });
    await expect(now).toHaveAttribute("aria-current", "page");
    await expect(work).not.toHaveAttribute("aria-current", "page");

    await work.click();

    await expect(page).toHaveURL(/\/work$/);
    await expect(work).toHaveAttribute("aria-current", "page");
    await expect(now).not.toHaveAttribute("aria-current", "page");
    await now.click();
    await expect(page).toHaveURL(/\/now$/);
    await expect(now).toHaveAttribute("aria-current", "page");
  });

  test("Needs you shows the count as a badge, none when nothing waits, and opens and closes its panel", async ({
    page,
  }) => {
    await stubNeedsYou(page, 3);
    await page.goto("/now");
    const tab = tabBar(page).getByRole("button", { name: /^Needs you/ });

    await expect(tab).toHaveAccessibleName("Needs you: 3");
    await expect(tab.locator(".shell-tab-count")).toHaveText("3");
    await expect(tab).toHaveAttribute("aria-expanded", "false");
    await tab.click();
    await expect(tab).toHaveAttribute("aria-expanded", "true");
    await expect(
      page
        .getByRole("dialog")
        .filter({ has: page.getByRole("heading", { name: "Needs you", exact: true }) }),
    ).toBeVisible();
    await tab.click({ timeout: 5_000 });
    await expect(tab).toHaveAttribute("aria-expanded", "false");

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await stubNeedsYou(page, 0);
    await page.reload();
    await expect(tab).toHaveAccessibleName("Needs you");
    await expect(tab.locator(".shell-tab-count")).toHaveCount(0);
  });

  test("Chat opens the chat drawer, which stays open when pressed again and closes by Back", async ({
    page,
  }) => {
    await page.goto("/now");
    const chat = tabBar(page).getByRole("button", { name: /^Chat: / });

    await expect(chat).toHaveAttribute("aria-expanded", "false");
    await chat.click();
    await expect(chat).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("complementary", { name: /^Chat/ })).toBeVisible();
    await chat.click({ timeout: 5_000 });
    await expect(chat).toHaveAttribute("aria-expanded", "true");
    await page.goBack();
    await expect(chat).toHaveAttribute("aria-expanded", "false");
  });

  test("the tabs work like radio buttons: the view shown has the one lit tab", async ({ page }) => {
    await page.goto("/now");
    const chat = tabBar(page).getByRole("button", { name: /^Chat: / });
    const needsYou = tabBar(page).getByRole("button", { name: /^Needs you/ });
    const drawer = page.getByRole("complementary", { name: /^Chat/ });
    const lit = tabBar(page).locator('[aria-current="page"]');

    await chat.click();
    await expect(drawer).toBeVisible();
    await expect(lit).toHaveText("Chat");

    await tabBar(page).getByRole("link", { name: "Work", exact: true }).click();
    await expect(page).toHaveURL(/\/work/);
    await expect(drawer).toHaveCount(0);
    await expect(lit).toHaveText("Work");

    await chat.click();
    await expect(drawer).toBeVisible();
    await needsYou.click();
    await expect(drawer).toHaveCount(0);
    await expect(needsYou).toHaveAttribute("aria-expanded", "true");
    await expect(lit).toHaveText(/^Needs you/);

    await needsYou.click();
    await expect(needsYou).toHaveAttribute("aria-expanded", "true");

    await page.goBack();
    await expect(needsYou).toHaveAttribute("aria-expanded", "false");
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/\/work/);
  });
});

const more = (page: Page) => tabBar(page).getByRole("button", { name: "More", exact: true });

test.describe("the More sheet", () => {
  test("shows the user, the surfaces, Palette and Density, Account and Sign out", async ({
    page,
  }) => {
    await page.goto("/now");

    await more(page).click();

    await expect(sheet(page)).toBeVisible();
    await expect(more(page)).toHaveAttribute("aria-expanded", "true");
    const links = sheet(page).getByRole("navigation", { name: "More" }).getByRole("link");
    await expect(links).toHaveText([
      "Projects",
      "Servers",
      "Files spaces",
      "People",
      "Stats",
      "Live view",
      "Settings",
    ]);
    await expect(sheet(page).getByText("Palette", { exact: true })).toBeVisible();
    await expect(sheet(page).getByText("Density", { exact: true })).toBeVisible();
    await expect(sheet(page).getByRole("button", { name: "Account", exact: true })).toBeVisible();
    // Shown, never pressed: the saved device stays signed in for every other file.
    await expect(sheet(page).getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  });

  for (const [name, path] of [
    ["Projects", /\/projects$/],
    ["Servers", /:\d+\/servers$/],
    ["People", /\/people$/],
    ["Stats", /\/stats$/],
    ["Live view", /\/live-view$/],
    ["Settings", /\/settings/],
  ] as const) {
    test(`${name} opens its page, closes the sheet and lights More`, async ({ page }) => {
      await page.goto("/now");
      await more(page).click();

      await sheet(page).getByRole("link", { name, exact: true }).click();

      await expect(page).toHaveURL(path);
      await expect(sheet(page)).toHaveCount(0);
      await expect(more(page)).toHaveAttribute("aria-current", "page");
      await expect(more(page)).toHaveAttribute("aria-expanded", "false");
    });
  }

  test("Account opens the account page and lights More", async ({ page }) => {
    await page.goto("/now");
    await more(page).click();

    await sheet(page).getByRole("button", { name: "Account", exact: true }).click();

    await expect(page).toHaveURL(/\/account/);
    await expect(sheet(page)).toHaveCount(0);
    await expect(more(page)).toHaveAttribute("aria-current", "page");
  });

  test("closes by Escape, by its Close button and by a press outside it", async ({ page }) => {
    await page.goto("/now");

    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);

    await more(page).click();
    await sheet(page).getByRole("button", { name: "Close (Esc)" }).click();
    await expect(sheet(page)).toHaveCount(0);

    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    // On the backdrop, above the sheet.
    await page.mouse.click(195, 20);
    await expect(sheet(page)).toHaveCount(0);
  });
});

test.describe("the section sheet of People and Stats", () => {
  for (const { path, surface, shown, other, otherPath } of [
    {
      path: "/authority",
      surface: "People",
      shown: "Authority",
      other: "People",
      otherPath: /\/people$/,
    },
    {
      path: "/stats/system-health",
      surface: "Stats",
      shown: "System health",
      other: "Tokens and cost",
      otherPath: /\/stats$/,
    },
  ] as const) {
    test(`opens from the title on ${path} and goes to the section chosen`, async ({ page }) => {
      await page.goto(path);

      await page
        .getByRole("banner")
        .getByRole("button", { name: `${surface}: ${shown}. Choose a section` })
        .click();

      const sections = page.getByRole("dialog", { name: surface, exact: true });
      await expect(sections.getByRole("link", { name: shown, exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(more(page)).toHaveAttribute("aria-current", "page");
      await sections.getByRole("link", { name: other, exact: true }).click();
      await expect(page).toHaveURL(otherPath);
      await expect(sections).toHaveCount(0);
    });
  }
});

test.describe("the top bar on a phone", () => {
  test("keeps the alarm, Search, Create and the Project filter, big enough to touch, with no user menu or Chat", async ({
    page,
  }) => {
    await page.goto("/now");
    const header = page.getByRole("banner");

    const buttons = [
      header.getByRole("button", { name: /^(Sound the alarm|All clear…)$/ }),
      header.getByRole("button", { name: "Search", exact: true }),
      header.getByRole("button", { name: "Create", exact: true }),
      header.getByRole("button", { name: /^Project filter:/ }),
    ];
    for (const button of buttons) {
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(header.getByRole("button", { name: /^User menu/ })).toHaveCount(0);
    await expect(header.getByRole("button", { name: /^Chat: / })).toHaveCount(0);

    await buttons[1]?.click();
    await expect(
      page
        .getByRole("searchbox", { name: "Search The Office" })
        .or(page.getByLabel("Search The Office"))
        .first(),
    ).toBeFocused();
  });
});

/** Pins part of the Now, in the read and in every `now.changed`. */
async function stubNow(page: Page, patch: Partial<Now>): Promise<void> {
  await page.route(/\/api\/now$/, async (route) => {
    const now = (await (await route.fetch()).json()) as Now;
    await route.fulfill({ json: { ...now, ...patch } });
  });
  await page.routeWebSocket(/\/api\/events$/, (stream) => {
    const service = stream.connectToServer();
    service.onMessage((message) => {
      if (typeof message !== "string") return void stream.send(message);
      const sent = JSON.parse(message) as { type?: string; event?: { type?: string; now?: Now } };
      if (sent.type !== "event" || sent.event?.type !== "now.changed" || !sent.event.now) {
        return void stream.send(message);
      }
      const now = { ...sent.event.now, ...patch };
      stream.send(JSON.stringify({ ...sent, event: { ...sent.event, now } }));
    });
  });
}

const strip = (page: Page) => page.getByRole("status", { name: "Status strip" });
const figures = (page: Page) => page.getByRole("dialog", { name: "Status strip" });
const needsYouPanel = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Needs you", exact: true }) });

test.describe("the status strip on a phone", () => {
  test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

  test("is one row with Activity first, the fullest engine's 5-hour window and the figures button", async ({
    page,
  }) => {
    const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
    await stubNow(page, {
      usageWindows: [
        {
          engineId: "engine-low",
          fiveHour: { percentUsed: 20, resetsAt },
          sevenDay: { percentUsed: 10, resetsAt },
        },
        {
          engineId: "engine-high",
          fiveHour: { percentUsed: 64, resetsAt },
          sevenDay: { percentUsed: 30, resetsAt },
        },
      ],
    });
    await page.goto("/now");

    await expect(strip(page).getByRole("button", { name: /^Activity/ })).toBeVisible();
    const buttons = strip(page).getByRole("button");
    await expect(buttons.first()).toHaveAccessibleName(/^Activity/);
    await expect(strip(page).getByText("64%").first()).toBeVisible();
    await expect(strip(page).getByText("20%")).toBeHidden();
    await expect(buttons.last()).toHaveAccessibleName("Every figure and the Office Notifications");
    // 40px of row and the strip's 1px border.
    expect((await strip(page).boundingBox())?.height).toBeLessThanOrEqual(41);
  });

  test("opens a figures sheet that lists every engine, and its Needs you row opens the panel", async ({
    page,
  }) => {
    const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
    await stubNow(page, {
      needsYou: [
        {
          kind: "gate",
          taskId: randomUUID(),
          projectId: randomUUID(),
          stageKey: "look",
          waitingSince: new Date().toISOString(),
        },
      ],
      usageWindows: ["engine-low", "engine-high"].map((engineId) => ({
        engineId,
        fiveHour: { percentUsed: 30, resetsAt },
        sevenDay: { percentUsed: 10, resetsAt },
      })),
    });
    await page.goto("/now");

    await strip(page)
      .getByRole("button", { name: "Every figure and the Office Notifications" })
      .click();
    await expect(figures(page)).toBeVisible();
    await expect(figures(page).getByRole("menu")).toHaveCount(0);
    await expect(
      figures(page).getByRole("region", { name: "Usage by engine" }).getByRole("listitem"),
    ).toHaveCount(2);
    await expect(figures(page).getByText("Desks in use")).toBeVisible();
    await expect(figures(page).getByText("Tokens today")).toBeVisible();

    await figures(page)
      .getByRole("button", { name: /^Needs you/ })
      .click();
    await expect(figures(page)).toHaveCount(0);
    await expect(needsYouPanel(page)).toBeVisible();
  });
});

test.describe("panels, windows and Back on a phone", () => {
  test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

  test("the Needs you panel runs down to the tab bar, and closes by ×, Escape and Back", async ({
    page,
  }) => {
    await stubNeedsYou(page, 2);
    await page.goto("/now");
    const tab = tabBar(page).getByRole("button", { name: /^Needs you/ });
    await tab.click();
    const panel = needsYouPanel(page);
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    const tabBox = await tabBar(page).boundingBox();
    expect((panelBox?.y ?? 0) + (panelBox?.height ?? 0)).toBeLessThanOrEqual((tabBox?.y ?? 0) + 1);
    expect(panelBox?.width).toBeGreaterThanOrEqual(388);
    const close = panel.getByRole("button", { name: /^Close/ });
    expect((await close.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    await close.click();
    await expect(panel).toHaveCount(0);
    // Back after × leaves the panel closed.
    await page.goBack().catch(() => undefined);
    await expect(panel).toHaveCount(0);

    await page.goto("/now");
    await tab.click();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);

    await tab.click();
    await expect(panel).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/now$/);
  });

  test("Create fills the screen and closes by ×, Escape and Back", async ({ page }) => {
    await page.goto("/now");
    const create = page.getByRole("banner").getByRole("button", { name: "Create", exact: true });

    await create.click();
    const choice = page
      .getByRole("dialog")
      .filter({ has: page.getByRole("tab", { name: "Task", exact: true }) });
    await expect(choice).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(choice).toHaveCount(0);

    await create.click();
    await expect(choice).toBeVisible();
    await page.goBack();
    await expect(choice).toHaveCount(0);
    await expect(page).toHaveURL(/\/now$/);
  });

  test("the fire alarm's menu is a sheet, not a menu", async ({ page }) => {
    await page.goto("/now");
    await page
      .getByRole("banner")
      .getByRole("button", { name: /^(Sound the alarm|All clear…)$/ })
      .click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("Search fills the page and Back closes it", async ({ page }) => {
    await page.goto("/now");
    await page.getByRole("banner").getByRole("button", { name: "Search", exact: true }).click();
    const field = page.getByLabel("Search The Office").first();
    await expect(field).toBeFocused();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
    await page.goBack();
    await expect(field).toBeHidden();
    await expect(page).toHaveURL(/\/now$/);
  });
});

test.describe("Add to Home Screen", () => {
  test.use({ storageState: NOT_SIGNED_IN });

  test("@smoke the manifest names the start page and its icons are served, signed out", async ({
    page,
    request,
  }) => {
    await page.goto("/sign-in");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );
    const appleTouchIcon = "/icons/apple-touch-icon.png";
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      "href",
      appleTouchIcon,
    );

    const manifestReply = await request.get("/manifest.webmanifest");
    expect(manifestReply.status()).toBe(200);
    expect(manifestReply.headers()["content-type"]).toMatch(/^application\/manifest\+json/);
    const manifest = (await manifestReply.json()) as {
      name: string;
      start_url: string;
      display: string;
      icons: { src: string; purpose: string }[];
    };
    expect(manifest).toMatchObject({
      name: "The Office",
      start_url: "/now",
      display: "standalone",
    });
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);

    for (const source of [...manifest.icons.map((icon) => icon.src), appleTouchIcon]) {
      const reply = await request.get(source);
      expect(reply.status(), source).toBe(200);
      expect(reply.headers()["content-type"], source).toBe("image/png");
    }
  });
});
