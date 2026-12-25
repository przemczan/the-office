import { expect, test, type Locator, type Page } from "@playwright/test";
import { serverSchema } from "@the-office/contracts";
import { queryOfficeDatabase } from "./office-database.ts";
import { E2E_HOST_KEY_FINGERPRINT } from "./ssh-host.ts";
import { screenshotScenario } from "./task-screenshots.ts";

// The Servers page (docs/spec/screens/servers.md). No Server is connected to: each
// answers with E2E_HOST_KEY, but one whose address starts with "unreachable"
// (apps/service/src/e2e.ts).

// Wide enough for the list beside the open Server.
test.use({ viewport: { width: 1600, height: 900 } });

const newName = (label: string): string => `${label}-${crypto.randomUUID().slice(0, 8)}`;
const field = (page: Page, name: string): Locator =>
  page.getByRole("textbox", { name, exact: true });
const button = (page: Page, name: string): Locator =>
  page.getByRole("button", { name, exact: true });
const row = (page: Page, name: string): Locator =>
  page.getByRole("navigation", { name: "Servers", exact: true }).getByRole("link", { name });
const toast = (page: Page, words: string): Locator => page.locator(".toasts").getByText(words);

async function addServer(page: Page, name: string, address: string): Promise<void> {
  await page.goto("/servers/new");
  await field(page, "Name").fill(name);
  await field(page, "Address").fill(address);
  await button(page, "Add and read its host key").click();
  await expect(toast(page, `${name} was added.`)).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/servers\/[0-9a-f-]{36}$/);
}

test(
  "a Server is added, its host key confirmed, tested, moved to another port and removed",
  { tag: "@smoke" },
  async ({ page }) => {
    const name = newName("home-server");
    await addServer(page, name, "home-server.lan");
    await expect(row(page, name)).toContainText("Not confirmed");
    await expect(page.getByText(E2E_HOST_KEY_FINGERPRINT)).toBeVisible();

    await button(page, "They are the same").click();
    await expect(toast(page, "Host key confirmed.")).toBeVisible();
    await expect(page.getByText(/^\d+ \w+, by you$/)).toBeVisible();
    await expect(row(page, name)).not.toContainText("Not confirmed");

    await button(page, "Test the connection").click();
    await expect(toast(page, "Reachable. Its host key is the confirmed one.")).toBeVisible();

    await field(page, "Port").fill("2222");
    await button(page, "Save").click();
    await expect(page.getByText("Is this your Server?")).toBeVisible();
    await expect(row(page, name)).toContainText("home-server.lan:2222");

    await button(page, "Remove").click();
    await page
      .getByRole("dialog", { name: `Remove ${name}?` })
      .getByRole("button", { name: "Remove", exact: true })
      .click();
    await expect(toast(page, `${name} was removed.`)).toBeVisible();
    await expect(row(page, name)).toHaveCount(0);
  },
);

test("a changed host key waits for the user, and an unreachable Server says why", async ({
  page,
}) => {
  const name = newName("nas");
  const added = await page.request.post("/api/servers", {
    data: { name, address: "nas.lan", port: 22 },
  });
  expect(added.ok(), await added.text()).toBe(true);
  const { id } = serverSchema.parse(await added.json());
  await page.goto(`/servers/${id}`);
  await screenshotScenario(page, "servers-host-key-not-confirmed");
  await button(page, "They are the same").click();
  await expect(toast(page, "Host key confirmed.")).toBeVisible();
  await screenshotScenario(page, "servers-reachable");

  // The key the user confirmed becomes another one, so the one it answers with is a changed one.
  await makeAnotherHostKeyTheConfirmedOne(id);
  await button(page, "Test the connection").click();
  await expect(page.getByText("Its host key changed")).toBeVisible();
  await expect(row(page, name)).toContainText("Host key changed");
  await expect(page.getByRole("group", { name: "It answers now with" })).toContainText(
    E2E_HOST_KEY_FINGERPRINT,
  );
  await screenshotScenario(page, "servers-host-key-changed");
  await button(page, "Confirm the new host key").click();
  await expect(page.getByText("Its host key changed")).toHaveCount(0);

  await field(page, "Address").fill("unreachable.lan");
  await button(page, "Save").click();
  await expect(page.getByText("Nothing answers on port 22.")).toBeVisible();
  await expect(row(page, name)).toContainText("Unreachable");
  await screenshotScenario(page, "servers-unreachable");
  expect((await page.request.delete(`/api/servers/${id}`)).ok()).toBe(true);
});

test("the page opens no Server by itself, and an old Settings address opens the same Server here", async ({
  page,
}) => {
  const name = newName("moved");
  const added = await page.request.post("/api/servers", {
    data: { name, address: "moved.lan", port: 22 },
  });
  expect(added.ok(), await added.text()).toBe(true);
  const { id } = serverSchema.parse(await added.json());

  await page.goto("/servers");
  await expect(row(page, name)).toBeVisible();
  await expect(page.getByText("Open a Server from the list, or add one")).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/servers$/);

  await page.goto(`/settings/servers/${id}`);
  await expect(page).toHaveURL(new RegExp(`:\\d+/servers/${id}$`));
  await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  await expect(row(page, name)).toHaveAttribute("aria-current", "page");
  expect((await page.request.delete(`/api/servers/${id}`)).ok()).toBe(true);
});

async function makeAnotherHostKeyTheConfirmedOne(serverId: string): Promise<void> {
  await queryOfficeDatabase(
    "UPDATE servers SET confirmed_host_key = confirmed_host_key || $2::jsonb WHERE id = $1",
    [
      serverId,
      JSON.stringify({
        key: "AAAAC3NzaC1lZDI1NTE5AAAAIAnotherHostKeyThanTheOneEveryHostAnswers",
        fingerprint: "SHA256:Wq8nT4eJc1rYv6hZ0bKx3LpU7mDs5gFa9oRi2uCtEyA",
      }),
    ],
  );
}
