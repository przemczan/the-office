import { expect, test, type Locator, type Page } from "@playwright/test";
import { serverSchema, type Server } from "@the-office/contracts";

// The Servers page at 390x844 (the `phone` project): the list alone, then the open Server alone,
// with All Servers back to the list. No Server is connected to (servers.e2e.ts).
test.use({ colorScheme: "light" });

async function addedServer(page: Page): Promise<Server> {
  const added = await page.request.post("/api/servers", {
    data: {
      name: `phone-server-${crypto.randomUUID().slice(0, 8)}`,
      address: "phone-server.lan",
      port: 22,
    },
  });
  expect(added.ok(), await added.text()).toBe(true);
  return serverSchema.parse(await added.json());
}

async function heightOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("Not drawn");
  return box.height;
}

test("/servers shows the list alone in rows 48 high, a Server opens alone, and All Servers returns", async ({
  page,
}) => {
  const server = await addedServer(page);
  await page.goto("/servers");

  const list = page.getByRole("navigation", { name: "Servers", exact: true });
  const row = list.getByRole("link", { name: server.name });
  await expect(row).toBeVisible();
  expect(await heightOf(row)).toBeGreaterThanOrEqual(48);
  await expect(page.getByRole("button", { name: "Add a Server" })).toBeVisible();
  await expect(page.getByText("Open a Server from the list, or add one")).toBeHidden();

  await row.click();
  await expect(page).toHaveURL(new RegExp(`/servers/${server.id}$`));
  await expect(list).toBeHidden();
  await expect(
    page.getByRole("heading", { level: 2, name: server.name, exact: true }),
  ).toBeVisible();

  await page.getByRole("link", { name: "All Servers" }).click();
  await expect(page).toHaveURL(/\/servers$/);
  await expect(list).toBeVisible();
});

test("a Server's host key to confirm has buttons 44 high", async ({ page }) => {
  const { id } = await addedServer(page);
  await page.goto(`/servers/${id}`);
  const button = (name: string): Locator => page.getByRole("button", { name, exact: true });
  await expect(button("They differ")).toBeVisible();

  for (const name of ["Copy the command", "They are the same", "They differ"]) {
    expect(await heightOf(button(name)), name).toBeGreaterThanOrEqual(44);
  }
  await button("They differ").click();
  await expect(button("Compare again")).toBeVisible();
  expect(await heightOf(button("Compare again"))).toBeGreaterThanOrEqual(44);
});
