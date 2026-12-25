// What each screenshot shows: its page and what it waits for before it is taken.
import { expect, type Locator, type Page } from "@playwright/test";
import { queryOfficeDatabase } from "../office-database.ts";
import { SEEDED_NOW, takeShot } from "./capture.ts";
import type { LiveSessions } from "./live.ts";
import type { SampleOffice } from "./seed.ts";

export interface PageShot {
  readonly name: string;
  readonly path: (office: SampleOffice) => string | Promise<string>;
  readonly ready: (page: Page) => Locator;
  /** What the shot does on the page once it is ready, before it is taken. */
  readonly arrange?: (page: Page) => Promise<void>;
}

const main = (page: Page): Locator => page.locator("main");

/** `YYYY-MM-DD` of the day before `SEEDED_NOW`'s, in UTC like every seeded time. */
const dayBeforeTheSeededOne = (): string =>
  new Date(SEEDED_NOW.getTime() - 24 * 60 * 60_000).toISOString().slice(0, 10);

/** A fresh office shows what an update changed in its Pipelines, which the sample office has had. */
async function hideUpdateNote(page: Page): Promise<void> {
  const hide = page.getByRole("button", { name: "Hide this note" });
  await hide.click();
  await expect(hide).toBeHidden();
}

const SETTINGS_SECTIONS = [
  "pipelines",
  "duties",
  "skills",
  "mcp-servers",
  "engines",
  "files-spaces",
  "users",
  "signing-in",
  "office-identity",
  "office-limits",
  "office-instructions",
  "prompt-templates",
  "drop-reasons",
  "telemetry",
  "updates",
] as const;

/** What each Settings section's shot opens, when not the section's own address. */
const SETTINGS_PATHS: Partial<
  Record<(typeof SETTINGS_SECTIONS)[number], (office: SampleOffice) => string>
> = {
  // The Files space with Dunder Mifflin Infinity's Project space, rather than the first by name.
  "files-spaces": (office) => `/settings/files-spaces/${office.filesSpaces.sharedDrive.id}`,
};

export const pageShots = (live: LiveSessions): readonly PageShot[] => [
  {
    name: "now",
    path: () => "/now",
    ready: (page) => page.getByText(/Which columns should the CSV hold/),
  },
  { name: "work-board", path: () => "/work", ready: main },
  { name: "work-ideas", path: () => "/work/ideas", ready: main },
  { name: "work-initiatives", path: () => "/work/initiatives", ready: main },
  { name: "work-pull-requests", path: () => "/work/pull-requests", ready: main },
  {
    name: "work-ci-runs",
    path: () => "/work/ci",
    ready: (page) => page.getByRole("button", { name: "Refresh" }),
    arrange: async (page) => {
      // A refresh within 10 s of the last listing answers that one, so it is pressed until the
      // listing that holds the seeded runs has run.
      await expect(async () => {
        await page.getByRole("button", { name: "Refresh" }).click();
        await expect(page.getByRole("row").filter({ hasText: "CI #" }).first()).toBeVisible({
          timeout: 3_000,
        });
      }).toPass({ timeout: 90_000 });
    },
  },
  {
    name: "work-days",
    // The day before the seeded one, the full day of the week behind it. Named by its date, since
    // the page's Today and Yesterday follow the service's clock, not the fixed one.
    path: () => `/work/days?day=${dayBeforeTheSeededOne()}`,
    ready: (page) => page.getByText(/^Tasks done/).first(),
  },
  {
    name: "work-archived",
    path: () => "/work/archived",
    ready: (page) => page.getByText("Tour of the app for new sales reps"),
  },
  { name: "projects", path: () => "/projects", ready: main },
  {
    name: "project",
    path: (office) => `/projects/${office.projects.infinity.id}`,
    ready: (page) => page.getByRole("list", { name: "Dunder Mifflin Infinity's Actions" }),
  },
  { name: "servers", path: () => "/servers", ready: main },
  {
    name: "files-spaces",
    path: (office) => `/files-spaces/${office.filesSpaces.sharedDrive.id}`,
    ready: (page) => page.getByRole("link", { name: "Branch handbook.md", exact: true }),
  },
  { name: "people", path: () => "/people", ready: main },
  {
    name: "authority",
    path: () => "/people/developer/role",
    ready: (page) => page.getByText("What the person may do with Office tools"),
    arrange: async (page) => {
      await page
        .getByRole("heading", { name: "Authority", exact: true })
        .evaluate((heading) => heading.scrollIntoView({ block: "start" }));
    },
  },
  { name: "stats", path: () => "/stats", ready: main },
  {
    name: "live-view",
    path: () => "/live-view",
    ready: (page) => page.getByRole("group", { name: "Zoom" }),
  },
  {
    name: "task",
    path: (office) => `/tasks/${office.taskIds["offline-orders"]}`,
    ready: (page) => page.getByText("Create a design").first(),
    arrange: async (page) => {
      // The Description folds away so the Plan and the Definition of Done are in the window.
      await page.getByRole("button", { name: /^Description/ }).click();
      await page.getByRole("button", { name: /^Definition of Done/ }).click();
      await page.getByRole("button", { name: /^Plan Goal/ }).click();
      await page.getByText("3 of 5 Reported met").scrollIntoViewIfNeeded();
    },
  },
  {
    name: "initiative",
    path: async () => {
      const [row] = await queryOfficeDatabase(
        `select id from initiatives where name = 'WUPHF.com'`,
        [],
      );
      return `/work/initiatives/${String(row?.["id"])}`;
    },
    ready: main,
  },
  {
    name: "decision",
    path: (office) => `/tasks/${office.taskIds["export-csv"]}`,
    ready: (page) => page.getByText(/Which columns should the CSV hold/).first(),
  },
  {
    name: "stage",
    path: (office) => `/tasks/${office.taskIds["offline-orders"]}`,
    ready: (page) => page.getByRole("button", { name: "Open the Stage history" }),
    arrange: async (page) => {
      await page.getByRole("button", { name: "Open the Stage history" }).click();
      // Details shows the tool lines and the commands' results among the messages.
      await page
        .getByRole("dialog")
        .getByRole("group", { name: "Details" })
        .getByRole("switch")
        .check();
    },
  },
  ...SETTINGS_SECTIONS.map((section): PageShot => ({
    name: `settings-${section}`,
    path: SETTINGS_PATHS[section] ?? (() => `/settings/${section}`),
    ready: main,
    ...(section === "pipelines" ? { arrange: hideUpdateNote } : {}),
  })),
  {
    name: "pipeline-editor",
    path: (office) => `/settings/pipelines/${office.pipelineId}`,
    ready: (page) => page.getByRole("toolbar", { name: "Canvas" }),
    arrange: async (page) => {
      // In the Settings page the flow fits at a third of its size, so it is shown full screen.
      await page.getByRole("button", { name: "Full screen", exact: true }).click();
      const editor = page.getByRole("dialog", { name: "Stages and routes, full screen" });
      await editor.getByRole("button", { name: "Fit the Pipeline", exact: true }).click();
      const flow = editor.getByRole("region", { name: "Flow" });
      for (const stage of ["Plan", "Publish"]) {
        await expect(flow.getByRole("button", { name: stage, exact: true })).toBeInViewport();
      }
    },
  },
  // Last: the chat drawer stays open on every page after it.
  {
    name: "chat",
    path: () => `/now?chat=cto&thread=${live.chatThreadId}`,
    ready: (page) => page.getByRole("complementary", { name: "Chat with Oscar" }),
  },
];

export async function takePageShots(
  page: Page,
  office: SampleOffice,
  shots: readonly PageShot[],
): Promise<void> {
  for (const shot of shots) {
    // The service's own notice of a newer Office is no part of the sample office.
    await queryOfficeDatabase(
      `delete from notifications where line ~ '^Commit [0-9a-f]+ is available'`,
      [],
    );
    await takeShot(page, shot.name, {
      path: await shot.path(office),
      ready: shot.ready,
      arrange: shot.arrange,
    });
  }
}
