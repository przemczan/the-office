import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import {
  attachmentListSchema,
  filesSpaceLinkListSchema,
  ideaSchema,
  projectSchema,
  taskSchema,
  type Attachment,
  type FilesSpace,
  type FilesSpaceEntry,
  type NewProject,
  type Project,
  type Task,
} from "@the-office/contracts";
import { addLocalDiskFilesSpace, deleteIntoBin, makeFolderIn, writeFileIn } from "./files-space.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// Files space links on work (docs/spec/screens/task-page.md, "Files space links";
// docs/spec/screens/files-space-picker.md): Attach links and copies from a Files space, a link's
// state once its file is in the bin, Remove a link, an Idea's link moving to the Task it is shaped
// into, Save to a Files space from the document window, and a file mentioned in a Description.
// Each test makes its own Project, Task and Files space through the API, named in full, as every
// file runs on one Office; nobody is hired, so no Task starts and no session opens.

// Wide enough for the picker's Places column beside its folder (narrower shows one at a time).
test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

let repository: TemporaryRepository;

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

/** A short suffix that keeps a test's names its own, a retry's too. */
function unique(): string {
  return crypto.randomUUID().slice(0, 8);
}

async function addedProject(request: APIRequestContext, name: string): Promise<Project> {
  const newProject: NewProject = {
    name,
    path: repository.path,
    baseBranch: "main",
    mark: { label: "FL", colour: "teal" },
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
  };
  const added = await request.post("/api/projects", { data: newProject });
  expect(added.status(), await added.text()).toBe(201);
  return projectSchema.parse(await added.json());
}

/** A Task in Backlog of a Project of its own. */
async function taskInBacklog(request: APIRequestContext, title: string): Promise<Task> {
  const project = await addedProject(request, `${title} work`);
  const created = await request.post("/api/tasks", {
    data: { title, projectId: project.id, priority: "normal" },
  });
  expect(created.status(), await created.text()).toBe(201);
  return taskSchema.parse(await created.json());
}

async function newFilesSpace(request: APIRequestContext, label: string): Promise<FilesSpace> {
  const { filesSpace } = await addLocalDiskFilesSpace(request, `${label} ${unique()}`);
  return filesSpace;
}

/** Links files of a Files space to the Task, as Attach links does. */
async function linkToTask(
  request: APIRequestContext,
  task: Task,
  entries: readonly FilesSpaceEntry[],
): Promise<void> {
  const linked = await request.post(`/api/tasks/${task.id}/attachments/files-space-links`, {
    data: {
      entries: entries.map(({ filesSpaceId, id }) => ({ filesSpaceId, entryId: id })),
    },
  });
  expect(linked.ok(), await linked.text()).toBe(true);
}

async function attachmentsOf(request: APIRequestContext, path: string): Promise<Attachment[]> {
  const read = await request.get(`/api${path}/attachments`);
  expect(read.ok(), await read.text()).toBe(true);
  return attachmentListSchema.parse(await read.json());
}

/** The Task page's Attachments tab. */
async function openAttachments(page: Page, task: Task): Promise<Locator> {
  await page.goto(`/tasks/${task.id}`);
  await page.getByRole("tab", { name: "Attachments" }).click();
  const attachments = page.getByRole("region", { name: "Attachments", exact: true });
  await expect(attachments).toBeVisible();
  return attachments;
}

/** The chip of the Attachment named `name`. */
function chip(within: Locator, name: string): Locator {
  return within
    .locator(".attachment-chip")
    .filter({ has: within.page().getByText(name, { exact: true }) });
}

/** Add › From a Files space on the Task's Attachments: the picker's window. */
async function openAttachPicker(page: Page, attachments: Locator): Promise<Locator> {
  await attachments.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: "From a Files space" }).click();
  const picker = page.getByRole("dialog", { name: "Attach from a Files space" });
  await expect(picker).toBeVisible();
  return picker;
}

/** Opens the Files space from the picker's Places, then its folder `folderName` from the root. */
async function openFolderInPicker(
  picker: Locator,
  filesSpace: FilesSpace,
  folderName: string,
): Promise<Locator> {
  await picker
    .getByRole("navigation", { name: "Places" })
    .getByRole("button", { name: filesSpace.name, exact: true })
    .click();
  await picker
    .getByRole("list", { name: `Folders in ${filesSpace.name}` })
    .getByRole("button", { name: folderName, exact: true })
    .click();
  const listing = picker.getByRole("list", { name: `Folders in ${folderName}` });
  await expect(listing).toBeVisible();
  return listing;
}

const toasts = (page: Page): Locator => page.locator(".toasts");

test("the user attaches links and a copy to a Task from a Files space with the picker @smoke", async ({
  page,
}) => {
  const task = await taskInBacklog(page.request, `Attach from a Files space ${unique()}`);
  const filesSpace = await newFilesSpace(page.request, "Attached files");
  const specs = await makeFolderIn(page.request, filesSpace.id, "Specs");
  await writeFileIn(page.request, filesSpace.id, "brief.md", "# Brief\n", specs.id);
  await writeFileIn(page.request, filesSpace.id, "budget.txt", "Budget\n", specs.id);
  await writeFileIn(page.request, filesSpace.id, "minutes.txt", "Minutes\n", specs.id);

  const attachments = await openAttachments(page, task);
  const picker = await openAttachPicker(page, attachments);
  await expect(picker.getByRole("button", { name: "Attach links" })).toBeDisabled();
  const listing = await openFolderInPicker(picker, filesSpace, "Specs");
  for (const name of ["brief.md", "budget.txt", "minutes.txt"]) {
    await listing.getByRole("checkbox", { name: `Pick ${name}` }).click();
  }
  const picked = picker.getByRole("group", { name: "Picked" });
  await expect(picked).toContainText("3 picked");

  // The strip leaves one out again.
  await picked.getByRole("button", { name: "Leave out minutes.txt" }).click();
  await expect(picked).toContainText("2 picked");
  await expect(listing.getByRole("checkbox", { name: "Pick minutes.txt" })).not.toBeChecked();
  await expect(listing.getByRole("checkbox", { name: "Pick brief.md" })).toBeChecked();
  await picker.getByRole("button", { name: "Attach 2 links", exact: true }).click();
  await expect(picker).toBeHidden();
  await expect(toasts(page)).toContainText("2 links attached");

  // Each link names where its file is.
  for (const name of ["brief.md", "budget.txt"]) {
    await expect(chip(attachments, name)).toContainText(`${filesSpace.name} › Specs`);
  }

  // The picker starts again in the folder Attach used last, and copies are files of the Task.
  const again = await openAttachPicker(page, attachments);
  const sameFolder = again.getByRole("list", { name: "Folders in Specs" });
  await sameFolder.getByRole("checkbox", { name: "Pick minutes.txt" }).click();
  await again.getByRole("button", { name: "Attach copies", exact: true }).click();
  await expect(again).toBeHidden();
  await expect(toasts(page)).toContainText("1 copy attached");
  await expect(chip(attachments, "minutes.txt")).toContainText(
    `Copied from ${filesSpace.name} › Specs › minutes.txt`,
  );
  await expect(page.getByRole("tab", { name: "Attachments" })).toContainText("3");

  const attached = await attachmentsOf(page.request, `/tasks/${task.id}`);
  expect(attached.map(({ kind, name }) => [kind, name]).toSorted()).toEqual([
    ["file", "minutes.txt"],
    ["files-space-link", "brief.md"],
    ["files-space-link", "budget.txt"],
  ]);
});

test("a link whose file went to the bin says until when it stays there", async ({ page }) => {
  const task = await taskInBacklog(page.request, `Link to a binned file ${unique()}`);
  const filesSpace = await newFilesSpace(page.request, "Binned links");
  const sketch = await writeFileIn(page.request, filesSpace.id, "sketch.md", "# Sketch\n");
  await linkToTask(page.request, task, [sketch]);

  const attachments = await openAttachments(page, task);
  const linked = chip(attachments, "sketch.md");
  await expect(linked).toContainText(filesSpace.name);
  await expect(linked).not.toContainText("In the bin");

  await deleteIntoBin(page.request, filesSpace.id, sketch.id);
  await page.reload();
  await page.getByRole("tab", { name: "Attachments" }).click();
  await expect(linked).toContainText(/In the bin until \S/);
  await expect(linked).toContainText(filesSpace.name);
});

test("removing a link from the Task leaves its file in the Files space", async ({ page }) => {
  const task = await taskInBacklog(page.request, `Remove a link ${unique()}`);
  const filesSpace = await newFilesSpace(page.request, "Removed links");
  const agenda = await writeFileIn(page.request, filesSpace.id, "agenda.md", "# Agenda\n");
  await linkToTask(page.request, task, [agenda]);

  const attachments = await openAttachments(page, task);
  await chip(attachments, "agenda.md")
    .getByRole("button", { name: /^agenda\.md/ })
    .click();
  const window = page.getByRole("dialog", { name: "agenda.md" });
  await window.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(window).toContainText("Remove “agenda.md” for good?");
  await expect(window).toContainText("The file stays in its Files space.");
  await window.getByRole("button", { name: "Remove the link" }).click();
  await expect(toasts(page)).toContainText("Attachment removed");
  await expect(window).toBeHidden();
  await expect(chip(attachments, "agenda.md")).toHaveCount(0);
  await expect(attachments.getByText("None", { exact: true })).toBeVisible();

  expect(await attachmentsOf(page.request, `/tasks/${task.id}`)).toEqual([]);
  const read = await page.request.get(
    `/api/files-space-entries?ids=${encodeURIComponent(`${filesSpace.id}:${agenda.id}`)}`,
  );
  expect(read.ok(), await read.text()).toBe(true);
  const [link] = filesSpaceLinkListSchema.parse(await read.json());
  expect(link?.link.state).toBe("there");
});

test("a link attached to an Idea moves to the Task it is shaped into", async ({ page }) => {
  const suffix = unique();
  const project = await addedProject(page.request, `Idea links ${suffix}`);
  const title = `Shape an Idea with a link ${suffix}`;
  const captured = await page.request.post("/api/ideas", {
    data: { title, notes: "", projectId: project.id },
  });
  expect(captured.status(), await captured.text()).toBe(201);
  const idea = ideaSchema.parse(await captured.json());
  const filesSpace = await newFilesSpace(page.request, "Idea links");
  const drafts = await makeFolderIn(page.request, filesSpace.id, "Drafts");
  await writeFileIn(page.request, filesSpace.id, "outline.md", "# Outline\n", drafts.id);

  await page.goto("/work/ideas");
  const card = page.getByRole("article", { name: title });
  await card.getByRole("button", { name: `More for ${title}` }).click();
  await page.getByRole("menu").getByRole("button", { name: "Attach from a Files space…" }).click();
  const picker = page.getByRole("dialog", { name: "Attach from a Files space" });
  const listing = await openFolderInPicker(picker, filesSpace, "Drafts");
  await listing.getByRole("checkbox", { name: "Pick outline.md" }).click();
  await picker.getByRole("button", { name: "Attach 1 link", exact: true }).click();
  await expect(picker).toBeHidden();
  await expect(toasts(page)).toContainText("1 link attached");
  await expect(chip(card, "outline.md")).toContainText(`${filesSpace.name} › Drafts`);

  // Shaping into a Task in Backlog opens no session, so this file may shape it.
  await card.getByRole("button", { name: "Shape into a Task", exact: true }).click();
  await expect(toasts(page)).toContainText(`${title} is a Task in Backlog.`);
  const shaped = ideaSchema.parse(await (await page.request.get(`/api/ideas/${idea.id}`)).json());
  expect(shaped.state).toBe("shaped");
  const taskId = shaped.taskId ?? "";
  expect(taskId).not.toBe("");

  await page.goto(`/tasks/${taskId}`);
  await page.getByRole("tab", { name: "Attachments" }).click();
  const attachments = page.getByRole("region", { name: "Attachments", exact: true });
  await expect(chip(attachments, "outline.md")).toContainText(`${filesSpace.name} › Drafts`);
  const moved = await attachmentsOf(page.request, `/tasks/${taskId}`);
  expect(moved.map(({ kind, name }) => [kind, name])).toEqual([["files-space-link", "outline.md"]]);
});

test("the document window saves a Task's file to a Files space, and its notice opens it", async ({
  page,
}) => {
  const task = await taskInBacklog(page.request, `Save to a Files space ${unique()}`);
  const filesSpace = await newFilesSpace(page.request, "Saved files");
  await makeFolderIn(page.request, filesSpace.id, "Specs");
  const name = `decisions-${unique()}.md`;
  const uploaded = await page.request.post(
    `/api/tasks/${task.id}/attachments/files?${new URLSearchParams({ fileName: name, mediaType: "text/markdown" })}`,
    {
      headers: { "content-type": "application/octet-stream" },
      data: Buffer.from("# Decisions\n\nKeep the totals in cents.\n"),
    },
  );
  expect(uploaded.status(), await uploaded.text()).toBe(201);

  const attachments = await openAttachments(page, task);
  await attachments.getByRole("button", { name, exact: true }).click();
  const document = page.getByRole("dialog", { name });
  await expect(document).toContainText("Keep the totals in cents.");
  await document.getByRole("button", { name: "Save to a Files space" }).click();

  // The picker takes the window as a step.
  const save = page.getByRole("dialog", { name: "Save to a Files space" });
  await expect(save).toBeVisible();
  await save
    .getByRole("navigation", { name: "Places" })
    .getByRole("button", { name: filesSpace.name, exact: true })
    .click();
  await save
    .getByRole("list", { name: `Folders in ${filesSpace.name}` })
    .getByRole("button", { name: "Specs", exact: true })
    .click();
  await expect(save.getByRole("navigation", { name: "Folder", exact: true })).toContainText(
    "Specs",
  );
  await save.getByRole("button", { name: "Save here", exact: true }).click();
  await expect(toasts(page)).toContainText(`${name} saved to ${filesSpace.name} › Specs.`);

  // Back in the document window, which closes as ever.
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name })).toBeHidden();
  await toasts(page).getByRole("link", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}/files/[0-9a-f-]+$`));
  await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Preview" })).toContainText(
    "Keep the totals in cents.",
  );
});

test("a file mentioned with @ in a Task's Description shows as a chip that opens its page", async ({
  page,
}) => {
  const task = await taskInBacklog(page.request, `Mention a file ${unique()}`);
  const filesSpace = await newFilesSpace(page.request, "Mentioned files");
  const stem = `glossary-${unique()}`;
  const name = `${stem}.md`;
  const file = await writeFileIn(
    page.request,
    filesSpace.id,
    name,
    "# Glossary\n\nA Task is one piece of work.\n",
  );

  await page.goto(`/tasks/${task.id}`);
  const description = page
    .getByRole("region", { name: "Record" })
    .getByRole("region", { name: "Description" });
  await description.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = description.getByRole("textbox", { name: "Description" });
  await editor.fill("Words as in ");
  await editor.pressSequentially(`@${stem}`);
  const files = description.getByRole("group", { name: "Files" });
  const option = files.getByRole("option", { name: new RegExp(name) });
  await expect(option).toBeVisible();
  await expect(option).toContainText(filesSpace.name);
  await option.click();
  await expect(editor).toHaveValue(`Words as in @${name} `);
  await description.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();

  const mention = description.getByRole("link", { name });
  await expect(mention).toHaveClass(/record-mention/);
  await expect(description).toContainText(`Words as in ${name}`);
  await mention.click();
  await expect(page).toHaveURL(new RegExp(`/files-spaces/${filesSpace.id}/files/${file.id}$`));
  await expect(page.getByRole("region", { name: "Preview" })).toContainText(
    "A Task is one piece of work.",
  );
});
