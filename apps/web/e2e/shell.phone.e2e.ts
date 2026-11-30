import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { Now } from "@the-office/contracts";
import { E2E_USER } from "./e2e-user.ts";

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

  test("Chat opens the chat drawer and closes it again", async ({ page }) => {
    await page.goto("/now");
    const chat = tabBar(page).getByRole("button", { name: /^Chat: / });

    await expect(chat).toHaveAttribute("aria-expanded", "false");
    await chat.click();
    await expect(chat).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("complementary", { name: /^Chat/ })).toBeVisible();
    await chat.click({ timeout: 5_000 });
    await expect(chat).toHaveAttribute("aria-expanded", "false");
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
    await expect(links).toHaveText(["Projects", "People", "Stats", "Live view", "Settings"]);
    await expect(sheet(page).getByText("Palette", { exact: true })).toBeVisible();
    await expect(sheet(page).getByText("Density", { exact: true })).toBeVisible();
    await expect(sheet(page).getByRole("button", { name: "Account", exact: true })).toBeVisible();
    // Shown, never pressed: the saved device stays signed in for every other file.
    await expect(sheet(page).getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  });

  for (const [name, path] of [
    ["Projects", /\/projects$/],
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

test.describe("the pages on a phone", () => {
  for (const path of ["/now", "/work", "/projects", "/people", "/settings"]) {
    test(`${path} doesn't scroll sideways`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      const widths = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        window: window.innerWidth,
      }));
      expect(widths.page).toBeLessThanOrEqual(widths.window);
    });
  }
});
