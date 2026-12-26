import { expect, test } from "@playwright/test";
import { seedShelfTool, TIP_SPLITTER_FILES } from "./shelf-tool.ts";

// The Tool shelf at 390x844 (the `phone` project): a row opens a tool alone, whose head keeps Full
// screen and moves Switch off to More actions.
test.use({ colorScheme: "light" });

test("a tool opens from its row on a phone, goes full screen, and Tool shelf returns", async ({
  page,
}) => {
  const name = `Phone splitter ${crypto.randomUUID().slice(0, 8)}`;
  const toolId = await seedShelfTool({
    name,
    whatItDoes: "Splits a restaurant bill between the people at the table.",
    versions: [{ changed: "Splits a bill.", files: TIP_SPLITTER_FILES }],
  });
  await page.goto("/now");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("link", { name: "Tool shelf" }).click();
  const row = page.getByRole("list", { name: "Tools" }).getByRole("link", { name });
  expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/tools/${toolId}$`));

  const tool = page.frameLocator(`iframe[title="${name}"]`);
  await tool.getByLabel("People").fill("5");
  await expect(tool.locator("#each")).toHaveText("16.00");
  await page.getByRole("button", { name: "Full screen", exact: true }).click();
  await expect(tool.locator("#each")).toHaveText("16.00");
  await page.getByRole("button", { name: "Leave full screen" }).click();

  await expect(page.getByRole("button", { name: "Switch off" })).toHaveCount(0);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Switch off" }).click();
  await expect(page.getByText(`${name} is switched off`)).toBeVisible();

  await page
    .getByRole("link", { name: /Tool shelf/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/tools$/);
  await expect(row).toContainText("Switched off");
});
