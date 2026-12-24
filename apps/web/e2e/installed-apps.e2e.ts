import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { projectSchema, type Project } from "@the-office/contracts";
import { addInstalledApp } from "./installed-apps.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// A Project's Installed apps (docs/spec/screens/project-page.md, "Installed apps"). No Server is
// connected to: each answers by how its address starts (installed-apps.ts).

test.use({ viewport: { width: 1600, height: 900 } });

let repository: TemporaryRepository;

test.beforeAll(async () => {
  repository = await createTemporaryRepository();
});

test.afterAll(async () => {
  await repository.remove();
});

const newName = (label: string): string => `${label}-${crypto.randomUUID().slice(0, 8)}`;
const button = (page: Page, name: string): Locator =>
  page.getByRole("button", { name, exact: true });
/** A tab of the open Installed app; the Project above it has tabs of the same names. */
const tab = (page: Page, name: string): Locator =>
  page.locator(".installed-app-tabs").getByRole("tab", { name });
const toast = (page: Page, words: string): Locator => page.locator(".toasts").getByText(words);

async function addProject(request: APIRequestContext): Promise<Project> {
  const added = await request.post("/api/projects", {
    data: {
      path: repository.path,
      name: newName("Installed"),
      baseBranch: "main",
      mark: { label: "IA", colour: "teal" },
      installCommand: "npm ci",
      commands: [
        { key: "test", name: "Test", kind: "test", commandLine: "npm test", rerunCommandLine: "" },
      ],
      installInputs: [],
      publishingMode: "push-and-pull-request",
      defaultPipeline: "full",
    },
  });
  expect(added.status(), await added.text()).toBe(201);
  return projectSchema.parse(await added.json());
}

async function setCommand(page: Page, operation: string, line: string): Promise<void> {
  await button(page, `Set ${operation}`).click();
  await page.getByRole("textbox", { name: "Command", exact: true }).fill(line);
  if (operation === "Status") {
    await page.getByRole("textbox", { name: "Healthy when it shows", exact: true }).fill("healthy");
  }
  await button(page, "Save").click();
  await expect(toast(page, `${operation} saved. Run the setup on the Server.`)).toBeVisible();
}

test(
  "a Server is added to a Project, its commands set and its setup checked, and it shows how it runs",
  { tag: "@smoke" },
  async ({ page }) => {
    const project = await addProject(page.request);
    const server = newName("home-server");
    await page.goto("/settings/servers/new");
    await page.getByRole("textbox", { name: "Name", exact: true }).fill(server);
    await page.getByRole("textbox", { name: "Address", exact: true }).fill("set-up.lan");
    await button(page, "Add and read its host key").click();
    await button(page, "They are the same").click();
    await expect(toast(page, "Host key confirmed.")).toBeVisible();

    await page.goto(`/projects/${project.id}/installed-apps`);
    await button(page, "Add an Installed app").click();
    const window = page.getByRole("dialog", { name: "Add an Installed app" });
    await window.getByLabel("Server", { exact: true }).selectOption({ label: server });
    await expect(window.getByRole("textbox", { name: "Name" })).toHaveValue(server);
    await window.getByRole("button", { name: "Add it", exact: true }).click();
    await expect(page.getByText("Get it running")).toBeVisible();

    await tab(page, "Commands").click();
    await setCommand(page, "Status", "shop status");
    await setCommand(page, "Logs", "journalctl -u shop -n 500");

    await tab(page, "Server setup").click();
    await button(page, "Check the setup").click();
    await expect(toast(page, "Set up.")).toBeVisible();

    await tab(page, "Overview").click();
    await expect(page.getByRole("group", { name: "Status output" })).toContainText("1.4.2");
    await expect(page.locator(".installed-app-head")).toContainText("Healthy");

    await tab(page, "Logs").click();
    const logs = page.getByRole("group", { name: "Logs" });
    await expect(logs).toContainText("password=[hidden]");
    await expect(logs).not.toContainText("not-for-the-page");

    await tab(page, "Record").click();
    await page.getByRole("button", { name: /Logs/ }).first().click();
    await expect(page.getByRole("dialog", { name: `Logs on ${server}` })).toContainText(
      "journalctl -u shop -n 500",
    );
    await expect(page).toHaveURL(/\/record\?run=/);

    await page.goto(`/projects/${project.id}`);
    await expect(
      page.getByRole("list", { name: `${project.name}'s Installed apps` }),
    ).toContainText("1.4.2");
  },
);

test("a Server that isn't set up or never answers says so, and an app is removed with its record kept", async ({
  page,
}) => {
  const project = await addProject(page.request);
  const bare = await addInstalledApp(page.request, project.id, newName("bare"), "bare.lan");
  await page.goto(`/projects/${project.id}/installed-apps/${bare.id}/server-setup`);
  await button(page, "Check the setup").click();
  await expect(toast(page, "Not set up.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Setup command" })).toContainText(bare.account);

  // A Server that never answered has no host key to confirm, so its address becomes one later.
  const down = await addInstalledApp(page.request, project.id, newName("down"), "down.lan");
  const moved = await page.request.put(`/api/servers/${down.server.id}`, {
    data: { name: down.server.name, address: "unreachable.lan", port: 22 },
  });
  expect(moved.ok(), await moved.text()).toBe(true);
  await page.goto(`/projects/${project.id}/installed-apps/${down.id}`);
  await expect(page.getByText(`${down.server.name} is Unreachable`)).toBeVisible();
  await expect(page.getByText("Nothing answers on port 22.")).toBeVisible();

  await page.goto(`/settings/servers/${bare.server.id}`);
  await expect(page.getByRole("list", { name: "Installed apps here" })).toContainText(bare.name);
  await expect(button(page, "Remove")).toBeDisabled();

  await page.goto(`/projects/${project.id}/installed-apps/${bare.id}`);
  await button(page, `Remove ${bare.name}`).click();
  await page
    .getByRole("dialog", { name: `Remove ${bare.name}?` })
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(toast(page, `${bare.name} was removed.`)).toBeVisible();
  await button(page, "1 removed app").click();
  await button(page, `${bare.name}'s record`).click();
  await expect(page.getByRole("dialog", { name: `${bare.name}'s record` })).toContainText(
    "Installed app",
  );
});

test("a command, a Text to hide and the Notes are changed, a line like a secret asked about once", async ({
  page,
}) => {
  const project = await addProject(page.request);
  const app = await addInstalledApp(page.request, project.id, newName("home"), "set-up.lan");
  await page.goto(`/projects/${project.id}/installed-apps/${app.id}/commands`);
  await setCommand(page, "Restart", "systemctl restart shop");
  await expect(page.getByRole("listitem", { name: "Restart" })).toContainText(
    "Not on the Server yet",
  );

  await button(page, "Add a text").click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("MQTT password");
  await page.getByLabel("Value").fill("tuna-basket-41");
  await button(page, "Add it").click();
  await expect(page.getByRole("list", { name: "Texts to hide" })).toContainText("MQTT password");

  await tab(page, "Notes").click();
  await button(page, "Edit").click();
  await page.getByRole("textbox", { name: "Notes" }).fill("## Quirks\n\npassword = tuna-basket-41");
  await button(page, "Save").click();
  await expect(page.getByText("Line 3 looks like a secret")).toBeVisible();
  await button(page, "Save it all the same").click();
  await expect(page.getByRole("heading", { name: "Quirks" })).toBeVisible();
});
