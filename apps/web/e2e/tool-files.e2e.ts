import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import {
  expect,
  test,
  type APIRequestContext,
  type FrameLocator,
  type Locator,
  type Page,
} from "@playwright/test";
import { projectSchema, type FilesSpaceEntry } from "@the-office/contracts";
import { addLocalDiskFilesSpace, makeFolderIn, type SeededFilesSpace } from "./files-space.ts";
import { seedShelfTool, type ToolFiles } from "./shelf-tool.ts";
import { screenshotScenario } from "./task-screenshots.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// A tool's own folder of a Files space (docs/spec/2.19.1-tool-access.md, "Files"), from a call on its
// page to the file on the disk. The tools' folder is one for the Office, so one test walks through
// it all, and no other file's test may choose it.
test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });
test.setTimeout(180_000);

let repository: TemporaryRepository;

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

const unique = (name: string): string => `${name} ${crypto.randomUUID().slice(0, 8)}`;

const button = (within: Page | Locator | FrameLocator, name: string): Locator =>
  within.getByRole("button", { name, exact: true });

/** Its page makes the call written in the field, and shows the answer, or the refusal's code. */
const NOTEBOOK_FILES: ToolFiles = {
  "tool.json": JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "own-folder": { setting: "read-and-write", why: "To keep the reports." } },
    sites: {},
  }),
  "index.html": `<!doctype html>
<title>Notebook</title>
<link rel="stylesheet" href="office.css" />
<script src="office.js"></script>
<label>Call <input id="call" /></label>
<button id="make">Make it</button>
<pre id="answer"></pre>
<script type="module" src="notebook.js"></script>`,
  "notebook.js": `const answer = document.querySelector("#answer");
const shown = (value) => value instanceof Uint8Array ? new TextDecoder().decode(value) : value;
document.querySelector("#make").addEventListener("click", async () => {
  const { name, given } = JSON.parse(document.querySelector("#call").value);
  answer.textContent = "";
  answer.textContent = await office.files[name](...given).then(
    (value) => JSON.stringify(value ?? null, (_, each) => shown(each)),
    ({ code, message }) => code + ": " + message,
  );
});`,
};

function toolPage(page: Page, name: string): FrameLocator {
  return page.frameLocator(`iframe[title="${name}"]`);
}

/** Has the tool's open page make the call, and gives what it showed. */
async function call(page: Page, tool: string, name: string, ...given: unknown[]): Promise<string> {
  const frame = toolPage(page, tool);
  await frame.getByLabel("Call").fill(JSON.stringify({ name, given }));
  await button(frame, "Make it").click();
  await expect(frame.locator("#answer")).not.toHaveText("");
  return (await frame.locator("#answer").textContent()) ?? "";
}

function changeTagIn(answer: string): string {
  return (JSON.parse(answer) as { readonly changeTag: string }).changeTag;
}

async function projectWithSpaceAt(
  request: APIRequestContext,
  name: string,
  folder: FilesSpaceEntry,
): Promise<void> {
  const added = await request.post("/api/projects", {
    data: {
      path: repository.path,
      name,
      baseBranch: "main",
      mark: { label: "TF", colour: "teal" },
      installCommand: "",
      commands: [
        {
          key: "test",
          name: "Test",
          kind: "test",
          commandLine: "node --version",
          rerunCommandLine: "",
        },
      ],
      installInputs: [],
      publishingMode: "merge",
      defaultPipeline: "full",
    },
  });
  expect(added.status(), await added.text()).toBe(201);
  const { id } = projectSchema.parse(await added.json());
  const set = await request.put(`/api/projects/${id}/project-space`, {
    data: { projectSpace: { filesSpaceId: folder.filesSpaceId, folderId: folder.id } },
  });
  expect(set.ok(), await set.text()).toBe(true);
}

/** Opens the folder in the picker, from its Files space in Places. */
async function pickFolder(
  picker: Locator,
  { filesSpace }: SeededFilesSpace,
  folder: string,
): Promise<void> {
  await button(picker.getByRole("navigation", { name: "Places" }), filesSpace.name).click();
  await button(picker.getByRole("list", { name: `Folders in ${filesSpace.name}` }), folder).click();
  await expect(picker.getByRole("list", { name: `Folders in ${filesSpace.name}` })).toBeHidden();
}

test("a tool keeps files in its own folder alone, which follows its name and the tools' folder", async ({
  page,
}) => {
  const { request } = page;
  const nas = await addLocalDiskFilesSpace(request, unique("NAS"));
  const cloud = await addLocalDiskFilesSpace(request, unique("Cloud"));
  await makeFolderIn(request, nas.filesSpace.id, "tools");
  await makeFolderIn(request, cloud.filesSpace.id, "kept");
  const project = unique("Shop");
  await projectWithSpaceAt(
    request,
    project,
    await makeFolderIn(request, nas.filesSpace.id, "shop"),
  );
  const name = unique("Notebook");
  const toolId = await seedShelfTool({
    name,
    whatItDoes: "Keeps reports.",
    icon: "notebook-pen",
    versions: [{ changed: "Keeps reports.", files: NOTEBOOK_FILES }],
    lastWaits: true,
  });
  const onDisk = (...below: string[]): string => path.join(nas.folder, "tools", ...below);

  await test.step("allowed before a folder is chosen, it has none yet", async () => {
    await page.goto(`/tools/${toolId}`);
    await button(page, "Review").click();
    const review = page.getByRole("dialog", { name: "Allow access" });
    await expect(review.getByText("To keep the reports.")).toBeVisible();
    await screenshotScenario(page, "allow-access");
    await button(review, "Allow 1 and use version 1").click();
    await expect(review).toBeHidden();
    expect(await call(page, name, "list")).toMatch(/^files-not-set: /);
    await page.getByRole("tab", { name: "Data" }).click();
    await expect(page.getByText("No folder is chosen for tools yet")).toBeVisible();
    await screenshotScenario(page, "data-not-set");
    await page.getByRole("link", { name: "Choose one in Settings" }).click();
  });

  await test.step("a Project space can't be chosen; another folder can, and the tool's is made", async () => {
    await expect(page.getByText("No folder is chosen, so no tool keeps files.")).toBeVisible();
    await screenshotScenario(page, "settings-none-chosen");
    await button(page, "Choose a folder").click();
    const picker = page.getByRole("dialog", { name: "Choose the tools' folder" });
    await pickFolder(picker, nas, "shop");
    await expect(picker.getByRole("alert")).toContainText(
      `shop overlaps ${project}'s Project space`,
    );
    await expect(button(picker, "Use as the tools' folder")).toBeDisabled();
    await screenshotScenario(page, "settings-picker-refused");
    await pickFolder(picker, nas, "tools");
    await button(picker, "Use as the tools' folder").click();
    await expect(picker).toBeHidden();
    const rows = page.getByRole("list", { name: "Tools' folders" });
    await expect(rows.getByRole("link", { name, exact: true })).toBeVisible();
    expect(existsSync(onDisk(name))).toBe(true);
  });

  await test.step("it writes, lists, reads, moves and deletes there, and never loses a change", async () => {
    await page.goto(`/tools/${toolId}`);
    const written = changeTagIn(await call(page, name, "write", "reports/today.md", "# Monday\n"));
    expect(readFileSync(onDisk(name, "reports", "today.md"), "utf8")).toBe("# Monday\n");
    expect(await call(page, name, "write", "reports/today.md", "# Lost\n")).toMatch(
      /^changed-since: /,
    );
    const rewritten = changeTagIn(
      await call(page, name, "write", "reports/today.md", "# Tuesday\n", { changeTag: written }),
    );
    expect(JSON.parse(await call(page, name, "list", "reports"))).toMatchObject({
      entries: [{ path: "reports/today.md", kind: "file", size: 10, changeTag: rewritten }],
      next: null,
    });
    expect(JSON.parse(await call(page, name, "read", "reports/today.md"))).toMatchObject({
      bytes: "# Tuesday\n",
      size: 10,
    });
    expect(await call(page, name, "read", "../../shop/plan.md")).toMatch(/^wrong-call: /);
    const moved = changeTagIn(
      await call(page, name, "move", "reports/today.md", "old/tuesday.md", {
        changeTag: rewritten,
      }),
    );
    expect(existsSync(onDisk(name, "old", "tuesday.md"))).toBe(true);
    await call(page, name, "write", "notes.txt", "Kept\n");
    expect(await call(page, name, "delete", "old/tuesday.md", { changeTag: moved })).toBe("null");
    expect(existsSync(onDisk(name, "old", "tuesday.md"))).toBe(false);
    const bin = await request.get(`/api/files-spaces/${nas.filesSpace.id}/bin`);
    expect(await bin.text()).toContain("tuesday.md");
  });

  await test.step("its Data tab, Access tab and record show its folder and its changes", async () => {
    await page.goto(`/tools/${toolId}/data`);
    await expect(page.getByText(`${nas.filesSpace.name} › tools › ${name}`)).toBeVisible();
    await expect(
      page.getByText(/^1 file, .+ more in the bin\. There is no limit on it\.$/),
    ).toBeVisible();
    await screenshotScenario(page, "data-folder");
    await page.getByRole("tab", { name: "Access" }).click();
    await expect(page.getByText("Its folder:")).toBeVisible();
    await screenshotScenario(page, "access-files");
    await page.getByRole("tab", { name: "Record" }).click();
    await expect(page.getByRole("link", { name: /^Changed its files/ })).toContainText(
      "3 written, 1 moved, 1 deleted.",
    );
    await screenshotScenario(page, "record-files");
  });

  const renamed = unique("Report book");
  await test.step("the folder is renamed with the tool, and marked in its Files space", async () => {
    await button(page, "More actions").click();
    await page.getByRole("menuitem", { name: "Name and icon" }).click();
    const dialog = page.getByRole("dialog", { name: "Name and icon" });
    await dialog.getByLabel("Name", { exact: true }).fill(renamed);
    await button(dialog, "Save").click();
    await expect.poll(() => existsSync(onDisk(renamed, "notes.txt"))).toBe(true);
    expect(existsSync(onDisk(name))).toBe(false);

    await page.goto(`/files-spaces/${nas.filesSpace.id}`);
    await expect(
      page.getByLabel("The tools' folder, which holds a folder for each tool with files"),
    ).toBeVisible();
    await screenshotScenario(page, "files-space-tools-folder");
    await page.getByRole("link", { name: "tools", exact: true }).click();
    await expect(page.getByLabel(`${renamed} keeps its files here`)).toBeVisible();
    await screenshotScenario(page, "files-space-tool-folder");
    await button(page, `More for ${renamed}`).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText(
      `${renamed} keeps its files there, and can't read or write them while they are in the bin.`,
    );
    await screenshotScenario(page, "files-space-delete");
    await button(page.getByRole("dialog"), "Close").click();
  });

  await test.step("choosing a folder in another Files space moves the tool's there", async () => {
    await page.goto("/settings/tool-shelf");
    await expect(button(page, "Choose another")).toBeVisible();
    await screenshotScenario(page, "settings-chosen");
    await button(page, "Choose another").click();
    const picker = page.getByRole("dialog", { name: "Choose the tools' folder" });
    await pickFolder(picker, cloud, "kept");
    await button(picker, "Use as the tools' folder").click();
    const ask = page.getByRole("dialog", { name: "Move 1 tool's folder?" });
    await expect(ask).toContainText(`${cloud.filesSpace.name} › kept`);
    await screenshotScenario(page, "settings-ask");
    await button(ask, "Move it").click();
    await expect
      .poll(() => existsSync(path.join(cloud.folder, "kept", renamed, "notes.txt")))
      .toBe(true);
    await expect.poll(() => existsSync(onDisk(renamed))).toBe(false);
    await page.goto(`/tools/${toolId}`);
    expect(JSON.parse(await call(page, renamed, "read", "notes.txt"))).toMatchObject({
      bytes: "Kept\n",
    });
  });

  await test.step("a storage that doesn't answer refuses its calls until it is tried again", async () => {
    renameSync(cloud.folder, `${cloud.folder}-away`);
    expect(await call(page, renamed, "read", "notes.txt")).toMatch(/^files-unreachable: /);
    await page.goto(`/tools/${toolId}/data`);
    await expect(page.getByText(`${cloud.filesSpace.name} can't be reached`)).toBeVisible();
    await screenshotScenario(page, "data-unreachable");
    await page.goto("/settings/tool-shelf");
    await expect(button(page, "Try again")).toBeVisible();
    await screenshotScenario(page, "settings-unreachable");
    renameSync(`${cloud.folder}-away`, cloud.folder);
    await button(page, "Try again").click();
    await expect(button(page, "Try again")).toBeHidden();
    await page.goto(`/tools/${toolId}`);
    expect(await call(page, renamed, "read", "notes.txt")).toContain("Kept");
  });

  await test.step("a folder deleted outside The Office is made anew only when asked", async () => {
    rmSync(path.join(cloud.folder, "kept", renamed), { recursive: true });
    expect(await call(page, renamed, "read", "notes.txt")).toMatch(/^files-gone: /);
    await page.getByRole("tab", { name: "Data" }).click();
    await expect(page.getByText("Its folder is gone")).toBeVisible();
    await screenshotScenario(page, "data-gone");
    await button(page, "Make a new folder").click();
    await expect(page.getByText("Its folder is gone")).toBeHidden();
    await page.getByRole("tab", { name: "Tool", exact: true }).click();
    changeTagIn(await call(page, renamed, "write", "notes.txt", "Kept\n"));
  });

  await test.step("read only, it changes nothing", async () => {
    await page.getByRole("tab", { name: "Access" }).click();
    await page
      .getByRole("group", { name: "Files", exact: true })
      .getByRole("tab", { name: "Read only" })
      .click();
    await page.getByRole("tab", { name: "Tool", exact: true }).click();
    await expect
      .poll(() => call(page, renamed, "write", "more.txt", "More\n"))
      .toMatch(/^not-allowed: /);
    expect(await call(page, renamed, "read", "notes.txt")).toContain("Kept");
  });

  await test.step("removing its Files space forgets the folder and leaves the files", async () => {
    await page.goto("/settings/files-spaces");
    await page.getByText(cloud.filesSpace.name, { exact: true }).first().click();
    await button(page, "Remove").first().click();
    const removing = page.getByRole("dialog");
    await expect(removing).toContainText("1 tool keeps its files there.");
    await screenshotScenario(page, "settings-remove-files-space");
    await button(removing, "Remove").click();
    await expect(removing).toBeHidden();
    expect(existsSync(path.join(cloud.folder, "kept", renamed, "notes.txt"))).toBe(true);
    await page.goto("/settings/tool-shelf");
    await expect(page.getByText("No folder is chosen, so no tool keeps files.")).toBeVisible();
  });
});
