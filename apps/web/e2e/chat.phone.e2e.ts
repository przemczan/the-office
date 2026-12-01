import { expect, test, type Page } from "@playwright/test";
import { threadSchema } from "@the-office/contracts";
import { seedInitiative } from "./seeded-initiative.ts";

// A chat with a person, and a conversation's drawer, at 390x844 (the `phone` project): the drawers
// fill the space above the tab bar, the keyboard hides the tab bar, and Back closes a drawer. No
// engine session opens: the message the test sends is caught in the browser and answered here.
test.use({ colorScheme: "light" });

const tabBar = (page: Page) => page.getByRole("navigation", { name: "Tab bar" });
const chatDrawer = (page: Page) => page.getByRole("complementary", { name: /^Chat/ });

/** Deletes the test's own Threads with Sam, whichever it got to start. */
async function deletedThreads(page: Page, ids: readonly (string | undefined)[]): Promise<void> {
  const threadIds = ids.filter((id): id is string => id !== undefined);
  await page.request.post("/api/chats/caretaker/threads/delete", { data: { threadIds } });
}

async function overflowsSideways(page: Page, selector: string): Promise<boolean> {
  return page
    .locator(selector)
    .first()
    .evaluate((element) => element.scrollWidth > element.clientWidth);
}

test(
  "a chat with Sam: the drawer, the keyboard, a message, Threads and Back",
  { tag: "@smoke" },
  async ({ page }) => {
    const stamp = Date.now();
    await page.goto("/now");
    const before = threadSchema.parse(
      await (await page.request.post("/api/chats/caretaker/threads")).json(),
    );
    const ownTitle = `Phone chat first ${stamp}`;
    expect(
      (
        await page.request.put(`/api/threads/${before.id}/title`, { data: { title: ownTitle } })
      ).ok(),
    ).toBe(true);
    let startedId: string | undefined;
    const sent: string[] = [];
    await page.route("**/api/threads/*/messages", async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      sent.push((request.postDataJSON() as { text: string }).text);
      const threadId = new URL(request.url()).pathname.split("/")[3];
      const answered = await page.request.get(`/api/threads/${threadId}`);
      return route.fulfill({ status: 200, json: await answered.json() });
    });
    try {
      await page.goto("/now");
      const address = page.url();
      const historyBefore = await page.evaluate(() => history.length);

      await tabBar(page).getByRole("button", { name: /^Chat/ }).click();
      const drawer = chatDrawer(page);
      await expect(drawer).toBeVisible();
      const box = await drawer.boundingBox();
      const tabs = await tabBar(page).boundingBox();
      expect(box?.y).toBeLessThanOrEqual(1);
      expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBeLessThanOrEqual(
        Math.round(tabs?.y ?? 0) + 1,
      );
      expect(await page.evaluate(() => history.length)).toBe(historyBefore + 1);

      await drawer.getByRole("button", { name: /Sam/ }).first().click();
      await drawer.getByRole("button", { name: "Threads" }).click();
      const startedResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/chats/caretaker/threads") &&
          response.request().method() === "POST",
      );
      // Exact: an untitled Thread's row is named "New thread …" too.
      await drawer.getByRole("button", { name: "New thread", exact: true }).click();
      startedId = threadSchema.parse(await (await startedResponse).json()).id;

      const message = drawer.getByRole("textbox", { name: "Message" });
      await expect(message).toBeVisible();
      await expect(message).not.toBeFocused();
      expect(await message.evaluate((element) => getComputedStyle(element).fontSize)).toBe(
        `${16}px`,
      );

      await message.click();
      await expect(tabBar(page)).toBeHidden();
      await expect(page.locator("html")).toHaveAttribute("data-keyboard", "open");
      const field = await message.boundingBox();
      expect((field?.y ?? 0) + (field?.height ?? 0)).toBeLessThanOrEqual(844);

      await message.fill("Hello from a phone");
      await message.press("Enter");
      await expect(message).toHaveValue("");
      expect(sent).toEqual(["Hello from a phone"]);

      await drawer.locator(".message-list").click({ position: { x: 5, y: 5 } });
      await expect(page.locator("html")).not.toHaveAttribute("data-keyboard", "open");
      await expect(tabBar(page)).toBeVisible();

      expect(await overflowsSideways(page, "html")).toBe(false);
      expect(await overflowsSideways(page, ".chat-drawer .message-list")).toBe(false);

      await drawer.getByRole("button", { name: "Threads" }).click();
      await expect(drawer.getByText(ownTitle)).toBeVisible();

      await page.goBack();
      await expect(drawer).toBeHidden();
      expect(page.url()).toBe(address);
    } finally {
      await page.unroute("**/api/threads/*/messages");
      await deletedThreads(page, [before.id, startedId]);
    }
  },
);

test("a Thread's More sheet asks before Delete the Thread", { tag: "@smoke" }, async ({ page }) => {
  const started = threadSchema.parse(
    await (await page.request.post("/api/chats/caretaker/threads")).json(),
  );
  try {
    expect(
      (
        await page.request.put(`/api/threads/${started.id}/title`, {
          data: { title: `Phone chat delete ${Date.now()}` },
        })
      ).ok(),
    ).toBe(true);
    await page.goto(`/now?chat=caretaker&thread=${started.id}`);
    const drawer = chatDrawer(page);
    await drawer.getByRole("button", { name: "More for this Thread" }).click();
    await page.getByRole("button", { name: "Delete the Thread" }).click();

    const sheet = page.getByRole("dialog", { name: "Delete this Thread with Sam?" });
    await expect(sheet).toBeVisible();
    const deleteButton = sheet.getByRole("button", { name: "Delete the Thread" });
    const close = sheet.getByRole("button", { name: "Close", exact: true });
    const [first, second] = [await deleteButton.boundingBox(), await close.boundingBox()];
    expect(first?.y).toBeLessThan(second?.y ?? 0);
    expect(Math.round(first?.width ?? 0)).toBe(Math.round(second?.width ?? 1));
    await close.click();
    await expect(sheet).toBeHidden();
  } finally {
    await deletedThreads(page, [started.id]);
  }
});

test(
  "an Initiative's conversation drawer fills the screen and Back closes it",
  { tag: "@smoke" },
  async ({ page }) => {
    const initiativeId = await seedInitiative(page, `Phone conversation ${Date.now()}`, {
      state: "active",
      createdAt: new Date().toISOString(),
    });
    await page.goto(`/work/initiatives/${initiativeId}`);
    const address = page.url();
    const handle = page.getByRole("button", { name: /^Conversation/ });
    await expect(handle).toBeVisible();
    const handleBox = await handle.boundingBox();
    const tabs = await tabBar(page).boundingBox();
    expect((handleBox?.y ?? 0) + (handleBox?.height ?? 0)).toBeLessThanOrEqual(tabs?.y ?? 0);
    // The design's round button: its name is read, not shown.
    expect([Math.round(handleBox?.width ?? 0), Math.round(handleBox?.height ?? 0)]).toEqual([
      56, 56,
    ]);

    await handle.click();
    const drawer = page.getByRole("complementary", { name: "Conversation" });
    await expect(drawer).toBeVisible();
    const opened = await drawer.boundingBox();
    expect(Math.round(opened?.width ?? 0)).toBe(390);
    expect(Math.round(opened?.height ?? 0)).toBe(844);

    await page.getByRole("button", { name: "Close the conversation" }).click();
    await expect(drawer).toBeHidden();

    await handle.click();
    await expect(drawer).toBeVisible();
    await page.goBack();
    await expect(drawer).toBeHidden();
    expect(page.url()).toBe(address);
  },
);
