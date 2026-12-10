import { expect, test, type Locator, type Page } from "@playwright/test";
import type { FilesSpaceEntry } from "@the-office/contracts";
import { addLocalDiskFilesSpace, makeFolderIn, writeFileIn } from "./files-space.ts";
import { screenshotScenario } from "./task-screenshots.ts";

// Edit in the document window (docs/spec/screens/files-spaces.md, "Editing in the document
// window"), on a local-disk Files space each test adds under a name of its own: a save keeps the
// earlier copy as a version, and a file another writer changed meanwhile is refused until it is
// read again.

test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

/** A file of the test's own, in a folder of a new Files space, its page open. */
async function openFilePage(
  page: Page,
  label: string,
  text: string,
): Promise<{
  readonly filesSpaceId: string;
  readonly folderId: string;
  readonly file: FilesSpaceEntry;
}> {
  const { filesSpace } = await addLocalDiskFilesSpace(
    page.request,
    `${label} ${crypto.randomUUID().slice(0, 8)}`,
  );
  const folder = await makeFolderIn(page.request, filesSpace.id, "Notes");
  const file = await writeFileIn(page.request, filesSpace.id, "plan.txt", text, folder.id);
  await page.goto(`/files-spaces/${filesSpace.id}/files/${file.id}`);
  await expect(page.getByRole("heading", { name: "plan.txt", level: 2 })).toBeVisible();
  return { filesSpaceId: filesSpace.id, folderId: folder.id, file };
}

async function openTheWindow(page: Page): Promise<Locator> {
  await page
    .getByRole("group", { name: "File actions" })
    .getByRole("button", { name: "Open", exact: true })
    .click();
  return page.getByRole("dialog", { name: "plan.txt" });
}

const editor = (window: Locator): Locator =>
  window.getByRole("textbox", { name: "The text of plan.txt" });

test("Edit saves a text file in the document window, and its earlier copy is one of its versions @smoke", async ({
  page,
}) => {
  await openFilePage(page, "Editing", "The first plan\n");
  const window = await openTheWindow(page);
  await expect(window).toContainText("The first plan");

  await window.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(editor(window)).toHaveValue("The first plan\n");
  await editor(window).fill("The second plan\nWith a new line\n");
  await screenshotScenario(page, "files-space-editing");
  await window.getByRole("button", { name: "Save", exact: true }).click();

  await expect(
    page.getByText("plan.txt saved. The earlier copy is one of its versions."),
  ).toBeVisible();
  await expect(editor(window)).toHaveCount(0);
  await expect(window).toContainText("With a new line");
  await window.getByRole("button", { name: "Close", exact: true }).click();

  await expect(page.getByRole("region", { name: "Preview" })).toContainText("With a new line");
  const versions = page.getByRole("region", { name: "Versions" });
  await expect(versions).toContainText("Versions · 1");
  await versions.getByRole("button", { name: /^Open the version/ }).click();
  await expect(page.getByRole("dialog", { name: /^plan\.txt · version of/ })).toContainText(
    "The first plan",
  );
});

test("a save over a file changed meanwhile is refused, the edit kept, until Read it again", async ({
  page,
}) => {
  const { filesSpaceId, folderId } = await openFilePage(page, "Two writers", "Mine to edit\n");
  const window = await openTheWindow(page);
  await window.getByRole("button", { name: "Edit", exact: true }).click();
  await editor(window).fill("My edit\n");

  // Another writer replaces the file while the window is open.
  const replaced = await page.request.post(`/api/files-spaces/${filesSpaceId}/files`, {
    data: { folderId, name: "plan.txt", content: "Their change\n", onClash: "replace" },
  });
  expect(replaced.ok(), await replaced.text()).toBe(true);

  await window.getByRole("button", { name: "Save", exact: true }).click();
  await expect(window).toContainText("plan.txt wasn't saved");
  await expect(window).toContainText("changed since you read it");
  await expect(editor(window)).toHaveValue("My edit\n");
  await screenshotScenario(page, "files-space-editing-conflict");

  await window.getByRole("button", { name: "Read it again", exact: true }).click();
  await expect(window).toContainText("Read it again?");
  await window.locator(".dialog-bar").getByRole("button", { name: "Read it again" }).click();
  await expect(editor(window)).toHaveValue("Their change\n");

  await editor(window).fill("Their change, and mine\n");
  await window.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByText("plan.txt saved. The earlier copy is one of its versions."),
  ).toBeVisible();
  await window.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("region", { name: "Versions" })).toContainText("Versions · 2");
});
