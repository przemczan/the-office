import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { projectSchema, taskSchema, type NewProject, type Project } from "@the-office/contracts";
import {
  createTemporaryRepositoryWithRemote,
  type TemporaryRepositoryWithRemote,
} from "./temporary-repository.ts";

// The Task page of a Project whose remote never answers. The browser keeps at most 6 connections
// to The Office over HTTP/1.1, shared by its tabs, so one request held by a fetch in each of 6
// tabs leaves the next tab blank.
const TABS = 8;
const KNOWN_BRANCH = "release/next";

let repository: TemporaryRepositoryWithRemote;

test.beforeAll(async () => {
  repository = await createTemporaryRepositoryWithRemote();
  execFileSync("git", ["branch", KNOWN_BRANCH], { cwd: repository.path });
});

test.afterAll(async () => {
  // Ends the fetches still hanging, so the folder can be removed.
  await writeFile(path.join(repository.folder, "release"), "");
  await repository.remove();
});

/** Every fetch of the remote waits until the file `release` is there. */
async function hangTheRemote(): Promise<void> {
  const uploadPack = path.join(repository.folder, "hanging-upload-pack.sh");
  await writeFile(
    uploadPack,
    `#!/bin/sh\nwhile [ -d "${repository.folder}" ] && [ ! -e "${repository.folder}/release" ]; do sleep 0.2; done\nexec git-upload-pack "$@"\n`,
    { mode: 0o755 },
  );
  execFileSync("git", ["config", "remote.origin.uploadpack", uploadPack], {
    cwd: repository.path,
  });
}

async function addedProject(page: Page): Promise<Project> {
  const { retry } = test.info();
  const newProject: NewProject = {
    name: retry === 0 ? "Slow remote" : `Slow remote (try ${retry + 1})`,
    path: repository.path,
    baseBranch: "main",
    mark: { label: "SR", colour: "teal" },
    installCommand: "npm ci",
    commands: [
      {
        key: "build",
        name: "Build",
        kind: "build",
        commandLine: "npm run build",
        rerunCommandLine: "",
      },
      {
        key: "lint",
        name: "Lint",
        kind: "lint",
        commandLine: "npm run lint",
        rerunCommandLine: "",
      },
      { key: "test", name: "Test", kind: "test", commandLine: "npm test", rerunCommandLine: "" },
    ],
    installInputs: [],
    publishingMode: "push-and-pull-request",
    defaultPipeline: "full",
  };
  const response = await page.request.post("/api/projects", { data: newProject });
  expect(response.status()).toBe(201);
  return projectSchema.parse(await response.json());
}

test("Task pages open in many tabs, and a known Target branch is chosen, while the remote never answers", async ({
  page,
  context,
}) => {
  const project = await addedProject(page);
  await hangTheRemote();

  for (let tab = 1; tab <= TABS; tab += 1) {
    const created = await page.request.post("/api/tasks", {
      data: { title: `Slow remote Task ${tab}`, projectId: project.id, priority: "normal" },
    });
    expect(created.status()).toBe(201);
    const task = taskSchema.parse(await created.json());
    const taskPage = tab === 1 ? page : await context.newPage();
    await taskPage.goto(`/tasks/${task.id}`, { waitUntil: "commit" });
    const publishesInto = taskPage.getByRole("region", { name: "Publishes into" });
    await expect(publishesInto.getByRole("button", { name: "Change" })).toBeVisible();
  }

  const publishesInto = page.getByRole("region", { name: "Publishes into" });
  await publishesInto.getByRole("button", { name: "Change" }).click();
  await expect(publishesInto.getByText("Fetching branches…")).toBeVisible();
  await publishesInto.getByRole("combobox", { name: "Target branch" }).click();
  await page.getByRole("option", { name: KNOWN_BRANCH }).click();
  await expect(publishesInto.getByText("Fetching branches…")).toBeVisible();
  await publishesInto.getByRole("button", { name: "Save" }).click();
  await expect(publishesInto.getByRole("button", { name: "Change" })).toBeVisible();
  await expect(publishesInto).toContainText(KNOWN_BRANCH);
});
