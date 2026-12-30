import { mkdirSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Response,
  type WebSocketRoute,
} from "@playwright/test";
import {
  filesSpaceSettingsSchema,
  pipelineSchema,
  projectPipelineSchema,
  projectSchema,
  stageTemplateListSchema,
  stageTemplateSchema,
  taskSchema,
  taskStagesSchema,
  type EngineSettings,
  type EngineChange,
  type EngineSettingsChange,
  type StandInPlace,
  type EngineWindowStart,
  type NewProject,
  type Pipeline,
  type Project,
  type ProjectPipeline,
  type Stage,
  type StageTemplate,
} from "@the-office/contracts";
import { addLocalDiskFilesSpace, writeFileIn } from "./files-space.ts";
import { E2E_OFFICE_DATA } from "./office-data.ts";
import { asOwnUser } from "./own-user.ts";
import { addedBasePipeline, addedProjectPipeline } from "./project-pipelines.ts";
import { createTemporaryRepository } from "./temporary-repository.ts";
import { screenshotScenario, TASK_SCREENSHOTS } from "./task-screenshots.ts";

/** Saved on every run, for a person to compare with the click-through's. */
const SCREENSHOTS = path.resolve(import.meta.dirname, "../e2e-results/screenshots");

/** A Task's screenshots for its review, kept by The Office across runs (git ignores it). */
test.use({ colorScheme: "light", viewport: { width: 1600, height: 900 } });

// The e2e files share one database: each limit is raised and put back, never lowered below its
// default, so no other file's Start is refused and no Thread starts fresh meanwhile.
test(
  "Office limits keeps the desks, the size threshold and the Archive period across reloads",
  { tag: "@smoke" },
  async ({ page }) => {
    await page.goto("/settings/office-limits");
    // At once is the tab Office limits opens on.
    await expect(page.getByRole("tab", { name: "At once" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const desks = page.getByRole("status", { name: "running Tasks at once" });
    const threshold = page.getByRole("status", { name: "the size threshold" });
    const archivePeriod = page.getByRole("status", { name: "the Archive period" });
    await expect(desks).toHaveText("3");
    await expect(page.getByRole("complementary", { name: "In use" })).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-settings-office-limits.png"),
    });
    await screenshotScenario(page, "office-limits-at-once", { fullPage: true });
    await page.getByRole("button", { name: "Raise running Tasks at once" }).click();
    await expect(desks).toHaveText("4");
    // The status strip's desks follow at once.
    await expect(page.getByText("/ 4", { exact: true })).toBeVisible();

    await openOfficeLimitsTab(page, "Context policy", "context-policy");
    await expect(threshold).toHaveText("30k");
    await screenshotScenario(page, "office-limits-context-policy", { fullPage: true });
    await page.getByRole("button", { name: "Raise the size threshold" }).click();
    await expect(threshold).toHaveText("35k");

    await openOfficeLimitsTab(page, "Keeping", "keeping");
    await expect(archivePeriod).toHaveText("30 days");
    await expect(
      page.getByText(
        "Done and Dropped Tasks finished longer ago than this are archived at the next daily run, including those already finished.",
      ),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-settings-office-limits-archive.png"),
    });
    await screenshotScenario(page, "office-limits-keeping", { fullPage: true });
    await page.getByRole("button", { name: "Raise the Archive period" }).click();
    await expect(archivePeriod).toHaveText("31 days");

    // The open tab is in the address, so a reload keeps it.
    await page.reload();
    await expect(archivePeriod).toHaveText("31 days");
    await page.getByRole("button", { name: "Lower the Archive period" }).click();
    await expect(archivePeriod).toHaveText("30 days");

    await page.goto("/settings/office-limits?tab=context-policy");
    await expect(threshold).toHaveText("35k");
    await page.getByRole("button", { name: "Lower the size threshold" }).click();
    await expect(threshold).toHaveText("30k");

    await openOfficeLimitsTab(page, "At once", "at-once");
    await expect(desks).toHaveText("4");
    await page.getByRole("button", { name: "Lower running Tasks at once" }).click();
    await expect(desks).toHaveText("3");
  },
);

/** Opens a tab of Office limits by its name and waits for the address to carry it. */
async function openOfficeLimitsTab(page: Page, name: string, tab: string): Promise<void> {
  // Not exact: a tab's dot adds its words to the name.
  await page.getByRole("tab", { name }).click();
  await expect(page).toHaveURL(new RegExp(`/settings/office-limits\\?tab=${tab}$`));
}

// Every Office setting is an Office action sharing its route's handler; the user's own save goes
// through the same route as before. The Office instructions are put back at the end.
test("Settings saves the Office instructions through their Office action's route, and an engine is removed by its removal route", async ({
  page,
}) => {
  const before = await (await page.request.get("/api/settings/office-instructions")).json();
  const saved = await page.request.put("/api/settings/office-instructions", {
    data: { officeInstructions: "# Office preferences\n\n- Use plain language." },
  });
  expect(saved.status()).toBe(200);
  expect((await saved.json()).officeInstructions).toBe(
    "# Office preferences\n\n- Use plain language.",
  );
  expect(
    (await (await page.request.get("/api/settings/office-instructions")).json()).officeInstructions,
  ).toBe("# Office preferences\n\n- Use plain language.");
  await page.request.put("/api/settings/office-instructions", {
    data: { officeInstructions: before.officeInstructions },
  });

  // The engine's old DELETE route is gone; removal is a POST with its own action.
  const gone = await page.request.delete("/api/settings/engines/no-such-engine");
  expect(gone.status()).toBe(404);
  const refused = await page.request.post("/api/settings/engines/no-such-engine/removal");
  expect(refused.status()).toBeGreaterThanOrEqual(400);
  expect(refused.status()).toBeLessThan(500);
});

test("the Settings menu stays in view beside a long section, and is a row above it on a narrow page", async ({
  page,
}) => {
  await page.goto("/settings/prompt-templates");
  const menu = page.getByRole("navigation", { name: "Settings", exact: true });
  const main = page.locator(".shell-main");
  await expect(menu.getByRole("link", { name: "Prompt templates" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.setViewportSize({ width: 1600, height: 600 });
  await expect
    .poll(() =>
      main.evaluate((element) => {
        element.scrollTo(0, element.scrollHeight);
        return element.scrollTop;
      }),
    )
    .toBeGreaterThan(0);
  const column = await page.locator(".section-side").boundingBox();
  const visible = await main.boundingBox();
  expect(column).toMatchObject({ x: visible?.x, height: visible?.height });
  // The section's text can end on a part of a pixel, which the last scroll position rounds.
  expect(Math.abs((column?.y ?? NaN) - (visible?.y ?? NaN))).toBeLessThan(1);

  await page.setViewportSize({ width: 900, height: 900 });
  await main.evaluate((element) => element.scrollTo(0, 0));
  const row = await menu.boundingBox();
  const section = await page.locator(".section-body").boundingBox();
  expect(row && section).toBeTruthy();
  if (row && section) expect(section.y).toBeGreaterThanOrEqual(row.y + row.height);
  await screenshotScenario(page, "settings-side-column");
});

// The e2e files share one database: each limit is raised and put back, never lowered below its
// default, so no other file's checks wait for a run environment meanwhile.
test("Office limits keeps the run environments' limits across reloads", async ({ page }) => {
  await page.goto("/settings/office-limits?tab=at-once");
  const atOnceCard = page.locator("section:not(:has(section))", {
    hasText: "Run environments at once",
  });
  const atOnce = atOnceCard.getByRole("status", { name: "run environments at once" });
  // Running Tasks at once is 3 by default, above the 2 run environments at once.
  const fewerNote = atOnceCard.getByText(
    "Running Tasks past 2 wait on their checks: they show “Waiting for a run environment” until one stops.",
  );
  await expect(atOnce).toHaveText("2");
  await expect(fewerNote).toBeVisible();
  await atOnceCard.getByRole("button", { name: "Raise run environments at once" }).click();
  await expect(atOnce).toHaveText("3");
  await expect(atOnceCard.getByText(/^Running Tasks past/)).toBeHidden();

  // Services' fields are saved with Run environments at once, whole: the raise above stays.
  await page.goto("/settings/office-limits?tab=services");
  const card = page.locator("section:not(:has(section))", {
    hasText: "CPUs per run environment",
  });
  const memory = card.getByRole("status", { name: "the memory per service" });
  const processes = card.getByRole("status", { name: "the processes per service" });
  await expect(memory).toHaveText("4 GB");
  await expect(processes).toHaveText("1024");
  await screenshotScenario(page, "office-limits-services", { fullPage: true });
  await card.getByRole("button", { name: "Raise the memory per service" }).click();
  await card.getByRole("button", { name: "Raise the processes per service" }).click();
  await expect(memory).toHaveText("4.5 GB");
  await expect(processes).toHaveText("1280");

  await page.reload();
  await expect(memory).toHaveText("4.5 GB");
  await expect(processes).toHaveText("1280");
  await card.getByRole("button", { name: "Lower the memory per service" }).click();
  await card.getByRole("button", { name: "Lower the processes per service" }).click();
  await expect(memory).toHaveText("4 GB");
  await expect(processes).toHaveText("1024");

  await page.goto("/settings/office-limits?tab=at-once");
  await expect(atOnce).toHaveText("3");
  await atOnceCard.getByRole("button", { name: "Lower run environments at once" }).click();
  await expect(atOnce).toHaveText("2");
  await expect(fewerNote).toBeVisible();
});

// The e2e files share one database: the CPU limit goes back to Automatic at the end. The cores are
// the e2e machine's, so the numbers are matched by their shape.
test("Office limits keeps the run environments' CPU limit across reloads", async ({ page }) => {
  await page.goto("/settings/office-limits?tab=services");
  const card = page.locator("section:not(:has(section))", {
    hasText: "CPUs per run environment",
  });
  const automatic = card.getByRole("tab", { name: "Automatic" });
  const fixed = card.getByRole("tab", { name: "Fixed" });
  const fixedCpus = card.getByRole("status", { name: "the CPUs per service" });
  await expect(automatic).toHaveAttribute("aria-selected", "true");
  await expect(
    card.getByText(/^Automatic follows this computer's cores: the checks get \d+ of its \d+,/),
  ).toBeVisible();
  await expect(
    card.getByText("A change applies from each run environment's next start; running ones keep"),
  ).toBeVisible();
  await expect(fixedCpus).toBeHidden();
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(SCREENSHOTS, "light-1600-settings-office-limits-run-environments.png"),
  });

  await fixed.click();
  await expect(fixed).toHaveAttribute("aria-selected", "true");
  await expect(fixedCpus).toHaveText(/^\d+ CPUs?$/);
  const savedCpus = await fixedCpus.textContent();
  await page.screenshot({
    path: path.join(SCREENSHOTS, "light-1600-settings-office-limits-run-environments-fixed.png"),
  });

  await page.reload();
  await expect(fixed).toHaveAttribute("aria-selected", "true");
  await expect(fixedCpus).toHaveText(savedCpus ?? "");

  await automatic.click();
  await expect(automatic).toHaveAttribute("aria-selected", "true");
  await expect(fixedCpus).toBeHidden();
  await page.reload();
  await expect(automatic).toHaveAttribute("aria-selected", "true");
});

// The e2e files share one database: the text is emptied at the end, as every other file's sessions
// would get it.
test("Office instructions keeps a saved text across reloads", async ({ page }) => {
  await page.goto("/settings/office-limits");
  await page.getByRole("link", { name: "Office instructions" }).click();
  await expect(page).toHaveURL(/\/settings\/office-instructions$/);
  const text = page.getByRole("textbox", { name: "Office instructions" });
  const save = page.getByRole("button", { name: "Save" });
  await expect(text).toHaveValue("");
  await expect(save).toBeDisabled();

  await text.fill("  Write in plain words.\n\nAnswer briefly.  ");
  await save.click();
  await expect(page.getByText("Office instructions saved.")).toBeVisible();
  // What the service kept: the trimmed text.
  await expect(text).toHaveValue("Write in plain words.\n\nAnswer briefly.");
  await expect(save).toBeDisabled();

  await page.reload();
  await expect(text).toHaveValue("Write in plain words.\n\nAnswer briefly.");

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [1600, 380]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: path.join(SCREENSHOTS, `${colorScheme}-${width}-settings-office-instructions.png`),
      });
    }
  }
  // Wide again: at 380 a mouse's press blurs the text first, which brings the Tab bar back over the
  // full-width Save before the click lands; a phone's tap moves focus only on the click.
  await page.setViewportSize({ width: 1600, height: 900 });

  // The reload waits for the service to keep the empty text.
  await text.fill("");
  const emptied = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/settings/office-instructions") &&
      response.request().method() === "PUT",
  );
  await save.click();
  expect((await emptied).ok()).toBe(true);
  await page.reload();
  await expect(text).toHaveValue("");
});

// Off again at the end: every other file's chats would be told of drawn parts.
test("Drawn parts are off until switched on, and stay on across reloads", async ({ page }) => {
  await page.goto("/settings/office-instructions");
  const drawnParts = page.getByRole("switch");
  await expect(drawnParts).not.toBeChecked();
  try {
    await drawnParts.click();
    await expect(page.getByText("Drawn parts are on")).toBeVisible();
    await page.reload();
    await expect(drawnParts).toBeChecked();

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const width of [1600, 380]) {
        await page.setViewportSize({ width, height: 900 });
        await drawnParts.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: path.join(SCREENSHOTS, `${colorScheme}-${width}-settings-drawn-parts.png`),
        });
      }
    }
  } finally {
    await page.request.put("/api/settings/drawn-parts", { data: { drawnParts: false } });
  }
});

// The e2e files share one database and every Resolve Stage would get the saved text, so the
// template is reset to its default at the end, through the API too when the test fails.
test("a Prompt template refuses an unknown variable, keeps a fixed text across reloads and resets to default", async ({
  page,
}) => {
  try {
    await page.goto("/settings/office-limits");
    await page.getByRole("link", { name: "Prompt templates" }).click();
    await expect(page).toHaveURL(/\/settings\/prompt-templates/);
    await page.getByRole("tab", { name: /^Pipelines/ }).click();
    const templates = page.getByRole("navigation", { name: "Pipelines Prompt templates" });
    // Not "Resolve's Brief after a failed Test" nor "… after the user sent it back".
    await templates.getByRole("link", { name: /^Resolve's Brief(?! after)/ }).click();
    await expect(page).toHaveURL(
      /\/settings\/prompt-templates\?(?=.*domain=pipelines)(?=.*template=pipelines\.resolve-brief)/,
    );
    const card = page.locator(".library-detail");
    const text = card.getByRole("textbox", { name: "Resolve's Brief text" });
    const save = card.getByRole("button", { name: "Save" });
    await expect(card.getByText("Default", { exact: true })).toBeVisible();
    await expect(text).toHaveValue(/^The Task's branch conflicts with \{\{baseBranch\}\}/);
    const defaultText = await text.inputValue();

    await text.fill(`${defaultText}\n{{unknown}}`);
    await save.click();
    // The refusal's Alert is a status, as the danger tone's is.
    const refusal = card
      .getByRole("status")
      .filter({ hasText: "The Prompt template wasn't saved" });
    await expect(refusal).toBeVisible();
    await expect(
      refusal.getByRole("listitem").filter({
        hasText: /^Line \d+, column \d+: \{\{unknown\}\} isn't a variable of this template\./,
      }),
    ).toBeVisible();
    await expect(text).toHaveValue(`${defaultText}\n{{unknown}}`);

    const fixedText = `${defaultText}\nKeep the Task's own changes where both sides touched a line.`;
    await text.fill(fixedText);
    await save.click();
    await expect(card.getByText("Customised", { exact: true })).toBeVisible();
    await expect(refusal).toHaveCount(0);
    await expect(text).toHaveValue(fixedText);
    await page.reload();
    await expect(card.getByText("Customised", { exact: true })).toBeVisible();
    await expect(text).toHaveValue(fixedText);

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const width of [1600, 380]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({
          path: path.join(SCREENSHOTS, `${colorScheme}-${width}-settings-prompt-templates.png`),
        });
      }
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1600, height: 900 });

    await card.getByRole("button", { name: "Reset to default" }).click();
    const dialog = page.getByRole("dialog", { name: "Reset Resolve's Brief to default?" });
    await dialog.getByRole("button", { name: "Reset to default" }).click();
    await expect(dialog).toBeHidden();
    await expect(card.getByText("Default", { exact: true })).toBeVisible();
    await expect(text).toHaveValue(defaultText);
  } finally {
    const reset = await page.request.delete(
      "/api/settings/prompt-templates/pipelines.resolve-brief",
    );
    expect(reset.ok()).toBe(true);
  }
});

// The e2e files share one database: the caps are only raised, so no other file's Start waits, and
// every setting is given back.
test("Office limits' Usage keeps the ticked measures and the caps across reloads", async ({
  page,
}) => {
  await page.goto("/settings/office-limits?tab=usage");
  const measures = page.getByRole("group", { name: "Usage estimates in" });
  const measure = (name: string) =>
    measures.locator("label").filter({ hasText: name }).getByRole("checkbox");
  // Each engine's card under its name; people.e2e.ts checks an API engine's.
  const claudeCode = page.getByRole("region", { name: "Claude Code", exact: true });
  const fiveHourCap = claudeCode.getByLabel("Claude Code: 5-hour window cap");
  const dailyTokens = claudeCode.getByLabel("Claude Code: Tokens a day cap");
  const save = claudeCode.getByRole("button", { name: "Save" });
  const discard = claudeCode.getByRole("button", { name: "Discard" });

  await expect(measure("Tokens")).toHaveAttribute("aria-checked", "true");
  await expect(measure("5-hour window")).toHaveAttribute("aria-checked", "true");
  await expect(measure("Cost")).toHaveAttribute("aria-checked", "false");
  await expect(fiveHourCap).toHaveValue("90");
  await expect(claudeCode.getByLabel("Claude Code: 7-day window cap")).toHaveValue("90");
  await expect(dailyTokens).toHaveValue("");
  // A cap whose measure isn't ticked holds no Start; the card's foot shows only after a change.
  // The 7-day window and Cost aren't ticked by default.
  const offNotes = claudeCode.getByText(/^Holds no Start: /);
  await expect(offNotes).toHaveCount(2);
  await expect(save).toBeHidden();
  await screenshotScenario(page, "office-limits-usage", { fullPage: true });

  // A measure saves as it is ticked.
  const ticked = savedUsage(page, "measures/cost");
  await measure("Cost").click();
  expect((await ticked).every((response) => response.ok())).toBe(true);
  await expect(page.getByText(/^Usage estimates now in /)).toBeVisible();
  await expect(offNotes).toHaveCount(1);

  await fiveHourCap.fill("101");
  await expect(claudeCode.getByText("Unsaved changes")).toBeVisible();
  await expect(claudeCode.getByText("Give a whole % from 1 to 100")).toBeVisible();
  await expect(save).toBeDisabled();
  await screenshotScenario(page, "office-limits-usage-unsaved", { inView: claudeCode });
  await fiveHourCap.fill("100");
  await dailyTokens.fill("900,000,000");
  const saved = savedUsage(page, "caps/claude-code");
  await save.click();
  expect((await saved).every((response) => response.ok())).toBe(true);
  await expect(
    page.getByText("Claude Code's caps saved. The queue is weighed against the caps again."),
  ).toBeVisible();
  await expect(save).toBeHidden();

  await page.reload();
  await expect(measure("Cost")).toHaveAttribute("aria-checked", "true");
  await expect(fiveHourCap).toHaveValue("100");
  await expect(dailyTokens).toHaveValue("900000000");

  await dailyTokens.fill("1");
  await discard.click();
  await expect(dailyTokens).toHaveValue("900000000");
  await expect(discard).toBeHidden();

  const unticked = savedUsage(page, "measures/cost");
  await measure("Cost").click();
  expect((await unticked).every((response) => response.ok())).toBe(true);
  await fiveHourCap.fill("90");
  await dailyTokens.fill("");
  const restored = savedUsage(page, "caps/claude-code");
  await save.click();
  expect((await restored).every((response) => response.ok())).toBe(true);
  await expect(save).toBeHidden();
  await page.reload();
  await expect(measure("Cost")).toHaveAttribute("aria-checked", "false");
  await expect(fiveHourCap).toHaveValue("90");
  await expect(dailyTokens).toHaveValue("");
});

test("Office limits' Usage Save keeps another person's change to a cap it doesn't send", async ({
  page,
}) => {
  await page.goto("/settings/office-limits?tab=usage");
  const claudeCode = page.getByRole("region", { name: "Claude Code", exact: true });
  const sevenDayCap = claudeCode.getByLabel("Claude Code: 7-day window cap");
  const dailyTokens = claudeCode.getByLabel("Claude Code: Tokens a day cap");
  await expect(sevenDayCap).toHaveValue("90");

  await dailyTokens.fill("800,000,000");
  // Another person changes the 7-day cap: the card shows it and keeps the typed tokens.
  const theirs = await page.request.put("/api/settings/usage/caps/claude-code", {
    data: { windows: { sevenDay: 80 } },
  });
  expect(theirs.ok()).toBe(true);
  try {
    await expect(sevenDayCap).toHaveValue("80");
    await expect(dailyTokens).toHaveValue("800,000,000");

    const saved = savedUsage(page, "caps/claude-code");
    await claudeCode.getByRole("button", { name: "Save" }).click();
    expect((await saved).every((response) => response.ok())).toBe(true);

    await page.reload();
    await expect(sevenDayCap).toHaveValue("80");
    await expect(dailyTokens).toHaveValue("800000000");
  } finally {
    const restored = await page.request.put("/api/settings/usage/caps/claude-code", {
      data: { windows: { sevenDay: 90 }, dailyTokens: null },
    });
    expect(restored.ok()).toBe(true);
  }
});

/** The responses to the Usage requests a Save sends, each at its own address under /api/settings/usage/. */
function savedUsage(page: Page, ...addresses: readonly string[]): Promise<Response[]> {
  return Promise.all(
    addresses.map((address) =>
      page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/settings/usage/${address}`) &&
          response.request().method() === "PUT",
      ),
    ),
  );
}

// The e2e files share one database, and work.e2e.ts walks Full and Quick fix: this test makes
// Pipelines of its own, with Publish Stages and Gates only, as nobody may fill the Developer yet.
test(
  "the user makes a Pipeline, edits it, duplicates it and removes the copy; Onboard stays",
  { tag: "@smoke" },
  async ({ page }) => {
    // It draws a whole Pipeline, screenshots it in each look and reloads three times: under the full
    // run's load that alone reaches the default 60 s.
    test.setTimeout(120_000);
    const name = `Nightly ${Date.now()}`;
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings\/pipelines$/);
    // Project Pipelines are listed on their Project's page, not here.
    const library = page.getByRole("navigation", { name: "Office-wide Pipelines" });
    const full = library.getByRole("link").first();
    await expect(full).toContainText("Full");
    // A row is still a link to its Pipeline's address.
    await expect(full).toHaveAttribute("href", /\/settings\/pipelines\/[^/]+$/);
    await screenshotEachLook(page, library, "settings-pipelines");

    await page.getByRole("button", { name: "New Pipeline" }).click();
    await expect(page.getByText("Give the Pipeline a name.")).toBeVisible();
    await page.getByLabel("Name", { exact: true }).first().fill(name);
    const flow = page.getByRole("region", { name: "Flow" });
    const add = page.getByRole("button", { name: "Add the Pipeline" });
    const held = page.getByText("1 problem holds Save");

    // Added from the keyboard, a Stage is picked and unconnected: its missing route out holds Save.
    await page.getByRole("button", { name: "Add a Stage" }).press("Enter");
    await page.getByRole("menu").getByRole("button", { name: "Publish Stage" }).press("Enter");
    const publish = page.getByRole("region", { name: "Publish", exact: true });
    // A Publish Stage has no command and no Agent: only what it publishes by.
    await expect(publish.getByLabel("Project command")).toHaveCount(0);
    await expect(publish.getByLabel("Publishes")).toHaveValue("publishing-mode");
    await publish
      .getByLabel("Publishes")
      .selectOption({ label: "Push the branch only (proof of concept)" });
    await expect(held).toBeVisible();
    await expect(add).toBeDisabled();
    await expect(page.getByText("give it a route out").first()).toBeVisible();
    await publish.getByRole("button", { name: "Add a route" }).click();
    await page.getByRole("menu").getByRole("button", { name: "Otherwise" }).click();
    await expect(page.getByRole("region", { name: "Route" })).toContainText(
      "Route from Publish to End",
    );
    await expect(held).toHaveCount(0);

    // A Gate added after Publish, then moved before it in the order by Move earlier; Shift + an
    // arrow on the canvas moves it a grid step, never in the order.
    await flow.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByRole("button", { name: "Add a Stage" }).click();
    await page.getByRole("menu").getByRole("button", { name: "Gate", exact: true }).click();
    const gate = page.getByRole("region", { name: "Gate", exact: true });
    await expect(gate).toContainText("2 of 2 in the Pipeline's order");
    await gate.getByRole("button", { name: "Move Gate earlier" }).click();
    await expect(gate).toContainText("1 of 2 in the Pipeline's order");
    await flow.getByRole("button", { name: "Gate", exact: true }).press("Shift+ArrowDown");
    await expect(gate).toContainText("1 of 2 in the Pipeline's order");
    await expect(flow.getByRole("button", { name: "Gate", exact: true })).toBeFocused();

    // Gate's routes: Otherwise to Publish, then When these hold to End, added before it.
    await gate.getByRole("button", { name: "Add a route" }).click();
    await page.getByRole("menu").getByRole("button", { name: "Otherwise" }).click();
    await expect(held).toHaveCount(0);
    await flow.getByRole("button", { name: "Gate", exact: true }).click();
    await gate.getByRole("button", { name: "Add a route" }).click();
    // Otherwise is taken, so only When these hold is offered.
    await expect(page.getByRole("menu").getByRole("button", { name: "Otherwise" })).toHaveCount(0);
    await page.getByRole("menu").getByRole("button", { name: "When these hold" }).click();
    const route = page.getByRole("region", { name: "Route" });
    await expect(route).toContainText("Route from Gate to End");
    await expect(route.getByRole("radio", { name: /When these hold/ })).toBeChecked();
    // With no test yet, its condition holds Save until one is added.
    await expect(held).toBeVisible();
    await expect(route).toContainText("has a group with no test yet");
    await route.getByRole("button", { name: "Add a test" }).click();
    await expect(held).toHaveCount(0);
    await route.getByLabel("Test", { exact: true }).selectOption({ label: "was Skipped" });
    await expect(route).toContainText("Followed when Gate was Skipped, with no limit.");
    await screenshotScenario(page, "settings-pipeline-flow", { inView: flow });
    await screenshotScenario(page, "settings-pipeline-flow-condition", {
      inView: route.getByRole("group", { name: "Condition", exact: true }).last(),
    });

    // Otherwise always goes last: no row moves below it, and it moves up past none.
    await flow.getByRole("button", { name: "Gate", exact: true }).click();
    await expect(gate.getByRole("button", { name: "Move the route to End down" })).toBeDisabled();
    await expect(gate.getByRole("button", { name: "Move the route to Publish up" })).toBeDisabled();
    // Each row has its Goes to and At most: a route on starts at No limit.
    await expect(
      gate.getByRole("group", { name: "At most, route to Publish" }).getByRole("checkbox", {
        name: "No limit",
      }),
    ).toBeChecked();
    await add.click();

    await expect(page.getByText(`${name} added to the library.`)).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/pipelines\/[\da-f-]{36}$/);
    const saved = await page.request.get(`/api/pipelines/${page.url().split("/").at(-1)}`);
    expect(await saved.json()).toMatchObject({
      stages: expect.arrayContaining([
        expect.objectContaining({
          kind: "gate",
          routes: [
            {
              to: null,
              condition: { combine: "all", tests: [{ kind: "stage", stage: null, is: "skipped" }] },
              limit: null,
            },
            { to: "publish", condition: null, limit: null },
          ],
        }),
        expect.objectContaining({
          kind: "publish",
          publishTarget: "branch-only",
          routes: [{ to: null, condition: null, limit: null }],
        }),
      ]),
    });
    const item = library.getByRole("link", { name: new RegExp(`^${name}`) });
    await expect(item).toContainText("Gate → Publish");
    await page.reload();
    await expect(flow.getByRole("button", { name: "Route from Gate to End" })).toBeVisible();
    await expect(
      page.getByText(
        "Default for no Project · 0 not started Tasks use it · 0 running Tasks keep the copy they started with",
      ),
    ).toBeVisible();

    await page.getByLabel("Description").fill("Tried out at night.");
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await page.getByRole("button", { name: "Save the Pipeline" }).click();
    await expect(
      page.getByText(
        "Pipeline saved. Tasks not started yet follow it; running ones keep their copy.",
      ),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Description")).toHaveValue("Tried out at night.");

    await page.getByRole("button", { name: `Duplicate ${name}` }).click();
    await expect(page.getByLabel("Name", { exact: true }).first()).toHaveValue(`${name} (copy)`);
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByRole("button", { name: "Remove the Pipeline" }).click();
    await expect(page.getByText(`${name} (copy) removed from the library.`)).toBeVisible();
    // The toast comes before the list refreshes and the form leaves the copy's address: a click
    // on another Pipeline before then would be undone by that navigation.
    await expect(page).toHaveURL(/\/settings\/pipelines$/);
    await expect(
      library.getByRole("link", { name: new RegExp(`^${name} \\(copy\\)`) }),
    ).toHaveCount(0);
    await expect(item).toBeVisible();

    await library.getByRole("link", { name: /^Onboard/ }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByRole("button", { name: "Remove the Pipeline" }).click();
    await expect(
      page.getByText("Onboarding uses the Onboard Pipeline, so it stays in the library."),
    ).toBeVisible();
  },
);

// Script Stages and Gates only, as nobody may fill a Role in this file (see the Pipeline test above).
test("the user makes a Stage template from scratch, edits it and removes it in Settings › Pipelines", async ({
  page,
}) => {
  const name = `Lint first ${Date.now()}`;
  await page.goto("/settings/pipelines");
  // The Stage templates are their own tab.
  await page.getByRole("tab", { name: /^Stage templates/ }).click();
  await expect(page).toHaveURL(/\/settings\/pipelines\/stage-templates$/);
  const templates = page.getByRole("navigation", { name: "Stage templates" });
  // The built-in Stages are templates from the start.
  await expect(templates.getByRole("link", { name: /^Implement/ })).toBeVisible();

  await page.getByRole("button", { name: "New template" }).click();
  await page.getByRole("menu").getByRole("button", { name: "Script Stage" }).click();
  await expect(page.getByText("Not in the Stage templates yet")).toBeVisible();
  // A template has no routes: a route names a Stage of a Pipeline.
  await expect(page.getByRole("region", { name: "Routes out" })).toHaveCount(0);
  const nameField = page.getByLabel("Name", { exact: true });
  // Problems from the service's check hold Save.
  await nameField.fill("Implement");
  await expect(page.getByText('Another Stage template is named "Implement".')).toBeVisible();
  await expect(page.getByRole("button", { name: "Add the template" })).toBeDisabled();
  await nameField.fill(name);
  // Each Project runs its own command by the key. This file adds no Project, so none is suggested:
  // a key is typed in, refused until it follows the key rules.
  await page.getByLabel("Project command").selectOption({ label: "Another key…" });
  await page.getByLabel("Command key").fill("Install");
  await expect(page.getByText('"Install" isn\'t a command key')).toBeVisible();
  await page.locator(".settings-split").screenshot({
    path: path.join(SCREENSHOTS, "light-1600-settings-stage-template-another-key.png"),
  });
  await page.getByLabel("Command key").fill("lint");
  await page.getByRole("button", { name: "Add the template" }).click();

  await expect(page.getByText(`${name} added to the Stage templates.`)).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/pipelines\/stage-templates\/[\da-f-]{36}$/);
  const item = templates.getByRole("link", { name: new RegExp(`^${name}`) });
  await expect(item).toContainText("lint");
  await expect(item).toHaveAttribute("aria-current", "page");
  await screenshotEachLook(page, templates, "settings-stage-template");

  // The key the Stage names stays listed, though no Project has it.
  await expect(page.getByLabel("Project command")).toHaveValue("lint");
  await page.getByLabel("Project command").selectOption({ label: "Another key…" });
  await page.getByLabel("Command key").fill("build");
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await page.getByRole("button", { name: "Save the template" }).click();
  // No Stage is linked to it, so Save saves at once.
  await expect(page.getByText(`${name} saved.`, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Project command")).toHaveValue("build");
  await expect(item).toContainText("build");

  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(
    page.getByText("No Stage is linked to it. Tasks that added it keep their copy."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove the template" }).click();
  await expect(page.getByText(`${name} removed from the Stage templates.`)).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/pipelines$/);
  await expect(item).toHaveCount(0);
});

test("Save as template on a library Pipeline's Stage lists it among the Stage templates", async ({
  page,
}) => {
  const stageName = `Smoke test ${Date.now()}`;
  const pipeline = await addedPipeline(page, `Smoke ${Date.now()}`, [
    {
      kind: "script",
      key: "tests",
      name: "Tests",
      optional: false,
      command: "test",
      position: { x: 0, y: 0 },
      routes: [{ to: "smoke", condition: null, limit: null }],
    },
    {
      kind: "script",
      key: "smoke",
      name: stageName,
      optional: true,
      command: "build",
      position: { x: 308, y: 0 },
      routes: [
        {
          to: "tests",
          condition: { combine: "all", tests: [{ kind: "stage", stage: null, is: "failed" }] },
          limit: 2,
        },
        { to: null, condition: null, limit: null },
      ],
    },
  ]);
  await page.goto(`/settings/pipelines/${pipeline.id}`);
  // The Stage is picked first, as coming back from the Stage templates tab picks none.
  const saveAsTemplate = async (): Promise<void> => {
    await page
      .getByRole("region", { name: "Flow" })
      .getByRole("button", { name: stageName, exact: true })
      .click();
    await page.getByRole("button", { name: `More for ${stageName}` }).click();
    await page
      .getByRole("menu")
      .getByRole("button", { name: `Save ${stageName} as a template` })
      .click();
  };
  await saveAsTemplate();
  await expect(page.getByText(`${stageName} saved as a Stage template.`)).toBeVisible();
  await page.getByRole("tab", { name: /^Stage templates/ }).click();
  const templates = page.getByRole("navigation", { name: "Stage templates" });
  await expect(templates.getByRole("link", { name: new RegExp(stageName) })).toBeVisible();
  await page.goto(`/settings/pipelines/${pipeline.id}`);
  const saved = (await stageTemplates(page)).find(({ stage }) => stage.name === stageName);
  // Kept without its place and routes, which name Stages of the Pipeline.
  expect(saved?.stage).toEqual({
    kind: "script",
    key: "smoke",
    name: stageName,
    optional: true,
    command: "build",
  });

  // Saved again, the name is taken: the service's reason shows.
  await saveAsTemplate();
  await expect(page.getByText(`${stageName} wasn't saved as a Stage template`)).toBeVisible();
  await expect(page.getByText(`Another Stage template is named "${stageName}".`)).toBeVisible();
  await removeStageTemplate(page, saved);
});

test("a Stage added from a template is linked in a library Pipeline and a copy in Edit for this Task; editing the template changes neither unless applied, and removing it unlinks", async ({
  page,
}) => {
  const stamp = Date.now();
  const templateName = `Publish preview ${stamp}`;
  const added = await page.request.post("/api/stage-templates", {
    data: {
      stage: {
        kind: "publish",
        key: "publish-preview",
        name: templateName,
        optional: true,
        publishTarget: "branch-only",
      },
    },
  });
  const template = stageTemplateSchema.parse(await added.json());
  const pipeline = await addedPipeline(page, `Preview ${Date.now()}`, [
    { kind: "script", key: "tests", name: "Tests", optional: false, command: "test" },
  ]);
  const copied = {
    kind: "publish",
    name: templateName,
    optional: true,
    publishTarget: "branch-only",
  };

  // In a library Pipeline.
  await page.goto(`/settings/pipelines/${pipeline.id}`);
  const flow = page.getByRole("region", { name: "Flow" });
  await flow.getByRole("button", { name: "Tests", exact: true }).click();
  await page.getByRole("button", { name: "Add a Stage" }).click();
  await page.getByRole("menu").getByRole("button", { name: templateName }).click();
  const panel = page.getByRole("region", { name: templateName, exact: true });
  await expect(panel.getByLabel("Publishes")).toHaveValue("branch-only");
  // Added unconnected: Tests' route leads to it, and it to End.
  await flow.getByRole("button", { name: "Tests", exact: true }).click();
  await page
    .getByRole("region", { name: "Tests", exact: true })
    .getByRole("button", { name: /→ End/ })
    .click();
  await page
    .getByRole("region", { name: "Route" })
    .getByLabel("Goes to")
    .selectOption({ label: templateName });
  await flow.getByRole("button", { name: templateName, exact: true }).click();
  await panel.getByRole("button", { name: "Add a route" }).click();
  await page.getByRole("menu").getByRole("button", { name: "Otherwise" }).click();
  await page.getByRole("button", { name: "Save the Pipeline" }).click();
  await expect(page.getByText("Pipeline saved.", { exact: false })).toBeVisible();
  await page.reload();
  await flow.getByRole("button", { name: templateName, exact: true }).click();
  await expect(panel.getByLabel("Publishes")).toHaveValue("branch-only");
  const savedStages = (await libraryPipeline(page, pipeline.id)).stages;
  // Its own key, from its name, as any added Stage's.
  expect(savedStages[1]).toEqual({
    ...copied,
    templateId: template.id,
    key: `publish-preview-${stamp}`,
    position: expect.any(Object),
    routes: [{ to: null, condition: null, limit: null }],
  });
  await page.locator(".settings-split").screenshot({
    path: path.join(SCREENSHOTS, "light-1600-settings-stage-from-template.png"),
  });

  // In Edit for this Task.
  const repository = await createTemporaryRepository();
  try {
    const project = await addedProject(
      page,
      repository.path,
      `Templates ${Date.now()}`,
      pipeline.id,
    );
    const created = await page.request.post("/api/tasks", {
      data: { title: "Copy a Stage template in", projectId: project.id, priority: "normal" },
    });
    const { id: taskId } = taskSchema.parse(await created.json());
    // Following the Pipeline above, whose Stages nobody needs to be hired for.
    await page.request.put(`/api/tasks/${taskId}/pipeline`, {
      data: { pipelineId: pipeline.id },
    });
    await page.goto(`/tasks/${taskId}`);
    await page.getByRole("button", { name: "Edit for this Task" }).click();
    const dialog = page.getByRole("dialog");
    const taskFlow = dialog.getByRole("region", { name: "Flow" });
    // The Add a Stage menu lists the templates under From a template, after the kinds.
    await dialog.getByRole("button", { name: "Add a Stage" }).click();
    const addMenu = page.getByRole("menu");
    await expect(addMenu).toContainText("From a template");
    await addMenu.getByRole("button", { name: templateName }).click();
    // The Task's Stages already hold the Pipeline's copy, so this one is named apart.
    const copyName = `${templateName} 2`;
    const copyPanel = dialog.getByRole("region", { name: copyName, exact: true });
    await expect(copyPanel.getByLabel("Publishes")).toHaveValue("branch-only");
    // Added unconnected after the last Stage: the Pipeline's copy leads to it, and it to End.
    await expect(dialog.getByRole("button", { name: "Save for this Task" })).toBeDisabled();
    await taskFlow.getByRole("button", { name: templateName, exact: true }).click();
    await dialog
      .getByRole("region", { name: templateName, exact: true })
      .getByRole("button", { name: /→ End/ })
      .click();
    await dialog
      .getByRole("region", { name: "Route" })
      .getByLabel("Goes to")
      .selectOption({ label: copyName });
    await taskFlow.getByRole("button", { name: copyName, exact: true }).click();
    await copyPanel.getByRole("button", { name: "Add a route" }).click();
    await page.getByRole("menu").getByRole("button", { name: "Otherwise" }).click();
    await expect(dialog.getByRole("list", { name: "Problems" })).toHaveCount(0);
    await page.screenshot({
      path: path.join(SCREENSHOTS, "light-1600-edit-for-this-task-from-template.png"),
    });
    await dialog.getByRole("button", { name: "Save for this Task" }).click();
    await expect(page.getByText("Stages saved for Copy a Stage template in.")).toBeVisible();
    await page.reload();
    const taskStages = async (): Promise<Stage[]> =>
      (
        taskStagesSchema.parse(await (await page.request.get(`/api/tasks/${taskId}/stages`)).json())
          .stages ?? []
      ).map(({ stage }) => stage);
    const copy = (await taskStages()).find(({ name }) => name === copyName);
    expect(copy).toEqual({
      ...copied,
      name: copyName,
      key: `publish-preview-${stamp}-2`,
      position: expect.any(Object),
      routes: expect.any(Array),
    });

    // The template lists the Pipeline's Stage, linked, never the Task's copy.
    await page.goto(`/settings/pipelines/stage-templates/${template.id}`);
    await expect(page.getByRole("heading", { name: "Linked Stages · 1" })).toBeVisible();
    // Saving an edit asks which linked Stages get it; saving only the template changes none.
    await page.getByLabel("Publishes").selectOption({ label: "By the Project's publishing mode" });
    await page.getByRole("button", { name: "Save the template" }).click();
    const applyDialog = page.getByRole("dialog", { name: "Apply the edit to linked Stages" });
    await expect(applyDialog).toContainText("Same as the template");
    await applyDialog.getByRole("button", { name: "Save the template only" }).click();
    await expect(
      page.getByText(`${templateName} saved. Its linked Stages keep their fields.`),
    ).toBeVisible();
    expect((await libraryPipeline(page, pipeline.id)).stages).toEqual(savedStages);
    expect((await taskStages()).find(({ name }) => name === copyName)).toEqual(copy);
    // Removing it unlinks the Stage, which keeps its fields.
    await removeStageTemplate(page, template);
    // toEqual takes a property set to undefined as one not there.
    expect((await libraryPipeline(page, pipeline.id)).stages).toEqual(
      savedStages.map((stage) => ({ ...stage, templateId: undefined })),
    );
  } finally {
    await repository.remove();
  }
});

// Script Stages and Gates only, as nobody may fill a Role in this file (see the Pipeline test above).
test("the user copies a Pipeline into its Project's page, edits the copy in the flow editor and removes it; the one copied stays as it was", async ({
  page,
}) => {
  const stamp = Date.now();
  const repository = await createTemporaryRepository();
  try {
    const project = await addedProject(page, repository.path, `Piped ${stamp}`, "full");
    const base = await addedPipeline(page, `Checked ${stamp}`, [
      { kind: "script", key: "tests", name: "Tests", optional: false, command: "test" },
      { kind: "gate", key: "review", name: "Review", optional: false },
      {
        kind: "script",
        key: "lint",
        name: "Lint",
        optional: false,
        command: "lint",
      },
    ]);
    const name = `${base.name} for ${project.name}`;

    // The Project's page lists its own Pipelines under its default.
    await page.goto(`/projects/${project.id}/pipelines`);
    const list = page.getByRole("navigation", { name: `${project.name}'s Pipelines` });
    await expect(list).toContainText(
      `None yet: ${project.name}'s Tasks choose from the office-wide Pipelines.`,
    );
    await page.getByRole("button", { name: "New Pipeline" }).click();
    const copying = page.getByRole("dialog", { name: `Copy a Pipeline into ${project.name}` });
    await copying.getByRole("radio", { name: new RegExp(base.name) }).check();
    await expect(copying.getByLabel("Name", { exact: true })).toHaveValue(name);
    await screenshotScenario(page, "project-pipelines-add");
    await copying.getByRole("button", { name: `Copy into ${project.name}` }).click();
    await expect(page.getByText(`${name} copied into ${project.name}'s Pipelines.`)).toBeVisible();
    await expect(page).toHaveURL(/\/projects\/[^/]+\/pipelines\/[^/]+$/);
    const projectPipelineId = page.url().split("/").at(-1) ?? "";
    const item = list.getByRole("link", { name: new RegExp(`^${name}`) });
    await expect(item).toContainText(`Copied from ${base.name} · 3 Stages`);
    await expect(
      page.getByText(`Project Pipeline of ${project.name} · Copied from ${base.name} on `),
    ).toBeVisible();
    await screenshotScenario(page, "project-pipelines-list");

    // The copy is a whole Pipeline in the office flow editor: Lint runs the Project's build.
    const flow = page.getByRole("region", { name: "Flow" });
    await flow.getByRole("button", { name: "Lint", exact: true }).click();
    const lint = page.getByRole("region", { name: "Lint", exact: true });
    // The Project's own commands alone.
    await lint.getByLabel("Project command").selectOption("build");
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await screenshotScenario(page, "project-pipeline-flow", { inView: flow });
    await page.getByRole("button", { name: "Save the Pipeline" }).click();
    await expect(page.getByText("Pipeline saved.", { exact: false })).toBeVisible();
    await page.reload();
    await flow.getByRole("button", { name: "Lint", exact: true }).click();
    await expect(lint.getByLabel("Project command")).toHaveValue("build");
    const saved = await projectPipeline(page, projectPipelineId);
    expect(saved.stages.map(({ key }) => key)).toEqual(["tests", "review", "lint"]);
    expect(saved.stages.find(({ key }) => key === "lint")).toMatchObject({ command: "build" });
    expect(saved.copiedFrom).toEqual({ name: base.name, at: expect.any(String) });

    // Its edits never reach the Pipeline it was copied from.
    expect(
      (await libraryPipeline(page, base.id)).stages.find(({ key }) => key === "lint"),
    ).toMatchObject({ command: "lint" });

    // Removing it asks first.
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByRole("button", { name: "Remove the Pipeline" }).click();
    await expect(page.getByText(`${name} removed from ${project.name}'s Pipelines.`)).toBeVisible();
    await expect(item).toHaveCount(0);
  } finally {
    await repository.remove();
  }
});

test("on a wide canvas the user drags a Stage anywhere, Auto-aligns with Undo, and draws a route from a Stage's + to End", async ({
  page,
}) => {
  // Tall enough that every drag below stays inside the window.
  await page.setViewportSize({ width: 1600, height: 1200 });
  const pipeline = await addedPipeline(page, `Dragged ${Date.now()}`, [
    { kind: "script", key: "build", name: "Build", optional: false, command: "build" },
    { kind: "script", key: "tests", name: "Tests", optional: false, command: "test" },
    { kind: "gate", key: "review", name: "Review", optional: false },
  ]);
  await page.goto(`/settings/pipelines/${pipeline.id}`);
  const flow = page.getByRole("region", { name: "Flow" });
  await expect(flow).toHaveAttribute("data-orientation", "across");

  // Review dropped under Tests stands there; the Pipeline's order stays as it was.
  const review = await settledBoxOf(flow.locator('[data-flow-stage="review"]'));
  const tests = await settledBoxOf(flow.locator('[data-flow-stage="tests"]'));
  await page.mouse.move(review.x + review.width / 2, review.y + review.height / 2);
  await page.mouse.down();
  await page.mouse.move(tests.x + tests.width / 2, tests.y + tests.height + 140, { steps: 12 });
  // In line with Tests, it snaps to its edges and centre, with a guide (an upright line, no box).
  await expect(flow.locator(".flow-canvas-guide").first()).toBeAttached();
  await page.screenshot({ path: path.join(TASK_SCREENSHOTS, "pipeline-flow-dragging.png") });
  await page.mouse.up();
  const dropped = await settledBoxOf(flow.locator('[data-flow-stage="review"]'));
  const testsAfter = await settledBoxOf(flow.locator('[data-flow-stage="tests"]'));
  expect(Math.abs(dropped.x - testsAfter.x)).toBeLessThan(1);
  await expect(page.getByRole("region", { name: "Review", exact: true })).toContainText(
    "3 of 3 in the Pipeline's order",
  );
  const under = async (): Promise<void> => {
    const moved = await boxOf(flow.locator('[data-flow-stage="review"]'));
    const above = await boxOf(flow.locator('[data-flow-stage="tests"]'));
    expect(moved.y).toBeGreaterThan(above.y + above.height);
  };
  await under();
  // Saved, and read again, it stands where it was dropped.
  await page.getByRole("button", { name: "Save the Pipeline" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const saved = await libraryPipeline(page, pipeline.id);
  const position = (key: string) => saved.stages.find((stage) => stage.key === key)?.position;
  expect(position("review")?.y).toBeGreaterThan(position("tests")?.y ?? 0);
  expect(saved.stages.map(({ key }) => key)).toEqual(["build", "tests", "review"]);
  await page.reload();
  await under();

  // Auto-align lays it out from left to right in its order; one Undo puts Review back.
  await page.getByRole("button", { name: "Auto-align" }).click();
  await expect(page.getByText("Auto-align laid out the 3 Stages", { exact: false })).toBeVisible();
  const aligned = await boxOf(flow.locator('[data-flow-stage="review"]'));
  const before = await boxOf(flow.locator('[data-flow-stage="tests"]'));
  expect(aligned.x).toBeGreaterThan(before.x + before.width);
  await page.screenshot({ path: path.join(TASK_SCREENSHOTS, "pipeline-flow-auto-aligned.png") });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByText("The Stages are back where they were before Auto-align."),
  ).toBeVisible();
  await under();
  // Placed freely, and at 390 wide in bands from top to bottom.
  await screenshotScenario(page, "pipeline-flow-placed", { inView: flow });
  await page.setViewportSize({ width: 1600, height: 1200 });

  // From Build's + to End: a second route out of Build, drawn before its route with no condition.
  const handle = await boxOf(flow.getByRole("button", { name: "Draw a route from Build" }));
  const end = await boxOf(flow.getByRole("img", { name: "End" }));
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
  await expect(flow.locator(".flow-canvas-drawing")).toHaveCount(1);
  await page.mouse.up();
  await expect(page.getByText("Route drawn from Build to End.", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: "Route" })).toContainText(
    "Route from Build to End",
  );
  await expect(flow.getByRole("button", { name: "Route from Build to End" })).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test("the user switches the flow's Route drawing between its two ways, kept on reload, and presses a route's ≤N× mark to pick it", async ({
  page,
}) => {
  const pipeline = await addedPipeline(page, `Drawn ${Date.now()}`, [
    {
      kind: "script",
      key: "build",
      name: "Build",
      optional: false,
      command: "build",
      position: { x: 0, y: 0 },
      routes: [{ to: "tests", condition: null, limit: null }],
    },
    {
      kind: "script",
      key: "tests",
      name: "Tests",
      optional: false,
      command: "test",
      position: { x: 308, y: 0 },
      routes: [
        {
          to: "build",
          condition: { combine: "all", tests: [{ kind: "stage", stage: null, is: "failed" }] },
          limit: 3,
        },
        { to: "review", condition: null, limit: null },
      ],
    },
    {
      kind: "gate",
      key: "review",
      name: "Review",
      optional: false,
      position: { x: 616, y: 0 },
      routes: [{ to: null, condition: null, limit: null }],
    },
  ]);
  await page.goto(`/settings/pipelines/${pipeline.id}`);
  const flow = page.getByRole("region", { name: "Flow" });
  const drawing = page.getByRole("group", { name: "Route drawing" });
  await expect(flow).toHaveAttribute("data-route-drawing", "right-angles");
  await expect(drawing.getByRole("tab", { name: "Right angles" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const mark = flow.locator("[data-flow-limit-mark]");
  try {
    for (const [words, drawn] of [
      ["Curves", "curves"],
      ["Right angles", "right-angles"],
    ] as const) {
      await drawing.getByRole("tab", { name: words }).click();
      await expect(flow).toHaveAttribute("data-route-drawing", drawn);
      // In both ways, the route back keeps room for its mark.
      await expect(mark).toHaveText("≤3×");
    }

    // The choice is this browser's: a reload reads it back, and nothing was edited.
    await drawing.getByRole("tab", { name: "Curves" }).click();
    await page.reload();
    await expect(flow).toHaveAttribute("data-route-drawing", "curves");
    await expect(page.getByText("Unsaved changes")).toHaveCount(0);

    // A press on the mark picks its route.
    await mark.click();
    await expect(page.getByRole("region", { name: "Route" })).toContainText(
      "Route from Tests to Build",
    );
    await expect(mark).toHaveClass(/flow-canvas-limit-mark--picked/);
  } finally {
    await page.evaluate(() => localStorage.removeItem("the-office.flow-route-drawing"));
  }
});

test("at 390 wide the flow editor runs top to bottom and nothing scrolls sideways, in Settings › Pipelines and on a Project page", async ({
  page,
}) => {
  const repository = await createTemporaryRepository();
  try {
    const project = await addedProject(page, repository.path, `Narrow ${Date.now()}`, "full");
    const base = await addedBasePipeline(page, "Narrow base");
    const own = await addedProjectPipeline(page, project.id, base, "Narrow own");
    await page.setViewportSize({ width: 390, height: 844 });
    for (const address of [
      `/settings/pipelines/${base.id}`,
      `/projects/${project.id}/pipelines/${own.id}`,
    ]) {
      await page.goto(address);
      const flow = page.getByRole("region", { name: "Flow" });
      await expect(flow).toHaveAttribute("data-orientation", "down");
      await flow.getByRole("button", { name: "Tests", exact: true }).click();
      await expect(page.getByRole("region", { name: "Tests", exact: true })).toBeVisible();
      const sideways = await page.evaluate(() => {
        const scrolling = document.scrollingElement;
        return scrolling ? scrolling.scrollWidth - scrolling.clientWidth : 0;
      });
      expect(sideways).toBeLessThanOrEqual(0);
      // Down, each Stage sits under the one before it.
      const build = await boxOf(flow.locator('[data-flow-stage="build"]'));
      const tests = await boxOf(flow.locator('[data-flow-stage="tests"]'));
      expect(tests.y).toBeGreaterThan(build.y + build.height - 1);
    }
  } finally {
    await repository.remove();
  }
});

async function boxOf(
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("Not laid out");
  return box;
}

/** `boxOf` once two reads in a row agree, as the flow canvas measures its cards and fits its view. */
async function settledBoxOf(
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  let last = await boxOf(locator);
  await expect
    .poll(async () => {
      const now = await boxOf(locator);
      const same = now.x === last.x && now.y === last.y;
      last = now;
      return same;
    })
    .toBe(true);
  return last;
}

async function projectPipeline(page: Page, projectPipelineId: string): Promise<ProjectPipeline> {
  return projectPipelineSchema.parse(
    await (await page.request.get(`/api/project-pipelines/${projectPipelineId}`)).json(),
  );
}

async function addedPipeline(
  page: Page,
  name: string,
  stages: readonly Stage[],
): Promise<Pipeline> {
  const response = await page.request.post("/api/pipelines", {
    data: { name, description: "", stages },
  });
  expect(response.status()).toBe(201);
  return pipelineSchema.parse(await response.json());
}

async function libraryPipeline(page: Page, pipelineId: string): Promise<Pipeline> {
  return pipelineSchema.parse(
    await (await page.request.get(`/api/pipelines/${pipelineId}`)).json(),
  );
}

async function stageTemplates(page: Page): Promise<StageTemplate[]> {
  return stageTemplateListSchema.parse(
    await (await page.request.get("/api/stage-templates")).json(),
  );
}

async function removeStageTemplate(page: Page, template: StageTemplate | undefined): Promise<void> {
  if (!template) return;
  const response = await page.request.delete(`/api/stage-templates/${template.id}`);
  expect(response.status()).toBe(204);
}

/** A Project of the test's own, through the API, so its Task can be edited for itself. */
async function addedProject(
  page: Page,
  repositoryPath: string,
  name: string,
  defaultPipeline: string,
): Promise<Project> {
  const newProject: NewProject = {
    name,
    path: repositoryPath,
    baseBranch: "main",
    mark: { label: "ST", colour: "violet" },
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
    defaultPipeline,
  };
  const response = await page.request.post("/api/projects", { data: newProject });
  expect(response.status()).toBe(201);
  return projectSchema.parse(await response.json());
}

// Nothing is saved: the first engine's name is the Office's, which other files read.
test("Settings › Engines' rows hold one line each, a long name cut beside the Office default", async ({
  page,
}) => {
  const longName = "Claude Code on the research team's long-lived account, kept for the night runs";
  await page.goto("/settings/engines");
  const list = page.getByRole("navigation", { name: "Engines" });
  const officeDefault = list.getByRole("button").filter({ hasText: "Office default" });
  await officeDefault.click();
  await page.locator(".engine-detail").getByLabel("Name", { exact: true }).fill(longName);
  // An API endpoint without a model shows its warning mark.
  await page.getByRole("button", { name: "Add an engine" }).click();
  await page.getByRole("menu").getByRole("button", { name: "API endpoint", exact: true }).click();
  await expect(list.getByLabel("It offers no model yet")).toBeVisible();
  await expect(officeDefault).toContainText(longName);
  // The kind shows as an icon, and screen readers still read it in the row's text.
  await expect(officeDefault).toContainText("Claude Code ·");

  await screenshotEachLook(page, list, "settings-engines", async () => {
    const nameCut = await officeDefault
      .locator(".pick-list-name")
      .evaluate((name) => name.scrollWidth > name.clientWidth);
    expect(nameCut).toBe(true);
  });
  await page.getByRole("button", { name: "Discard" }).click();

  // With no engine listed, the list says how to add one.
  await page.route("**/api/settings/engines", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const saved = (await response.json()) as EngineSettings;
    return route.fulfill({ response, json: { ...saved, engines: [], officeDefault: null } });
  });
  await page.reload();
  await expect(list).toHaveText(
    "No engine yet. Add a Claude Code, Codex, Copilot CLI or Gemini CLI engine or an API endpoint with Add an engine.",
  );
  await page.screenshot({
    path: path.join(SCREENSHOTS, "light-1600-settings-engines-empty.png"),
  });
  // A read still in the route as the test ends would fail the next one.
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

/** The one saved engine shown beside a test's own, the Office default's: other files save engines too. */
function savedShown({ engines, officeDefault }: EngineSettings): EngineSettings["engines"] {
  return engines.filter(({ id }) => id === (officeDefault?.engineId ?? engines[0]?.id));
}

// The engines' settings are routed, never saved: people.e2e.ts lists Stand-in Engines of its own
// meanwhile. Each request a Save sends is checked and answered as the service answers it.
test("Settings › Engines' Stand-in Engines are added, reordered and saved with the switch's context size", async ({
  page,
}) => {
  const nightRuns = {
    id: "night-runs",
    name: "Night runs",
    kind: "claude-code",
    defaultModel: "claude-sonnet-5-5",
    defaultEffort: null,
    claudeCodeP: false,
  } as const;
  let stored: Pick<EngineSettings, "standInEngines" | "askBeforeSwitchAbove"> = {
    standInEngines: [],
    askBeforeSwitchAbove: 100_000,
  };
  const sent: unknown[] = [];
  // Read apart from the page, which page.route doesn't reach.
  const saved = async (): Promise<EngineSettings> =>
    (await (await page.request.get("/api/settings/engines")).json()) as EngineSettings;
  const shown = async (): Promise<EngineSettings> => {
    const settings = await saved();
    return { ...settings, engines: [...savedShown(settings), nightRuns], ...stored };
  };
  await page.route("**/api/settings/engines", async (route) => {
    if (route.request().method() === "PUT") {
      const changes = route.request().postDataJSON() as EngineSettingsChange;
      sent.push(changes);
      stored = { ...stored, ...changes };
    }
    return route.fulfill({ json: await shown() });
  });
  await page.route("**/api/settings/stand-in-engines/*", async (route) => {
    const engineId = decodeURIComponent(
      new URL(route.request().url()).pathname.split("/").at(-1) ?? "",
    );
    const others = stored.standInEngines.filter((each) => each !== engineId);
    if (route.request().method() === "DELETE") {
      sent.push({ removed: engineId });
      stored = { ...stored, standInEngines: others };
    } else {
      const { after } = route.request().postDataJSON() as StandInPlace;
      sent.push({ placed: engineId, after });
      const at = after === null ? 0 : others.indexOf(after) + 1;
      stored = {
        ...stored,
        standInEngines: [...others.slice(0, at), engineId, ...others.slice(at)],
      };
    }
    return route.fulfill({ json: await shown() });
  });
  await page.goto("/settings/engines");
  const firstSaved = savedShown(await saved())[0];
  expect(firstSaved).toBeDefined();
  const firstName = firstSaved?.name ?? "";

  const card = page
    .locator("section")
    .filter({ has: page.locator(".stand-in-engines") })
    .last();
  await expect(card).toContainText("No Stand-in Engine yet");
  const add = card.getByLabel("Add a stand-in");
  await add.selectOption({ label: nightRuns.name });
  await add.selectOption({ label: firstName });
  const rows = card.getByRole("list", { name: "Stand-in Engines" }).getByRole("listitem");
  await expect(rows).toHaveText([`1${nightRuns.name}`, `2${firstName}`]);
  // Every saved engine is listed: nothing is left to add.
  await expect(add).toBeDisabled();
  await expect(card.getByRole("button", { name: `Move ${nightRuns.name} up` })).toBeDisabled();
  await expect(card.getByRole("button", { name: `Move ${firstName} down` })).toBeDisabled();
  await card.getByRole("button", { name: `Move ${firstName} up` }).click();
  await expect(rows).toHaveText([`1${firstName}`, `2${nightRuns.name}`]);

  const size = card.getByLabel("Ask before switching a Stage whose context is over");
  await expect(size).toHaveValue("100000");
  // A size that isn't a whole number of tokens holds Save.
  await size.fill("150k");
  await expect(card).toContainText("Give a whole number of tokens");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await expect(page.locator(".settings-actions").getByRole("status")).toContainText(
    "The context size under Stand-in Engines needs fixing before Save.",
  );
  await size.fill("150000");
  await size.blur();
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({
    path: path.join(TASK_SCREENSHOTS, "settings-engines-stand-in-engines.png"),
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // The size alone, then each engine placed after the one it follows.
  expect(sent).toEqual([
    { askBeforeSwitchAbove: 150_000 },
    { placed: firstSaved?.id, after: null },
    { placed: nightRuns.id, after: firstSaved?.id },
  ]);

  await page.reload();
  await expect(rows).toHaveText([`1${firstName}`, `2${nightRuns.name}`]);
  await expect(size).toHaveValue("150000");
  await card
    .getByRole("button", { name: `Remove ${nightRuns.name} from the Stand-in Engines` })
    .click();
  await expect(rows).toHaveText([`1${firstName}`]);
  await expect(add).toBeEnabled();
});

// The engines' settings are routed, never saved, as above: two engines of the test's own are shown
// beside the saved ones, and each request a Save sends is checked and answered as the service would.
test("Settings › Engines' Office default is an engine type and one of its accounts, and a Default effort shows in the row's line", async ({
  page,
}) => {
  const nightRuns = {
    id: "night-runs",
    name: "Night runs",
    kind: "claude-code",
    defaultModel: "claude-sonnet-5-5",
    defaultEffort: "max",
    claudeCodeP: false,
  } as const;
  const lunaRuns = {
    id: "luna-runs",
    name: "Luna runs",
    kind: "codex",
    defaultModel: "gpt-6-luna",
    defaultEffort: null,
  } as const;
  let stored: Partial<Pick<EngineSettings, "engines" | "officeDefault">> = {};
  const sent: { readonly path: string; readonly body: unknown }[] = [];
  await page.route(/\/api\/settings\/engines(\/(night|luna)-runs)?$/, async (route) => {
    const saved = (await (
      await page.request.get("/api/settings/engines")
    ).json()) as EngineSettings;
    const shown: EngineSettings = {
      ...saved,
      engines: [...saved.engines, nightRuns, lunaRuns],
      ...stored,
    };
    if (route.request().method() === "PUT") {
      const { pathname } = new URL(route.request().url());
      const body = route.request().postDataJSON() as EngineChange & EngineSettingsChange;
      sent.push({ path: pathname, body });
      stored = pathname.endsWith(`/${lunaRuns.id}`)
        ? {
            ...stored,
            engines: shown.engines.map((engine) =>
              engine.id === lunaRuns.id
                ? { ...engine, defaultEffort: body.engine.defaultEffort ?? null }
                : engine,
            ),
          }
        : { ...stored, officeDefault: body.officeDefault ?? shown.officeDefault };
      return route.fulfill({ json: { ...shown, ...stored } });
    }
    return route.fulfill({ json: shown });
  });
  // Neither of the test's own engines has a folder to read: both read as signed out.
  await page.route(/\/api\/settings\/engines\/(night|luna)-runs\/account$/, (route) =>
    route.fulfill({
      json: { signedIn: false, pastedToken: false, apiKey: false, email: null, plan: null },
    }),
  );
  await page.goto("/settings/engines");
  await page.setViewportSize({ width: 1600, height: 1100 });

  const officeDefault = page.getByRole("group", { name: "Office default" });
  const engineType = officeDefault.getByRole("combobox", { name: "Engine type" });
  const account = officeDefault.getByRole("combobox", { name: "Account" });
  await expect(engineType).toHaveValue("claude-code");
  await expect(account.getByRole("option", { name: nightRuns.name })).toHaveCount(1);
  await expect(account.getByRole("option", { name: lunaRuns.name })).toHaveCount(0);
  // Picking a type picks its first account, and offers that type's engines only.
  await engineType.selectOption({ label: "Codex" });
  await expect(account.getByRole("option", { name: lunaRuns.name })).toHaveCount(1);
  await expect(account.getByRole("option", { name: nightRuns.name })).toHaveCount(0);
  const firstCodex = await account.getByRole("option").first().getAttribute("value");
  await expect(account).toHaveValue(firstCodex ?? "");
  await account.selectOption({ label: lunaRuns.name });
  await expect(
    page.getByText(
      "Where every session runs unless a Project, an Initiative or a Task sets another.",
    ),
  ).toBeVisible();

  // The list's rows sit under a heading per engine type, Claude Code first.
  const list = page.getByRole("navigation", { name: "Engines" });
  await expect(list.getByRole("heading", { level: 4 }).first()).toHaveText("Claude Code");
  await expect(list.getByRole("list", { name: "Codex" })).toContainText(lunaRuns.name);
  const nightRow = list.getByRole("button", { name: /^Night runs/ });
  await expect(nightRow).toContainText("Signed out · Sonnet 5.5 · effort max");
  const lunaRow = list.getByRole("button", { name: /^Luna runs/ });
  await expect(lunaRow).toContainText("Signed out · gpt-6-luna");
  await expect(lunaRow).not.toContainText("effort");

  await lunaRow.click();
  const luna = page.getByRole("group", { name: lunaRuns.name, exact: true });
  const effort = luna.getByRole("combobox", { name: "Default effort" });
  await expect(effort).toHaveValue("");
  await expect(luna.getByText("Left to Codex.")).toBeVisible();
  // Codex takes no Max.
  await expect(effort.getByRole("option")).toHaveText([
    "Not set",
    "Low",
    "Medium",
    "High",
    "Extra high",
  ]);
  await effort.selectOption({ label: "High" });
  await expect(lunaRow).toContainText("Signed out · gpt-6-luna · effort high");
  await expect(luna.getByText("Left to Codex.")).toHaveCount(0);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // Only what changed: Luna runs on its own, then the Office default; Night runs isn't sent.
  expect(sent).toEqual([
    {
      path: `/api/settings/engines/${lunaRuns.id}`,
      body: {
        engine: {
          name: lunaRuns.name,
          kind: "codex",
          defaultModel: lunaRuns.defaultModel,
          defaultEffort: "high",
        },
      },
    },
    {
      path: "/api/settings/engines",
      body: { officeDefault: { engineType: "codex", engineId: lunaRuns.id } },
    },
  ]);

  await page.reload();
  await expect(engineType).toHaveValue("codex");
  await expect(account).toHaveValue(lunaRuns.id);
  await expect(lunaRow).toContainText("effort high");
  await expect(lunaRow).toContainText("Office default");
  await lunaRow.click();
  await expect(effort).toHaveValue("high");

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-palette", colorScheme);
    await page.screenshot({
      path: path.join(TASK_SCREENSHOTS, `settings-engines-office-default-${colorScheme}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 600, height: 1100 });
  await page.screenshot({
    path: path.join(TASK_SCREENSHOTS, "settings-engines-office-default-600.png"),
    fullPage: true,
  });
});

// The engines' settings are routed, never saved, as above, with a Codex engine of the test's own on
// the built-in list; Refresh models is routed too, its engine then answering with its own list.
test("Settings › Engines' Refresh models lists the engine's models, keeping a default it no longer offers marked", async ({
  page,
}) => {
  const labCodex = {
    id: "lab-codex",
    name: "Lab Codex",
    kind: "codex",
    defaultModel: "gpt-5.6-terra",
    defaultEffort: null,
  } as const;
  const listedAt = new Date().toISOString();
  let refreshes = 0;
  await page.route("**/api/settings/engines", async (route) => {
    const saved = (await (
      await page.request.get("/api/settings/engines")
    ).json()) as EngineSettings;
    const modelList =
      refreshes === 0
        ? { models: ["gpt-6-luna", "gpt-5.6-terra"], listedAt: null }
        : { models: ["gpt-7-sol", "gpt-6-luna"], listedAt };
    return route.fulfill({
      json: {
        ...saved,
        engines: [...saved.engines, labCodex],
        modelLists: [
          ...(saved.modelLists ?? []).filter(({ engineId }) => engineId !== labCodex.id),
          { engineId: labCodex.id, listsItsModels: true, ...modelList },
        ],
      } satisfies EngineSettings,
    });
  });
  await page.route(/\/api\/settings\/engines\/lab-codex\/account$/, (route) =>
    route.fulfill({
      json: { signedIn: false, pastedToken: false, apiKey: false, email: null, plan: null },
    }),
  );
  await page.route(/\/api\/settings\/engines\/lab-codex\/models\/refresh$/, (route) => {
    refreshes += 1;
    return route.fulfill({ status: 204 });
  });
  await page.goto("/settings/engines");
  await page.setViewportSize({ width: 1600, height: 1100 });

  await page
    .getByRole("navigation", { name: "Engines" })
    .getByRole("button", { name: /^Lab Codex/ })
    .click();
  const lab = page.getByRole("group", { name: labCodex.name, exact: true });
  const defaultModel = lab.getByRole("combobox", { name: "Default model" });
  await expect(lab.getByText("Models: the built-in list, until the engine answers.")).toBeVisible();
  await expect(defaultModel.getByRole("option")).toHaveText(["gpt-6-luna", "gpt-5.6-terra"]);
  await expect(defaultModel).toHaveValue("gpt-5.6-terra");

  await lab.getByRole("button", { name: "Refresh models" }).click();
  await expect(lab.getByText(/^Models listed at \d\d:\d\d$/)).toBeVisible();
  expect(refreshes).toBe(1);
  await expect(defaultModel.getByRole("option")).toHaveText([
    "gpt-7-sol",
    "gpt-6-luna",
    "gpt-5.6-terra · No longer offered",
  ]);
  await expect(defaultModel).toHaveValue("gpt-5.6-terra");
  await expect(
    lab.getByText("The engine no longer offers it. It stays until another is picked."),
  ).toBeVisible();
  // Nothing changed in the draft, so nothing waits for Save.
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

// Routed as above, with an engine of the test's own that has usage windows. The service's clock is
// Warsaw's and the browser's New York's, so a time shown at 17:00 is on the service's.
test.describe("Settings › Engines' Window start", () => {
  test.use({ timezoneId: "America/New_York" });

  test("the user sets times and the start after each reset, a refusal shows its reasons, and a start skipped shows live", async ({
    page,
  }) => {
    const nightRuns = {
      id: "night-runs",
      name: "Night runs",
      kind: "claude-code",
      defaultModel: "claude-sonnet-5-5",
      defaultEffort: null,
      claudeCodeP: false,
    } as const;
    let windowStart: EngineWindowStart = {
      engineId: nightRuns.id,
      startAtTimes: [],
      startAfterReset: false,
      nextStartAt: null,
      last: {
        at: "2026-01-12T16:00:00.000Z",
        outcome: "started",
        reason: null,
        error: null,
        trigger: "after-reset",
        fiveHourResetsAt: "2026-01-12T21:00:00.000Z",
      },
    };
    let refusing = true;
    const sent: EngineChange[] = [];
    await page.route(/\/api\/settings\/engines(\/night-runs)?$/, async (route) => {
      // Read apart from the page, which page.route doesn't reach.
      const saved = (await (
        await page.request.get("/api/settings/engines")
      ).json()) as EngineSettings;
      const shown = (): EngineSettings => ({
        ...saved,
        engines: [...saved.engines, nightRuns],
        windowStarts: [...saved.windowStarts, windowStart],
        timeZone: "Europe/Warsaw",
      });
      if (route.request().method() === "PUT") {
        const change = route.request().postDataJSON() as EngineChange;
        sent.push(change);
        if (refusing) {
          refusing = false;
          return route.fulfill({
            status: 422,
            json: {
              message: "The engines weren't saved.",
              reasons: [
                "Night runs: 07:30 is set twice.",
                "Night runs: 21:15 isn't a time of day.",
              ],
            },
          });
        }
        windowStart = {
          ...windowStart,
          ...change.windowStart,
          nextStartAt: "2030-01-15T06:30:00.000Z",
        };
        return route.fulfill({ json: shown() });
      }
      return route.fulfill({ json: shown() });
    });
    await page.route(/\/api\/settings\/engines\/night-runs\/account$/, (route) =>
      route.fulfill({
        json: { signedIn: false, pastedToken: false, apiKey: false, email: null, plan: null },
      }),
    );
    // The event stream stands for the service, so the test sends the Window start's event itself
    // once the page is subscribed and has read everything again.
    const streams: WebSocketRoute[] = [];
    let caughtUp: Promise<unknown> | undefined;
    await page.routeWebSocket(/\/api\/events$/, (stream) => {
      const service = stream.connectToServer();
      service.onMessage((message) => {
        if (typeof message === "string" && message.includes('"type":"subscriptions"')) {
          caughtUp ??= page.waitForResponse(
            (response) =>
              response.url().endsWith("/api/settings/engines") &&
              response.request().method() === "GET",
          );
        }
        stream.send(message);
      });
      streams.push(stream);
    });
    await page.goto("/settings/engines");
    await page.setViewportSize({ width: 1600, height: 1100 });

    const list = page.getByRole("navigation", { name: "Engines" });
    // A saved engine without usage windows shows no Window start, nor one not saved yet.
    const saved = (await (
      await page.request.get("/api/settings/engines")
    ).json()) as EngineSettings;
    const withoutWindows = saved.engines.find(
      ({ id }) => !saved.windowStarts.some(({ engineId }) => engineId === id),
    );
    if (withoutWindows) {
      await list.getByRole("button", { name: new RegExp(`^${withoutWindows.name}`) }).click();
      await expect(
        page.getByRole("group", { name: withoutWindows.name, exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("region", { name: "Window start" })).toHaveCount(0);
    }
    await list.getByRole("button", { name: /^Night runs/ }).click();
    const block = page.getByRole("region", { name: "Window start" });
    await expect(block).toContainText("Last: started Mon 12 Jan 17:00");
    await expect(block).not.toContainText("Next start");
    await expect(block.locator('input[type="time"]')).toHaveCount(0);

    // Set times start with the next whole hour on the service's clock, beside its time zone.
    await block.getByText("Start at set times").click();
    const firstTime = block.getByLabel("Set time 1");
    await expect(firstTime).toHaveValue(/^\d\d:00$/);
    await expect(block).toContainText("Times in Europe/Warsaw");
    await block.getByRole("button", { name: "Add a time" }).click();
    await block.getByLabel("Set time 2").fill("21:15");
    await block.getByRole("button", { name: "Add a time" }).click();
    const save = page.getByRole("button", { name: "Save", exact: true });
    const saveBar = page.locator(".settings-actions");
    // An empty time, then a repeated one, holds Save and names the engine.
    await expect(save).toBeDisabled();
    await expect(saveBar.getByRole("status")).toContainText(
      "A time under Window start of Night runs needs fixing before Save.",
    );
    await block.getByLabel("Set time 3").fill("21:15");
    await expect(block).toContainText("21:15 is set already.");
    await expect(save).toBeDisabled();
    // Show it brings the engine's Settings tab back from another tab.
    await page.getByRole("tab", { name: "Models and prices" }).click();
    await saveBar.getByRole("button", { name: "Show it" }).click();
    await expect(block.getByLabel("Set time 3")).toHaveValue("21:15");
    await block.getByLabel("Set time 3").fill("07:30");
    const first = await firstTime.inputValue();
    await block.getByRole("button", { name: `Remove ${first}` }).click();
    await expect(block.getByLabel("Set time 3")).toHaveCount(0);
    await block.getByText("Start again after each reset").click();
    await expect(saveBar).toContainText("Unsaved changes");

    // The service's refusal shows every reason, and the draft stays for another try.
    await save.click();
    const refusal = page.getByRole("status").filter({ hasText: "The engines weren't saved" });
    await expect(refusal).toContainText("Night runs: 07:30 is set twice.");
    await expect(refusal).toContainText("Night runs: 21:15 isn't a time of day.");
    await save.click();
    await expect(saveBar.getByText("Saved", { exact: true })).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]?.windowStart).toEqual({
      startAtTimes: ["07:30", "21:15"],
      startAfterReset: true,
    });
    await expect(block).toContainText("Next start Tue 15 Jan 07:30");

    // A start skipped since shows without a reload, and an edit not saved yet stays as it was.
    await expect.poll(() => caughtUp).toBeDefined();
    await caughtUp;
    await block.getByText("Start again after each reset").click();
    await expect(saveBar).toContainText("Unsaved changes");
    windowStart = {
      ...windowStart,
      last: {
        at: "2026-01-14T16:00:00.000Z",
        outcome: "skipped",
        reason: "window-running",
        error: null,
        trigger: "set-time",
        fiveHourResetsAt: null,
      },
    };
    const event = {
      type: "engine.window-start-changed",
      engineId: nightRuns.id,
      occurredAt: new Date().toISOString(),
    };
    for (const stream of streams) stream.send(JSON.stringify({ type: "event", event }));
    await expect(block).toContainText(
      "Last: skipped Wed 14 Jan 17:00 · 5-hour window already running",
    );
    await expect(saveBar).toContainText("Unsaved changes");
    await expect(block.getByLabel("Set time 2")).toHaveValue("21:15");

    const detail = page.locator(".library-detail");
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveAttribute("data-palette", colorScheme);
      await detail.screenshot({
        path: path.join(TASK_SCREENSHOTS, `settings-engines-window-start-${colorScheme}.png`),
      });
    }
    await page.emulateMedia({ colorScheme: "light" });
  });
});

/**
 * For each palette and at 1600 and 600 wide: the list's rows of as many lines all one height, each
 * mark inside its row, nothing scrolling sideways, then a screenshot of the list beside its detail.
 */
async function screenshotEachLook(
  page: Page,
  list: Locator,
  name: string,
  check?: () => Promise<void>,
): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-palette", colorScheme);
    for (const width of [1600, 600]) {
      await page.setViewportSize({ width, height: 900 });
      const rows = await list.locator(".pick-list-row > *").evaluateAll((items) =>
        items.map((item) => {
          const row = item.getBoundingClientRect();
          return {
            lines: item.querySelectorAll(".pick-list-line").length,
            height: Math.round(row.height),
            marksInside: [...item.querySelectorAll(".pick-list-aside > *")].every((mark) => {
              const box = mark.getBoundingClientRect();
              return box.top >= row.top && box.bottom <= row.bottom && box.right <= row.right;
            }),
          };
        }),
      );
      for (const lines of new Set(rows.map((row) => row.lines))) {
        const heights = rows.filter((row) => row.lines === lines).map(({ height }) => height);
        expect(new Set(heights).size).toBe(1);
      }
      expect(rows.every(({ marksInside }) => marksInside)).toBe(true);
      const sideways = await page
        .locator("html")
        .evaluate((html) => html.scrollWidth - html.clientWidth);
      expect(sideways).toBe(0);
      await check?.();
      await page.locator(".settings-split").screenshot({
        path: path.join(SCREENSHOTS, `${colorScheme}-${width}-${name}.png`),
      });
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1600, height: 900 });
}

// Account › Appearance, here since it moved from Settings. A palette and a density are each user's,
// so each test chooses as a user of its own and the shared user's stay as every file expects.
/**
 * Presses an Appearance choice and waits for its save: the page shows it at once, and a reload
 * before the save lands reads the one before.
 */
async function chosen(page: Page, choice: Locator): Promise<void> {
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/account/appearance") && response.request().method() === "PUT",
  );
  await choice.click();
  expect((await saved).ok()).toBe(true);
}

asOwnUser.describe("Account › Appearance", () => {
  // A system in dark, so each choice shows as a change from what the system gives.
  asOwnUser.use({ colorScheme: "dark" });

  asOwnUser(
    "switches every palette and Follow the system, each kept across reloads",
    async ({ page }) => {
      // Settings › Appearance's old address leads to it.
      await page.goto("/settings/appearance");
      await expect(page).toHaveURL(/\/account\/appearance$/);
      const html = page.locator("html");
      const palette = page.getByRole("group", { name: "Palette" });
      await expect(palette.getByRole("button", { name: "Follow the system" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(html).toHaveAttribute("data-palette", "dark");

      // Each card previews its own palette, whatever palette is shown.
      const previewColours = await palette
        .locator(".palette-preview")
        .evaluateAll((previews) => previews.map((preview) => getComputedStyle(preview).background));
      expect(new Set(previewColours).size).toBe(previewColours.length);

      for (const [name, shown, base] of [
        ["Light", "light", "light"],
        ["Dark", "dark", "dark"],
        ["Graphite", "graphite", "dark"],
        ["Paper", "paper", "light"],
        ["Midnight", "midnight", "dark"],
        ["Mist", "mist", "light"],
        ["Mocha", "mocha", "dark"],
        ["Sage", "sage", "light"],
        ["Lagoon", "lagoon", "dark"],
        ["Cobalt", "cobalt", "light"],
        ["Contrast light", "contrast-light", "light"],
        ["Contrast dark", "contrast-dark", "dark"],
      ] as const) {
        await chosen(page, palette.getByRole("button", { name, exact: true }));
        await expect(html).toHaveAttribute("data-palette", shown);
        await expect(html).toHaveAttribute("data-theme", base);
        await page.reload();
        await expect(html).toHaveAttribute("data-palette", shown);
        await expect(html).toHaveAttribute("data-theme", base);
        await expect(palette.getByRole("button", { name, exact: true })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        for (const width of [1600, 600]) {
          await page.setViewportSize({ width, height: 900 });
          const sideways = await html.evaluate((root) => root.scrollWidth - root.clientWidth);
          expect(sideways).toBe(0);
          await page.screenshot({
            path: path.join(SCREENSHOTS, `${shown}-${width}-account-appearance.png`),
          });
        }
        await page.setViewportSize({ width: 1600, height: 900 });
      }

      await chosen(page, palette.getByRole("button", { name: "Follow the system" }));
      await page.reload();
      await expect(palette.getByRole("button", { name: "Follow the system" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(html).toHaveAttribute("data-palette", "dark");
      await page.emulateMedia({ colorScheme: "light" });
      await expect(html).toHaveAttribute("data-palette", "light");
    },
  );

  asOwnUser("switches to Compact and to Relaxed, each kept across reloads", async ({ page }) => {
    await page.goto("/account/appearance");
    const html = page.locator("html");
    const density = page.getByRole("group", { name: "Density" });
    const accountPage = page.locator(".account-page");
    await expect(density.getByRole("button", { name: "Comfortable" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(html).toHaveAttribute("data-density", "comfortable");

    // Each card previews its own density, whatever density is shown.
    const previewHeights = await density
      .locator(".density-preview")
      .evaluateAll((previews) => previews.map((preview) => preview.getBoundingClientRect().height));
    expect(previewHeights).toEqual(previewHeights.toSorted((a, b) => a - b));
    expect(new Set(previewHeights).size).toBe(3);

    for (const [name, shown, pagePadding] of [
      ["Compact", "compact", 16],
      ["Relaxed", "relaxed", 32],
      ["Comfortable", "comfortable", 24],
    ] as const) {
      await chosen(page, density.getByRole("button", { name }));
      await expect(html).toHaveAttribute("data-density", shown);
      await page.reload();
      await expect(html).toHaveAttribute("data-density", shown);
      await expect(density.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
      // The page pads --pad-page at that density.
      const padding = await accountPage.evaluate((element) => getComputedStyle(element).paddingTop);
      expect(Number.parseFloat(padding)).toBe(pagePadding);
      // A density changes no colour.
      await expect(html).toHaveAttribute("data-palette", "dark");
      for (const width of [1600, 600]) {
        await page.setViewportSize({ width, height: 900 });
        const sideways = await html.evaluate((root) => root.scrollWidth - root.clientWidth);
        expect(sideways).toBe(0);
        await page.screenshot({
          path: path.join(SCREENSHOTS, `${shown}-${width}-account-appearance.png`),
          fullPage: true,
        });
      }
      await page.setViewportSize({ width: 1600, height: 900 });
    }
  });
});

test(
  "the flow canvas moves with the right mouse button, zooms, fits the whole Pipeline and goes full screen, on a Project Pipeline too",
  { tag: "@smoke" },
  async ({ page }) => {
    test.setTimeout(180_000);
    const repository = await createTemporaryRepository();
    try {
      const project = await addedProject(page, repository.path, `Canvas ${Date.now()}`, "full");
      const base = await addedBasePipeline(page, "Canvas base");
      const own = await addedProjectPipeline(page, project.id, base, "Canvas own");

      // Full has more Stages than fit beside the list at 100%. By its address, so a narrow window
      // shows it rather than the list, and by its id, as tests running alongside add and remove
      // Pipelines in the list.
      await page.goto("/settings/pipelines/full");
      const flow = page.getByRole("region", { name: "Flow" });
      const view = page.getByRole("group", { name: /^Flow view/ });
      const tools = page.getByRole("toolbar", { name: "Canvas" });
      await expect(flow.locator("[data-flow-stage]").first()).toBeVisible();
      // It opens fitted, which is below 100% when it doesn't fit, with the whole Pipeline in view.
      await expect(tools.getByRole("button", { name: /^Zoom: \d+%$/ })).toBeVisible();
      await expect(tools.getByRole("button", { name: "Zoom: 100%" })).toHaveCount(0);
      await expect(page.getByRole("group", { name: /^Overview/ })).toHaveCount(0);
      await expect(tools.getByRole("button", { name: "Overview" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      await page.screenshot({ path: path.join(TASK_SCREENSHOTS, "settings-pipelines-tab.png") });
      await screenshotScenario(page, "settings-pipelines-canvas", { inView: view });

      // The rest moves around at 100%.
      await tools.getByRole("button", { name: /^Zoom: \d+%$/ }).click();
      await page.getByRole("menu").getByRole("button", { name: /^100%/ }).click();
      await expect(tools.getByRole("button", { name: "Zoom: 100%" })).toBeVisible();

      // The right button moves the view, and opens no menu.
      const transform = (): Promise<string> =>
        page.locator(".flow-viewport-content").evaluate((content) => content.style.transform);
      const before = await transform();
      const frame = await boxOf(view);
      await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
      await page.mouse.down({ button: "right" });
      await page.mouse.move(frame.x + frame.width / 2 - 240, frame.y + frame.height / 2, {
        steps: 6,
      });
      await page.mouse.up({ button: "right" });
      expect(await transform()).not.toBe(before);
      await expect(page.getByRole("menu")).toHaveCount(0);

      // Scrolling zooms out around the pointer, and under 60% a card shows only its name.
      await page.mouse.wheel(0, 400);
      await expect(tools.getByRole("button", { name: "Zoom: 100%" })).toHaveCount(0);

      // Fit shows every Stage inside the view.
      await tools.getByRole("button", { name: "Fit the Pipeline" }).click();
      await expect(page.getByRole("group", { name: /^Overview/ })).toHaveCount(0);
      const fitted = await boxOf(view);
      for (const card of await flow.locator("[data-flow-stage]").all()) {
        const box = await card.boundingBox();
        if (!box) throw new Error("A Stage isn't laid out");
        expect(box.x).toBeGreaterThanOrEqual(fitted.x - 1);
        expect(box.x + box.width).toBeLessThanOrEqual(fitted.x + fitted.width + 1);
      }
      await screenshotScenario(page, "settings-pipelines-canvas-fitted", { inView: view });

      // Full screen covers the window, with Save at hand; Escape brings the editor back.
      await tools.getByRole("button", { name: "Full screen" }).click();
      const fullScreen = page.getByRole("dialog", { name: "Stages and routes, full screen" });
      await expect(fullScreen).toBeVisible();
      await expect(fullScreen.getByRole("button", { name: "Save the Pipeline" })).toBeVisible();
      await page.screenshot({
        path: path.join(TASK_SCREENSHOTS, "settings-pipelines-full-screen.png"),
      });
      await page.keyboard.press("Escape");
      await expect(fullScreen).toHaveCount(0);
      await expect(flow).toBeVisible();

      // The Stage templates are the second tab.
      await page.getByRole("tab", { name: /^Stage templates/ }).click();
      await expect(page.getByRole("navigation", { name: "Stage templates" })).toBeVisible();
      await page.screenshot({
        path: path.join(TASK_SCREENSHOTS, "settings-stage-templates-tab.png"),
      });

      // A Project Pipeline is a whole Pipeline on the same canvas.
      await page.goto(`/projects/${project.id}/pipelines/${own.id}`);
      await expect(flow.locator('[data-flow-stage="linux"]')).toBeVisible();
      await expect(tools.getByRole("button", { name: "Fit the Pipeline" })).toBeVisible();
      await screenshotScenario(page, "project-pipelines-canvas", { inView: view });
    } finally {
      await repository.remove();
    }
  },
);

// Settings › Files spaces (docs/spec/screens/settings.md, "Files spaces") on local-disk Files
// spaces named in full by each test, as every file runs on one Office and lists every Files space.
const filesSpaceToasts = (page: Page): Locator => page.locator(".toasts");
const filesSpaceHead = (page: Page, name: string): Locator =>
  page.getByRole("heading", { level: 2, name, exact: true });
const nameField = (page: Page): Locator => page.getByRole("textbox", { name: "Name", exact: true });
const saveButton = (page: Page): Locator => page.getByRole("button", { name: "Save", exact: true });
/** A folder of the test's own under the Office's `files/`, the only part a Files space may name. */
const ownFolder = (): string => path.join(E2E_OFFICE_DATA, "files", `e2e-${crypto.randomUUID()}`);

test.describe("Settings › Files spaces", () => {
  test(
    "a Files space is added on a new folder, renamed, rescanned and removed with its window",
    { tag: "@smoke" },
    async ({ page }) => {
      const name = `Settings shelf ${crypto.randomUUID().slice(0, 8)}`;
      await page.goto("/settings/files-spaces/new");
      await nameField(page).fill(name);
      await expect(
        page.getByRole("radio", { name: "A new folder in the Office data directory" }),
      ).toBeChecked();
      await saveButton(page).click();

      await expect(filesSpaceToasts(page).getByText(`${name} was added.`)).toBeVisible();
      await expect(page).toHaveURL(/\/settings\/files-spaces\/[^/]+$/);
      await expect(filesSpaceHead(page, name)).toBeVisible();
      await expect(page.getByText(/^Reachable · answered \d\d:\d\d$/)).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Files spaces" }).getByRole("link", { name }),
      ).toBeVisible();
      await expect(page.getByText("No Project space is set here.")).toBeVisible();

      const renamed = `${name} renamed`;
      await nameField(page).fill(renamed);
      await saveButton(page).click();
      await expect(filesSpaceToasts(page).getByText(`${renamed} was renamed.`)).toBeVisible();
      await expect(filesSpaceHead(page, renamed)).toBeVisible();

      await page.getByRole("button", { name: "Rescan", exact: true }).click();
      await expect(filesSpaceToasts(page).getByText(`${renamed} was rescanned.`)).toBeVisible();

      await page.getByRole("button", { name: "Remove", exact: true }).click();
      const window = page.getByRole("dialog", { name: `Remove ${renamed}?` });
      await expect(window).toContainText("Its files, its bin among them, stay in the storage.");
      await window.getByRole("button", { name: "Remove", exact: true }).click();
      await expect(
        filesSpaceToasts(page).getByText(`${renamed} was removed. Its files stay in the storage.`),
      ).toBeVisible();
      await expect(window).toBeHidden();
      await expect(
        page.getByRole("navigation", { name: "Files spaces" }).getByRole("link", { name: renamed }),
      ).toHaveCount(0);
    },
  );

  test("a Files space on a folder of this computer is Unreachable while the folder is gone, until Try again", async ({
    page,
  }) => {
    const name = `Settings far shelf ${crypto.randomUUID().slice(0, 8)}`;
    const folder = ownFolder();
    mkdirSync(folder, { recursive: true });
    await page.goto("/settings/files-spaces/new");
    await nameField(page).fill(name);
    await page.getByRole("radio", { name: "A folder on this computer" }).check();
    await page.getByRole("textbox", { name: "Absolute path" }).fill(folder);
    await saveButton(page).click();
    await expect(filesSpaceToasts(page).getByText(`${name} was added.`)).toBeVisible();
    await expect(filesSpaceHead(page, name)).toBeVisible();

    const away = `${folder}-away`;
    renameSync(folder, away);
    await page.getByRole("button", { name: "Rescan", exact: true }).click();
    const unreachable = page
      .getByRole("alert")
      .filter({ has: page.getByRole("button", { name: "Try again" }) });
    await expect(unreachable).toContainText("Unreachable");
    await expect(
      page
        .getByRole("navigation", { name: "Files spaces" })
        .getByRole("link", { name })
        .getByRole("img", { name: "Unreachable" }),
    ).toBeVisible();

    renameSync(away, folder);
    await unreachable.getByRole("button", { name: "Try again" }).click();
    await expect(unreachable).toBeHidden();
    await expect(page.getByText(/^Reachable · answered \d\d:\d\d$/)).toBeVisible();
  });

  test("changing a Files space's folder with Copy the files there copies them into the new one", async ({
    page,
  }) => {
    const { filesSpace } = await addLocalDiskFilesSpace(
      page.request,
      `Settings moving shelf ${crypto.randomUUID().slice(0, 8)}`,
    );
    await writeFileIn(page.request, filesSpace.id, "kept.md", "Kept across the copy\n");
    const target = ownFolder();
    mkdirSync(target, { recursive: true });

    await page.goto(`/settings/files-spaces/${filesSpace.id}`);
    await expect(filesSpaceHead(page, filesSpace.name)).toBeVisible();
    await page.getByRole("textbox", { name: "Absolute path" }).fill(target);
    await saveButton(page).click();

    const window = page.getByRole("dialog", { name: `Change ${filesSpace.name}'s storage` });
    const asked = window.getByRole("radiogroup", { name: "What happens to the files" });
    await expect(asked.getByRole("radio", { name: "Copy the files there" })).toBeChecked();
    await window.getByRole("button", { name: "Change the storage" }).click();
    await expect(window).toBeHidden();
    await expect(
      filesSpaceToasts(page).getByText(`${filesSpace.name} is being copied to its new storage.`),
    ).toBeVisible();

    // A copy of one small file may end before the meter is drawn: its ending is what stays.
    await expect(
      page.getByText("Copied. The old storage still holds the files; removing them is up to you."),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Being copied to its new storage" })).toHaveCount(
      0,
    );
    expect(readFileSync(path.join(target, "kept.md"), "utf8")).toBe("Kept across the copy\n");
    await expect(page.getByRole("textbox", { name: "Absolute path" })).toHaveValue(target);
  });

  test("Office limits keeps the Files spaces' Upload size limit and Bin period across reloads", async ({
    page,
  }) => {
    const before = await page.request.get("/api/settings/files-spaces");
    expect(before.ok(), await before.text()).toBe(true);
    const kept = filesSpaceSettingsSchema.parse(await before.json());
    try {
      await page.goto("/settings/office-limits?tab=keeping");
      const limit = page.getByRole("textbox", { name: "Upload size limit in GB" });
      const binPeriod = page.getByRole("status", { name: "the Bin period" });
      await expect(limit).toHaveValue("5");
      await expect(binPeriod).toHaveText("30 days");

      // Raised, never lowered, so no other file's upload is refused meanwhile.
      await limit.fill("6");
      await limit.press("Enter");
      await expect(limit).toBeEnabled();
      await page.getByRole("button", { name: "Raise the Bin period" }).click();
      await expect(binPeriod).toHaveText("31 days");
      await expect(page.getByText("The Files space settings can't be saved")).toHaveCount(0);

      await page.reload();
      await expect(limit).toHaveValue("6");
      await expect(binPeriod).toHaveText("31 days");
    } finally {
      const restored = await page.request.put("/api/settings/files-spaces", { data: kept });
      expect(restored.ok(), await restored.text()).toBe(true);
    }
  });
});
