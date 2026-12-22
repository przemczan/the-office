import { mkdirSync, rmSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  projectSchema,
  type FilesSpace,
  type NewProject,
  type Project,
} from "@the-office/contracts";
import { E2E_USER } from "./e2e-user.ts";
import { screenshotScenario } from "./task-screenshots.ts";
import {
  addLocalDiskFilesSpace,
  deleteIntoBin,
  makeFolderIn,
  writeFileIn,
  type SeededFilesSpace,
} from "./files-space.ts";
import { createTemporaryRepository } from "./temporary-repository.ts";

// The Files spaces page (docs/spec/screens/files-spaces.md) on local-disk Files spaces each test
// adds through the API under a name of its own, as every file runs on one Office: uploading by the
// picker and by a drop, a name already there, New folder, Rename, Move by the picker and by a drag,
// Delete with Undo, the Bin, the History tab, finding by name, a file's page, and Unreachable.

// Wide enough for the Places column beside the open Files space (narrower shows a select instead).
test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

/** A Files space of the test's own, on a new empty folder. */
async function newFilesSpace(page: Page, label: string): Promise<SeededFilesSpace> {
  return addLocalDiskFilesSpace(page.request, `${label} ${crypto.randomUUID().slice(0, 8)}`);
}

async function addedProject(page: Page, name: string, repositoryPath: string): Promise<Project> {
  const newProject: NewProject = {
    name,
    path: repositoryPath,
    baseBranch: "main",
    mark: { label: "SH", colour: "teal" },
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
    publishingMode: "merge",
    defaultPipeline: "full",
  };
  const added = await page.request.post("/api/projects", { data: newProject });
  expect(added.status(), await added.text()).toBe(201);
  return projectSchema.parse(await added.json());
}

const listing = (page: Page): Locator => page.getByRole("table", { name: "Files and folders" });

/** The listing's row of the file or folder named `name`. */
function row(page: Page, name: string): Locator {
  return listing(page)
    .getByTestId("files-space-row")
    .filter({ has: page.getByRole("link", { name, exact: true }) });
}

async function openFilesSpace(page: Page, filesSpace: FilesSpace): Promise<void> {
  await page.goto(`/files-spaces/${filesSpace.id}`);
  await expect(listing(page)).toBeVisible();
}

async function openRowMenu(page: Page, name: string): Promise<void> {
  await row(page, name)
    .getByRole("button", { name: `More for ${name}`, exact: true })
    .click();
}

const menuItem = (page: Page, name: string): Locator =>
  page.getByRole("menuitem", { name, exact: true });

const dialogNamed = (page: Page, title: string): Locator =>
  page.getByRole("dialog", { name: title });

interface TextFile {
  readonly name: string;
  readonly text: string;
}

function asPayload({ name, text }: TextFile) {
  return { name, mimeType: "text/plain", buffer: Buffer.from(text) };
}

async function uploadByPicker(page: Page, files: readonly TextFile[]): Promise<void> {
  await page.getByTestId("files-space-upload-files").setInputFiles(files.map(asPayload));
}

/** Drops files from the computer on `target`, as a drag from the desktop would. */
async function dropFiles(page: Page, target: Locator, files: readonly TextFile[]): Promise<void> {
  const dataTransfer = await page.evaluateHandle((dropped) => {
    const transfer = new DataTransfer();
    for (const { name, text } of dropped) {
      transfer.items.add(new File([text], name, { type: "text/plain" }));
    }
    return transfer;
  }, files);
  await target.dispatchEvent("dragover", { dataTransfer });
  await target.dispatchEvent("drop", { dataTransfer });
}

test.describe("uploading", () => {
  test("files uploaded by the picker and by a drop are listed in the folder shown @smoke", async ({
    page,
  }) => {
    const { filesSpace } = await newFilesSpace(page, "Uploads");
    await openFilesSpace(page, filesSpace);
    await expect(
      listing(page).getByText("This folder is empty. Drop files here, or use Upload."),
    ).toBeVisible();

    await uploadByPicker(page, [
      { name: "minutes.txt", text: "Minutes of the Monday meeting\n" },
      { name: "agenda.txt", text: "Agenda\n" },
    ]);
    await expect(row(page, "minutes.txt")).toBeVisible();
    await expect(row(page, "agenda.txt")).toBeVisible();
    await expect(page.getByRole("region", { name: "Files space progress" })).toContainText(
      "minutes.txt",
    );

    await dropFiles(page, listing(page), [{ name: "dropped.txt", text: "Dropped in\n" }]);
    await expect(row(page, "dropped.txt")).toBeVisible();
    await expect(listing(page).getByTestId("files-space-row")).toHaveCount(3);

    // A drop on a folder's row uploads into that folder.
    await makeFolderIn(page.request, filesSpace.id, "Inbox");
    await expect(row(page, "Inbox")).toBeVisible();
    await dropFiles(page, row(page, "Inbox"), [{ name: "into-inbox.txt", text: "Inbox\n" }]);
    await expect(row(page, "Inbox")).toContainText("1 item");
    await expect(row(page, "into-inbox.txt")).toHaveCount(0);
  });

  test("a name already there asks Keep both, Replace or Skip, and Replace keeps a version", async ({
    page,
  }) => {
    const { filesSpace } = await newFilesSpace(page, "Clashes");
    await writeFileIn(page.request, filesSpace.id, "notes.txt", "The first notes\n");
    await openFilesSpace(page, filesSpace);
    await expect(row(page, "notes.txt")).toBeVisible();
    const clash = dialogNamed(page, `notes.txt is already in ${filesSpace.name}`);
    const progress = page.getByRole("region", { name: "Files space progress" });

    // Keep both names the new one "notes (2).txt".
    await uploadByPicker(page, [{ name: "notes.txt", text: "Kept beside\n" }]);
    await expect(clash).toBeVisible();
    await expect(clash.getByRole("radio", { name: /^Keep both/ })).toBeChecked();
    await expect(clash.getByRole("radio", { name: /^Replace/ })).toBeVisible();
    await expect(clash.getByRole("radio", { name: /^Skip/ })).toBeVisible();
    await clash.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(clash).toBeHidden();
    await expect(row(page, "notes (2).txt")).toBeVisible();

    // Skip uploads nothing.
    await uploadByPicker(page, [{ name: "notes.txt", text: "Skipped\n" }]);
    await clash.getByRole("radio", { name: /^Skip/ }).check();
    await clash.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(clash).toBeHidden();
    await expect(progress.getByRole("listitem")).toHaveCount(2);
    await expect(progress.getByRole("listitem").last()).toContainText("Skipped");
    await expect(listing(page).getByTestId("files-space-row")).toHaveCount(2);

    // Replace puts the one there in the bin as a version of the file.
    await uploadByPicker(page, [{ name: "notes.txt", text: "The second notes\n" }]);
    await clash.getByRole("radio", { name: /^Replace/ }).check();
    await clash.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(clash).toBeHidden();
    await expect(page.getByRole("tab", { name: /^Bin/ })).toContainText("1");

    // The progress panel stays over the page's corner until it is closed.
    await progress.getByRole("button", { name: "Close", exact: true }).click();
    await expect(progress).toBeHidden();
    await row(page, "notes.txt").getByRole("link", { name: "notes.txt", exact: true }).click();
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview).toContainText("The second notes");
    const versions = page.getByRole("region", { name: "Versions" });
    await expect(versions).toContainText("Versions · 1");
    await versions.getByRole("button", { name: "Restore this version" }).click();
    const restore = dialogNamed(page, "Restore this version?");
    await restore.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(restore).toBeHidden();
    await expect(page.getByText("notes.txt restored to an earlier version")).toBeVisible();
    await expect(preview).toContainText("The first notes");
  });
});

test.describe("folders and names", () => {
  test("New folder makes a folder in the folder shown, and Rename renames it", async ({ page }) => {
    const { filesSpace } = await newFilesSpace(page, "Folders");
    await openFilesSpace(page, filesSpace);

    await page.getByRole("button", { name: "New folder", exact: true }).click();
    const newFolder = dialogNamed(page, `New folder in ${filesSpace.name}`);
    await newFolder.getByRole("textbox", { name: "Name" }).fill("Reports");
    await newFolder.getByRole("button", { name: "Make folder" }).click();
    await expect(newFolder).toBeHidden();
    await expect(row(page, "Reports")).toBeVisible();

    // A name the folder holds is refused before it is sent.
    await page.getByRole("button", { name: "New folder", exact: true }).click();
    await newFolder.getByRole("textbox", { name: "Name" }).fill("reports");
    await expect(newFolder.getByRole("button", { name: "Make folder" })).toBeDisabled();
    await newFolder.getByRole("button", { name: "Close (Esc)" }).click();
    await expect(newFolder).toBeHidden();

    await openRowMenu(page, "Reports");
    await menuItem(page, "Rename").click();
    const rename = dialogNamed(page, "Rename Reports");
    await rename.getByRole("textbox", { name: "Name" }).fill("Reports 2026");
    await rename.getByRole("button", { name: "Rename", exact: true }).click();
    await expect(rename).toBeHidden();
    await expect(page.getByText("Reports renamed to Reports 2026")).toBeVisible();
    await expect(row(page, "Reports 2026")).toBeVisible();
    await expect(row(page, "Reports")).toHaveCount(0);

    // Inside it, the folder bar names the path, and New folder makes the folder there.
    await row(page, "Reports 2026").getByRole("link", { name: "Reports 2026" }).click();
    const path = page.getByRole("navigation", { name: "Folder path" });
    await expect(path.getByRole("link", { name: filesSpace.name })).toBeVisible();
    await expect(path).toContainText("Reports 2026");
    await page.getByRole("button", { name: "New folder", exact: true }).click();
    const inside = dialogNamed(page, "New folder in Reports 2026");
    await inside.getByRole("textbox", { name: "Name" }).fill("March");
    await inside.getByRole("button", { name: "Make folder" }).click();
    await expect(row(page, "March")).toBeVisible();
  });

  test("picking rows shows the selection bar, and Clear ends it", async ({ page }) => {
    const { filesSpace } = await newFilesSpace(page, "Selecting");
    await writeFileIn(page.request, filesSpace.id, "one.txt", "One\n");
    await writeFileIn(page.request, filesSpace.id, "two.txt", "Two\n");
    await openFilesSpace(page, filesSpace);

    await page.getByRole("checkbox", { name: "Select one.txt", exact: true }).click();
    const selection = page.getByRole("toolbar", { name: "Selection" });
    await expect(selection).toContainText("1 selected");
    await expect(selection.getByRole("button", { name: "Download", exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: "Select two.txt", exact: true }).click();
    await expect(selection).toContainText("2 selected");
    await expect(selection.getByRole("button", { name: "Download as zip" })).toBeVisible();
    await expect(selection.getByRole("button", { name: "Move to…" })).toBeEnabled();
    await selection.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(selection).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Folder path" })).toBeVisible();
  });
});

test.describe("moving", () => {
  test("Move to… moves a file into the folder chosen in the picker", async ({ page }) => {
    const { filesSpace } = await newFilesSpace(page, "Moving");
    const archive = await makeFolderIn(page.request, filesSpace.id, "Archive");
    await writeFileIn(page.request, filesSpace.id, "plan.md", "The plan\n");
    await openFilesSpace(page, filesSpace);

    await openRowMenu(page, "plan.md");
    await menuItem(page, "Move to…").click();
    const picker = dialogNamed(page, "Move plan.md to…");
    await expect(picker.getByRole("navigation", { name: "Places" })).toBeVisible();
    const choose = picker.getByRole("button", { name: "Move here", exact: true });
    // Its own folder is where it is already.
    await expect(choose).toBeDisabled();
    await picker
      .getByRole("list", { name: `Folders in ${filesSpace.name}` })
      .getByRole("button", { name: "Archive", exact: true })
      .click();
    await expect(picker.getByRole("navigation", { name: "Folder" })).toContainText("Archive");
    await choose.click();
    await expect(picker).toBeHidden();
    await expect(page.getByText("1 item moved to Archive")).toBeVisible();
    await expect(row(page, "plan.md")).toHaveCount(0);

    await page.goto(`/files-spaces/${filesSpace.id}/folders/${archive.id}`);
    await expect(row(page, "plan.md")).toBeVisible();
  });

  test("dragging a row onto a folder's row moves it into that folder", async ({ page }) => {
    const { filesSpace } = await newFilesSpace(page, "Dragging");
    const drafts = await makeFolderIn(page.request, filesSpace.id, "Drafts");
    await writeFileIn(page.request, filesSpace.id, "budget.md", "The budget\n");
    await openFilesSpace(page, filesSpace);
    await expect(row(page, "budget.md")).toBeVisible();

    const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await row(page, "budget.md").dispatchEvent("dragstart", { dataTransfer });
    await row(page, "Drafts").dispatchEvent("dragover", { dataTransfer });
    await row(page, "Drafts").dispatchEvent("drop", { dataTransfer });
    await expect(page.getByText("1 item moved to Drafts")).toBeVisible();
    await expect(row(page, "budget.md")).toHaveCount(0);

    await page.goto(`/files-spaces/${filesSpace.id}/folders/${drafts.id}`);
    await expect(row(page, "budget.md")).toBeVisible();
  });
});

test.describe("deleting and the bin", () => {
  test("Delete moves a file to the bin, and the toast's Undo puts it back", async ({ page }) => {
    const { filesSpace } = await newFilesSpace(page, "Deleting");
    await writeFileIn(page.request, filesSpace.id, "old.md", "Old\n");
    await openFilesSpace(page, filesSpace);

    await openRowMenu(page, "old.md");
    await menuItem(page, "Delete").click();
    const confirm = dialogNamed(page, "Delete old.md?");
    await expect(confirm).toContainText(`It goes to the bin of ${filesSpace.name}`);
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(confirm).toBeHidden();
    const toast = page.getByRole("status").filter({ hasText: "old.md moved to the bin" });
    await expect(toast).toBeVisible();
    await expect(row(page, "old.md")).toHaveCount(0);

    await toast.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByText("1 item restored")).toBeVisible();
    await expect(row(page, "old.md")).toBeVisible();
  });

  test("the Bin restores one where it was and deletes another for good", async ({ page }) => {
    const { filesSpace } = await newFilesSpace(page, "Bin");
    const kept = await writeFileIn(page.request, filesSpace.id, "kept.md", "Kept\n");
    const gone = await writeFileIn(page.request, filesSpace.id, "gone.md", "Gone\n");
    await deleteIntoBin(page.request, filesSpace.id, kept.id);
    await deleteIntoBin(page.request, filesSpace.id, gone.id);

    await page.goto(`/files-spaces/${filesSpace.id}/bin`);
    const bin = page.getByRole("region", { name: "Bin", exact: true });
    await expect(bin).toContainText("kept.md");
    await expect(bin).toContainText("gone.md");

    await bin.getByRole("button", { name: "Restore kept.md", exact: true }).click();
    await expect(page.getByText("1 item restored")).toBeVisible();
    await expect(bin).not.toContainText("kept.md");

    await bin.getByRole("button", { name: "More for gone.md", exact: true }).click();
    await menuItem(page, "Delete for good").click();
    const forGood = dialogNamed(page, "Delete 1 item for good?");
    await forGood.getByRole("button", { name: "Delete for good", exact: true }).click();
    await expect(forGood).toBeHidden();
    await expect(page.getByText("1 item deleted for good")).toBeVisible();
    await expect(
      page.getByText(`The bin is empty. What is deleted in ${filesSpace.name}`),
    ).toBeVisible();

    await page.getByRole("tab", { name: "Files", exact: true }).click();
    await expect(row(page, "kept.md")).toBeVisible();
    await expect(row(page, "gone.md")).toHaveCount(0);
  });
});

test("the History tab lists the changes by day, and narrows to a folder", async ({ page }) => {
  const { filesSpace } = await newFilesSpace(page, "History");
  const specs = await makeFolderIn(page.request, filesSpace.id, "Specs");
  await writeFileIn(page.request, filesSpace.id, "spec.md", "The spec\n", specs.id);
  await writeFileIn(page.request, filesSpace.id, "elsewhere.md", "Elsewhere\n");
  await openFilesSpace(page, filesSpace);

  await page.getByRole("tab", { name: "History", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}/history$`));
  const changes = page.getByRole("region", { name: "Changes" });
  // A day's heading each; the changes may straddle midnight, so the entries are what is checked.
  await expect(changes.getByRole("heading", { level: 3 }).first()).toBeVisible();
  await expect(changes).toContainText(`${E2E_USER.name} made the folder Specs`);
  await expect(changes.getByRole("link", { name: "spec.md" })).toBeVisible();
  await expect(changes.getByRole("link", { name: "elsewhere.md" })).toBeVisible();

  await page.getByRole("tab", { name: "Files", exact: true }).click();
  await openRowMenu(page, "Specs");
  await menuItem(page, "History").click();
  await expect(page).toHaveURL(new RegExp(`/history\\?folder=${specs.id}$`));
  const narrowed = page.getByRole("group", { name: "Narrowed to" });
  await expect(narrowed).toContainText("In Specs and below");
  await expect(changes.getByRole("link", { name: "spec.md" })).toBeVisible();
  await expect(changes.getByRole("link", { name: "elsewhere.md" })).toHaveCount(0);

  await narrowed.getByRole("button", { name: "Show the whole Files space" }).click();
  await expect(narrowed).toBeHidden();
  await expect(changes.getByRole("link", { name: "elsewhere.md" })).toBeVisible();
});

/** A file named by a word of the test's own, in a folder Guides, as every file runs on one Office. */
async function fileToFind(page: Page, label: string) {
  const seeded = await newFilesSpace(page, label);
  const word = `ledger${crypto.randomUUID().slice(0, 8)}`;
  const guides = await makeFolderIn(page.request, seeded.filesSpace.id, "Guides");
  const file = await writeFileIn(
    page.request,
    seeded.filesSpace.id,
    `${word} notes.md`,
    "# Notes\n",
    guides.id,
  );
  return { filesSpace: seeded.filesSpace, word, file };
}

test.describe("finding by name", () => {
  test("the folder bar's Find by name lists the matches with where they are, and opens one", async ({
    page,
  }) => {
    const { filesSpace, word, file } = await fileToFind(page, "Find by name");
    await openFilesSpace(page, filesSpace);
    await expect(row(page, "Guides")).toBeVisible();

    await page.getByRole("searchbox", { name: "Find by name" }).fill(word);

    await expect(row(page, file.name)).toBeVisible();
    await expect(row(page, "Guides")).toHaveCount(0);
    await expect(row(page, file.name)).toContainText(`${filesSpace.name} › Guides`);
    await expect(
      page.getByText("Names only, as of each folder's last listing or Rescan."),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`\\?q=${word}`));
    await screenshotScenario(page, "files-space-find-by-name");

    // Esc brings the folder back.
    await page.getByRole("searchbox", { name: "Find by name" }).press("Escape");
    await expect(row(page, "Guides")).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Find by name" })).toHaveValue("");

    await page.getByRole("searchbox", { name: "Find by name" }).fill(word);
    await row(page, file.name).getByRole("link", { name: file.name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}/files/${file.id}$`));
    await expect(page.getByRole("heading", { name: file.name, level: 2 })).toBeVisible();
  });

  test("the top bar's search finds a file under Files and opens its page @smoke", async ({
    page,
  }) => {
    const { filesSpace, word, file } = await fileToFind(page, "Top bar find");
    await page.goto("/");
    const search = page.getByRole("combobox", { name: "Search The Office" });

    await search.fill(word);

    const files = page.getByRole("group", { name: "Files" });
    const option = files.getByRole("option", { name: new RegExp(file.name) });
    await expect(option).toContainText(`${filesSpace.name} › Guides`);
    await screenshotScenario(page, "top-bar-search-files");
    await option.click();
    await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}/files/${file.id}$`));
    await expect(page.getByRole("heading", { name: file.name, level: 2 })).toBeVisible();
  });
});

test("a file's page shows its Preview, Details, Linked from, Versions and History @smoke", async ({
  page,
}) => {
  const { filesSpace } = await newFilesSpace(page, "File page");
  const guides = await makeFolderIn(page.request, filesSpace.id, "Guides");
  const file = await writeFileIn(
    page.request,
    filesSpace.id,
    "readme.md",
    "# Read me\nThe second line\n",
    guides.id,
  );
  await page.goto(`/files-spaces/${filesSpace.id}/folders/${guides.id}`);
  await row(page, "readme.md").getByRole("link", { name: "readme.md", exact: true }).click();

  await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}/files/${file.id}$`));
  await expect(page.getByRole("heading", { name: "readme.md", level: 2 })).toBeVisible();
  const path = page.getByRole("navigation", { name: "Folder path" });
  await expect(path.getByRole("link", { name: filesSpace.name })).toBeVisible();
  await expect(path.getByRole("link", { name: "Guides" })).toBeVisible();

  const actions = page.getByRole("group", { name: "File actions" });
  await expect(actions.getByRole("button", { name: "Open", exact: true })).toBeVisible();
  await expect(actions.getByRole("link", { name: "Download" })).toHaveAttribute(
    "href",
    `/api/files-spaces/${filesSpace.id}/entries/${file.id}/content?download=true`,
  );
  await expect(actions.getByRole("button", { name: "More", exact: true })).toBeVisible();

  await expect(page.getByRole("region", { name: "Preview" })).toContainText("The second line");
  const details = page.getByRole("region", { name: "Details" });
  await expect(details).toContainText(filesSpace.name);
  await expect(details).toContainText("Guides/readme.md");
  await expect(details).toContainText("Text file");
  await expect(page.getByRole("region", { name: "Linked from" })).toContainText(
    "Nothing links it yet.",
  );
  await expect(page.getByRole("region", { name: "Versions" })).toContainText("No earlier version.");
  const history = page.getByRole("region", { name: "History", exact: true });
  await expect(history).toContainText("readme.md");

  await history.getByRole("link", { name: "All of its History" }).click();
  await expect(page).toHaveURL(new RegExp(`/history\\?file=${file.id}$`));
  await expect(page.getByRole("group", { name: "Narrowed to" })).toContainText("Only readme.md");

  // Open shows the whole file in the app.
  await page.goBack();
  await actions.getByRole("button", { name: "Open", exact: true }).click();
  await expect(dialogNamed(page, "readme.md")).toContainText("The second line");
});

test("the Places mark the open one, a folder inside a Project space as that Project's, with Open in Settings in view", async ({
  page,
}) => {
  const repository = await createTemporaryRepository();
  try {
    const { filesSpace } = await newFilesSpace(page, "Places");
    const projectFolder = await makeFolderIn(page.request, filesSpace.id, "Shelf");
    const inside = await makeFolderIn(page.request, filesSpace.id, "Drafts", projectFolder.id);
    for (let index = 1; index <= 30; index += 1) {
      await makeFolderIn(page.request, filesSpace.id, `Folder ${index}`);
    }
    const project = await addedProject(
      page,
      `Shelved ${crypto.randomUUID().slice(0, 8)}`,
      repository.path,
    );
    const set = await page.request.put(`/api/projects/${project.id}/project-space`, {
      data: { projectSpace: { filesSpaceId: filesSpace.id, folderId: projectFolder.id } },
    });
    expect(set.ok(), await set.text()).toBe(true);

    await openFilesSpace(page, filesSpace);
    const places = page.getByRole("navigation", { name: "Places" });
    const filesSpaceRow = places.getByRole("link", { name: filesSpace.name, exact: true });
    const projectRow = places.getByRole("link", { name: project.name, exact: true });
    await expect(filesSpaceRow).toHaveAttribute("aria-current", "page");
    await expect(projectRow).not.toHaveAttribute("aria-current");

    const inSettings = page
      .locator(".section-foot")
      .getByRole("link", { name: "Open in Settings" });
    await page
      .locator(".shell-main")
      .evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect(page.locator(".files-space-head")).not.toBeInViewport();
    await expect(inSettings).toBeInViewport({ ratio: 1 });
    await expect(filesSpaceRow).toBeInViewport();

    await page.goto(`/files-spaces/${filesSpace.id}/folders/${inside.id}`);
    await expect(projectRow).toHaveAttribute("aria-current", "page");
    await expect(filesSpaceRow).not.toHaveAttribute("aria-current");
    await screenshotScenario(page, "files-spaces-places");
  } finally {
    await repository.remove();
  }
});

test("a Files space whose folder has gone is Unreachable until it is back and Try again", async ({
  page,
}) => {
  const { filesSpace, folder } = await newFilesSpace(page, "Unreachable");
  await writeFileIn(page.request, filesSpace.id, "still-here.md", "Still here\n");
  await openFilesSpace(page, filesSpace);
  await expect(row(page, "still-here.md")).toBeVisible();

  rmSync(folder, { recursive: true, force: true });
  await page.getByRole("button", { name: "More", exact: true }).click();
  await menuItem(page, "Rescan").click();
  const band = page.getByRole("alert").filter({ hasText: `${filesSpace.name} can't be reached` });
  await expect(band).toBeVisible();
  await expect(band).toContainText("Since ");
  await expect(page.getByRole("button", { name: "New folder", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Upload", exact: true })).toBeDisabled();
  await expect(
    page.getByRole("navigation", { name: "Places" }).getByRole("link", { name: filesSpace.name }),
  ).toBeVisible();

  // Try again while the folder is still gone keeps it Unreachable, once the check has answered.
  const checked = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/files-spaces/${filesSpace.id}/connection-check`) &&
      response.request().method() === "POST",
  );
  await band.getByRole("button", { name: "Try again" }).click();
  await checked;
  await expect(band).toBeVisible();
  await expect(band.getByRole("button", { name: "Try again" })).toBeEnabled();

  mkdirSync(folder, { recursive: true });
  await band.getByRole("button", { name: "Try again" }).click();
  await expect(band).toBeHidden();
  await expect(page.getByRole("button", { name: "New folder", exact: true })).toBeEnabled();
});
