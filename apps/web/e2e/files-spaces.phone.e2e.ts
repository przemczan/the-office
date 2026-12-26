import { expect, test, type Page } from "@playwright/test";
import type { FilesSpace } from "@the-office/contracts";
import { addLocalDiskFilesSpace, makeFolderIn, writeFileIn } from "./files-space.ts";

// The Files spaces page at 390x844 (the `phone` project, docs/spec/screens/files-spaces.md
// "Phone"): the Places column alone at /files-spaces, a Files space opened alone with Back to Files
// spaces in the top bar, a folder and a file named in the top bar with Back to their parent folder, Select showing the rows' boxes and the selection bar until Done, and
// nothing scrolling sideways.
test.use({ colorScheme: "light" });

const places = (page: Page) => page.getByRole("navigation", { name: "Places" });
const listing = (page: Page) => page.getByRole("table", { name: "Files and folders" });
const back = (page: Page) =>
  page.locator("header.shell-top").getByRole("link", { name: "Back to Files spaces", exact: true });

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

test("/files-spaces shows the Places alone, a Files space opens alone with Back, and Select picks rows @smoke", async ({
  page,
}) => {
  const { filesSpace } = await addLocalDiskFilesSpace(
    page.request,
    `Phone Files space ${crypto.randomUUID().slice(0, 8)}`,
  );
  await makeFolderIn(page.request, filesSpace.id, "A folder whose name wraps on a phone's row");
  await writeFileIn(page.request, filesSpace.id, "phone-notes.txt", "Notes\n");

  await page.goto("/files-spaces");
  await expect(places(page)).toBeVisible();
  await expect(listing(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/files-spaces$/);
  await expectNoSidewaysScroll(page);

  await places(page).getByRole("link", { name: filesSpace.name }).click();
  await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}$`));
  await expect(listing(page)).toBeVisible();
  await expect(places(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Upload", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New folder", exact: true })).toBeVisible();
  // The boxes show only in Select mode.
  await expect(page.getByRole("checkbox", { name: "Select phone-notes.txt" })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  const selection = page.getByRole("toolbar", { name: "Selection" });
  await expect(selection).toContainText("0 selected");
  await page.getByRole("checkbox", { name: "Select phone-notes.txt" }).click();
  await expect(selection).toContainText("1 selected");
  await expect(selection.getByRole("button", { name: "Move to…" })).toBeVisible();
  await expect(selection.getByRole("button", { name: "More actions" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(selection).toBeHidden();
  await expect(page.getByRole("checkbox", { name: "Select phone-notes.txt" })).toHaveCount(0);

  await back(page).click();
  await expect(page).toHaveURL(/\/files-spaces$/);
  await expect(places(page)).toBeVisible();
});

test("a Files space's long name without a space wraps in the Places", async ({ page }) => {
  const { filesSpace } = await addLocalDiskFilesSpace(
    page.request,
    `Phone long name ${crypto.randomUUID().slice(0, 8)}`,
  );
  // Only this page reads the long name, so no other test's page has to fit it.
  const longName = "LongName".repeat(10);
  await page.route("**/api/files-spaces", async (route) => {
    const response = await route.fetch();
    const filesSpaces = (await response.json()) as FilesSpace[];
    await route.fulfill({
      response,
      json: filesSpaces.map((each) =>
        each.id === filesSpace.id ? { ...each, name: longName } : each,
      ),
    });
  });

  await page.goto("/files-spaces");
  await expect(places(page).getByRole("link", { name: longName })).toBeVisible();
  await expectNoSidewaysScroll(page);
  // A read still in the route as the test ends would fail the next one.
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("a folder's and a file's page name them in the top bar, with Back to their parent folder", async ({
  page,
}) => {
  const { filesSpace } = await addLocalDiskFilesSpace(
    page.request,
    `Phone Back ${crypto.randomUUID().slice(0, 8)}`,
  );
  const specs = await makeFolderIn(page.request, filesSpace.id, "Specs");
  const drafts = await makeFolderIn(page.request, filesSpace.id, "Drafts", specs.id);
  const file = await writeFileIn(page.request, filesSpace.id, "plan.txt", "Plan\n", drafts.id);
  const top = page.locator("header.shell-top");

  await page.goto(`/files-spaces/${filesSpace.id}/files/${file.id}`);
  await expect(top.getByRole("heading", { name: "plan.txt" })).toBeVisible();
  await top.getByRole("link", { name: "Back to Drafts", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/folders/${drafts.id}$`));

  await expect(top.getByRole("heading", { name: "Drafts" })).toBeVisible();
  await top.getByRole("link", { name: "Back to Specs", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/folders/${specs.id}$`));

  await top.getByRole("link", { name: `Back to ${filesSpace.name}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}$`));
  await expect(back(page)).toBeVisible();
});
