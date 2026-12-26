import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import {
  experimentSchema,
  installedAppSchema,
  pipelineSchema,
  projectSchema,
  roadmapSchema,
  serverSchema,
  stageTemplateListSchema,
  taskSchema,
  type CiRunList,
  type NewProject,
  type Pipeline,
  type PullRequestList,
} from "@the-office/contracts";
import { z } from "zod";
import { addLocalDiskFilesSpace, deleteIntoBin, makeFolderIn, writeFileIn } from "./files-space.ts";
import { addedProjectPipeline } from "./project-pipelines.ts";
import { addInstalledAppRead } from "./installed-apps.ts";
import { seedInitiative } from "./seeded-initiative.ts";
import { seedShelfTool, TIP_SPLITTER_FILES } from "./shelf-tool.ts";
import { createTemporaryRepository, type TemporaryRepository } from "./temporary-repository.ts";

// No page scrolls sideways on a phone (docs/spec/4.1-ui-rules.md, Narrow pages): every route opens
// at 360x800 and 390x844 and neither the document nor `.shell-main`, the shell's page scroller,
// scrolls sideways; wide content scrolls or zooms inside a box of its own.
//
// Left out, as they open no page of their own:
// - `/`, `/activity`, `/settings`, `/settings/appearance`, `/settings/notifications`,
//   `/account`, `/projects/$id` and a path no route holds, which redirect to a route listed here
//   or show the Not found page;
// - `/sign-in/code`, which needs a sign-in pending in the browser;
// - `/projects/$id/actions/$actionKey`, which needs an Action of the Project;
// - `/projects/$id/routines/$routineId`, which needs a Routine of the Project.
test.use({ colorScheme: "light" });

/** What a route's path needs of the records this file seeds. */
interface Seeded {
  readonly projectId: string;
  readonly taskId: string;
  readonly initiativeId: string;
  readonly roadmapId: string;
  readonly experimentId: string;
  readonly projectPipelineId: string;
  readonly installedAppId: string;
  readonly serverId: string;
  /** A Server whose first host key waits for the user. */
  readonly unconfirmedServerId: string;
  readonly pipelineId: string;
  readonly stageTemplateId: string;
  readonly filesSpaceId: string;
  readonly filesFolderId: string;
  readonly filesFileId: string;
  readonly shelfToolId: string;
}

interface PhoneRoute {
  readonly path: (seeded: Seeded) => string;
  /**
   * What shows only once the page's wide content is in, so the check measures the page filled; the
   * level-1 heading when left out.
   */
  readonly ready?: (page: Page) => Locator;
  /** Opens signed out. */
  readonly signedOut?: boolean;
  /** Answers what a route reads that no screen can make. */
  readonly stub?: (page: Page, seeded: Seeded) => Promise<void>;
}

const ARCHIVED_TASK_TITLE = "A Task dropped, then archived";
const ARCHIVED_INITIATIVE_NAME = "Phone sweep done";
const ROADMAP_NAME = "A Roadmap whose name is long enough to wrap on a phone";
const EXPERIMENT_TITLE = "An Experiment whose title is long enough to wrap on a phone";
const PULL_REQUEST_TITLE =
  "A pull request whose title is long enough to need its own box on a phone";
const CI_RUN_TITLE = "A run whose title is long enough to need its own box on a phone";
const FILES_FOLDER_NAME = "A folder whose name is long enough to wrap on a phone";
const FILES_FILE_NAME = "a-file-whose-name-is-long-enough-to-need-its-own-lines-on-a-phone.md";
const FILES_BINNED_NAME = "a-file-in-the-bin-whose-name-is-long-enough-to-wrap.md";

const PHONE_ROUTES: readonly PhoneRoute[] = [
  { path: () => "/sign-in", signedOut: true },
  { path: () => "/setup", stub: stubFirstRunSetup },
  { path: () => "/account/profile" },
  { path: () => "/account/authenticator" },
  { path: () => "/account/appearance" },
  { path: () => "/account/notifications" },
  { path: () => "/account/passkeys" },
  { path: () => "/account/linked-identities" },
  { path: () => "/account/signed-in-devices" },
  { path: () => "/now" },
  { path: () => "/work" },
  { path: () => "/work/ideas" },
  { path: () => "/work/initiatives", ready: (page) => page.locator(".initiatives-board") },
  { path: () => "/work/archived", ready: (page) => page.getByText(ARCHIVED_TASK_TITLE) },
  {
    path: () => "/work/archived?kind=initiatives",
    ready: (page) => page.getByText(ARCHIVED_INITIATIVE_NAME),
  },
  {
    path: () => "/work/pull-requests",
    stub: stubPullRequests,
    ready: (page) => page.getByText(PULL_REQUEST_TITLE),
  },
  { path: () => "/work/ci", stub: stubCiRuns, ready: (page) => page.getByText(CI_RUN_TITLE) },
  { path: () => "/work/days" },
  { path: () => "/work/roadmaps", ready: (page) => page.getByText(ROADMAP_NAME) },
  {
    path: ({ roadmapId }) => `/work/roadmaps/${roadmapId}`,
    ready: (page) => page.getByRole("list", { name: "Items in the order they can be done" }),
  },
  { path: () => "/work/experiments", ready: (page) => page.getByText(EXPERIMENT_TITLE) },
  {
    path: ({ experimentId }) => `/work/experiments/${experimentId}`,
    ready: (page) => page.getByText("Before it can start:"),
  },
  { path: ({ initiativeId }) => `/work/initiatives/${initiativeId}` },
  { path: ({ taskId }) => `/tasks/${taskId}` },
  { path: () => "/people" },
  { path: () => "/people/office-manager" },
  { path: () => "/people/office-manager/work" },
  { path: () => "/people/office-manager/conversations" },
  { path: () => "/people/office-manager/memory" },
  { path: () => "/people/office-manager/role" },
  { path: () => "/people/office-manager/role/edit" },
  { path: () => "/hire" },
  { path: () => "/authority", ready: (page) => page.locator(".authority-table") },
  { path: () => "/projects" },
  {
    path: ({ projectId }) => `/projects/${projectId}/files?path=wide-line.txt`,
    ready: (page) => page.locator(".plain-text-file"),
  },
  { path: ({ projectId }) => `/projects/${projectId}/commands` },
  { path: ({ projectId }) => `/projects/${projectId}/environment` },
  { path: ({ projectId }) => `/projects/${projectId}/pipelines` },
  {
    path: ({ projectId, projectPipelineId }) =>
      `/projects/${projectId}/pipelines/${projectPipelineId}`,
    ready: flowStage,
  },
  { path: ({ projectId }) => `/projects/${projectId}/issues` },
  { path: ({ projectId }) => `/projects/${projectId}/ci` },
  { path: ({ projectId }) => `/projects/${projectId}/run-environment` },
  { path: ({ projectId }) => `/projects/${projectId}/devices` },
  { path: ({ projectId }) => `/projects/${projectId}/test-targets` },
  { path: ({ projectId }) => `/projects/${projectId}/actions` },
  { path: ({ projectId }) => `/projects/${projectId}/routines` },
  {
    path: ({ projectId }) => `/projects/${projectId}/installed-apps`,
    ready: (page) => page.locator(".installed-apps-row"),
  },
  installedAppRoute("", ".installed-app-output"),
  installedAppRoute("/logs", ".installed-app-output"),
  installedAppRoute("/record", ".installed-app-record-line"),
  installedAppRoute("/commands", ".installed-app-commands"),
  installedAppRoute("/notes", ".installed-app-notes"),
  installedAppRoute("/permissions", ".installed-app-ends-up"),
  installedAppRoute("/server-setup", ".installed-app-output"),
  { path: ({ projectId }) => `/projects/${projectId}/engine` },
  { path: ({ projectId }) => `/projects/${projectId}/skills` },
  { path: ({ projectId }) => `/projects/${projectId}/server-values` },
  { path: ({ projectId }) => `/projects/${projectId}/project-space` },
  { path: ({ projectId }) => `/projects/${projectId}/features` },
  { path: ({ projectId }) => `/projects/${projectId}/appearance` },
  {
    path: () => "/files-spaces",
    ready: (page) => page.getByRole("navigation", { name: "Places" }),
  },
  {
    path: ({ filesSpaceId }) => `/files-spaces/${filesSpaceId}`,
    ready: (page) => page.getByRole("link", { name: FILES_FOLDER_NAME }),
  },
  {
    path: ({ filesSpaceId, filesFolderId }) =>
      `/files-spaces/${filesSpaceId}/folders/${filesFolderId}`,
    ready: (page) => page.getByRole("link", { name: FILES_FILE_NAME }),
  },
  {
    path: ({ filesSpaceId, filesFileId }) => `/files-spaces/${filesSpaceId}/files/${filesFileId}`,
    ready: (page) => page.getByRole("region", { name: "Its first 40 lines" }),
  },
  {
    path: ({ filesSpaceId }) => `/files-spaces/${filesSpaceId}/bin`,
    ready: (page) => page.getByRole("button", { name: `Restore ${FILES_BINNED_NAME}` }),
  },
  {
    path: ({ filesSpaceId }) => `/files-spaces/${filesSpaceId}/history`,
    ready: (page) => page.getByRole("region", { name: "Changes" }),
  },
  {
    path: ({ filesSpaceId, filesFileId }) =>
      `/files-spaces/${filesSpaceId}/history?file=${filesFileId}`,
    ready: (page) => page.getByRole("region", { name: "Changes" }),
  },
  { path: () => "/servers" },
  { path: () => "/servers/new" },
  {
    path: ({ serverId }) => `/servers/${serverId}`,
    ready: (page) => page.locator(".server-apps"),
  },
  {
    path: ({ unconfirmedServerId }) => `/servers/${unconfirmedServerId}`,
    ready: (page) => page.locator(".server-command-line"),
  },
  { path: () => "/tools", ready: (page) => page.locator(".tool-tile") },
  { path: () => "/tools/removed" },
  { path: ({ shelfToolId }) => `/tools/${shelfToolId}`, ready: (page) => page.locator("iframe") },
  {
    path: ({ shelfToolId }) => `/tools/${shelfToolId}/versions`,
    ready: (page) => page.locator(".tool-row"),
  },
  {
    path: ({ shelfToolId }) => `/tools/${shelfToolId}/record`,
    ready: (page) => page.getByText("Nothing here yet"),
  },
  { path: () => "/stats", ready: (page) => page.locator(".stats-chart") },
  { path: () => "/stats/system-health" },
  { path: () => "/live-view", ready: (page) => page.locator(".live-floor canvas") },
  { path: () => "/settings/pipelines" },
  { path: ({ pipelineId }) => `/settings/pipelines/${pipelineId}`, ready: flowStage },
  { path: () => "/settings/pipelines/stage-templates" },
  {
    path: ({ stageTemplateId }) => `/settings/pipelines/stage-templates/${stageTemplateId}`,
  },
  { path: () => "/settings/duties" },
  { path: () => "/settings/skills" },
  { path: () => "/settings/mcp-servers" },
  { path: () => "/settings/engines" },
  { path: () => "/settings/files-spaces" },
  { path: () => "/settings/files-spaces/new" },
  {
    path: ({ filesSpaceId }) => `/settings/files-spaces/${filesSpaceId}`,
    ready: (page) => page.getByRole("textbox", { name: "Absolute path" }),
  },
  { path: () => "/settings/office-identity" },
  { path: () => "/settings/office-limits" },
  { path: () => "/settings/office-instructions" },
  { path: () => "/settings/prompt-templates" },
  { path: () => "/settings/drop-reasons" },
  { path: () => "/settings/updates" },
  { path: () => "/settings/users" },
  { path: () => "/settings/signing-in" },
  { path: () => "/settings/telemetry" },
];

/** The phone sizes the sweep opens every route at, and the routes a smoke run keeps at 390. */
const SIZES = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
] as const;
const SMOKE_PATHS = new Set(["/now", "/work/initiatives", "/stats", "/live-view", "/authority"]);

let repository: TemporaryRepository;
let seeded: Seeded;

test.beforeAll(async ({ request }) => {
  repository = await createTemporaryRepository();
  await writeFile(path.join(repository.path, "wide-line.txt"), `${"wide ".repeat(60)}\n`);
  for (const args of [
    ["add", "."],
    ["commit", "--quiet", "--message", "A wide line"],
  ]) {
    execFileSync("git", args, { cwd: repository.path, stdio: "ignore" });
  }
  const suffix = crypto.randomUUID().slice(0, 8);
  const newProject: NewProject = {
    name: `No sideways scroll ${suffix}`,
    path: repository.path,
    baseBranch: "main",
    mark: { label: "NS", colour: "teal" },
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
  const project = projectSchema.parse(await added.json());

  const task = await newTask(request, project.id, "A Task with a title long enough to wrap");
  const dropped = await newTask(request, project.id, ARCHIVED_TASK_TITLE);
  expect((await request.post(`/api/tasks/${dropped.id}/drop`)).status()).toBe(200);
  expect((await request.post(`/api/tasks/${dropped.id}/archive`)).status()).toBe(200);

  const now = new Date().toISOString();
  const initiativeId = await seedInitiative({ request }, `Phone sweep ${suffix}`, {
    state: "active",
    createdAt: now,
  });
  const archivedId = await seedInitiative({ request }, `${ARCHIVED_INITIATIVE_NAME} ${suffix}`, {
    state: "done",
    createdAt: now,
    endedAt: now,
  });
  expect((await request.post(`/api/initiatives/${archivedId}/archive`)).ok()).toBe(true);
  const roadmapAdded = await request.post("/api/roadmaps", {
    data: {
      name: `${ROADMAP_NAME} ${suffix}`,
      goal: "A goal long enough to need more than one line on a phone, as goals often are",
      projectIds: [project.id],
    },
  });
  expect(roadmapAdded.status(), await roadmapAdded.text()).toBe(201);
  const roadmap = roadmapSchema.parse(await roadmapAdded.json());
  expect(
    (
      await request.post(`/api/roadmaps/${roadmap.id}/items`, {
        data: { itemId: initiativeId },
      })
    ).status(),
  ).toBe(201);
  const experimentAdded = await request.post(`/api/projects/${project.id}/experiments`, {
    data: {
      title: `${EXPERIMENT_TITLE} ${suffix}`,
      filesThatMayChange: [
        "a/folder/whose/path/is/long/enough/to/need/its/own/lines/on/a/phone/**",
      ],
    },
  });
  expect(experimentAdded.status(), await experimentAdded.text()).toBe(201);

  const pipelines = z
    .array(pipelineSchema)
    .parse(await (await request.get("/api/pipelines")).json());
  const library: Pipeline = pipelines[0] ?? failed("The Office has no library Pipeline.");
  const projectPipeline = await addedProjectPipeline(
    { request },
    project.id,
    library,
    "Phone sweep",
  );
  const templates = stageTemplateListSchema.parse(
    await (await request.get("/api/stage-templates")).json(),
  );
  const { filesSpace } = await addLocalDiskFilesSpace(request, `Phone sweep files ${suffix}`);
  const filesFolder = await makeFolderIn(request, filesSpace.id, FILES_FOLDER_NAME);
  const filesFile = await writeFileIn(
    request,
    filesSpace.id,
    FILES_FILE_NAME,
    `${"A line of the file, long enough to reach past a phone's edge. ".repeat(4)}\n`,
    filesFolder.id,
  );
  const binned = await writeFileIn(request, filesSpace.id, FILES_BINNED_NAME, "Binned\n");
  await deleteIntoBin(request, filesSpace.id, binned.id);
  const installedAppId = await addInstalledAppRead(request, project.id, `phone-sweep-${suffix}`);
  const installedApp = installedAppSchema.parse(
    await (await request.get(`/api/installed-apps/${installedAppId}`)).json(),
  );
  const unconfirmed = await request.post("/api/servers", {
    data: {
      name: `A Server whose name is long enough to wrap on a phone ${suffix}`,
      address: "a-host-name-long-enough-to-wrap-on-a-phone.home.example.test",
      port: 2222,
    },
  });
  expect(unconfirmed.ok(), await unconfirmed.text()).toBe(true);
  const shelfToolId = await seedShelfTool({
    name: `A tool whose name is long enough to wrap on a phone ${suffix}`,
    whatItDoes: "What it does in more words than one line of a phone holds, as many tools say.",
    versions: [
      { changed: "A line saying what changed, long enough to wrap.", files: TIP_SPLITTER_FILES },
      { changed: "Another version.", files: TIP_SPLITTER_FILES },
    ],
  });
  seeded = {
    shelfToolId,
    filesSpaceId: filesSpace.id,
    filesFolderId: filesFolder.id,
    filesFileId: filesFile.id,
    projectId: project.id,
    taskId: task.id,
    initiativeId,
    roadmapId: roadmap.id,
    experimentId: experimentSchema.parse(await experimentAdded.json()).id,
    projectPipelineId: projectPipeline.id,
    installedAppId,
    serverId: installedApp.server.id,
    unconfirmedServerId: serverSchema.parse(await unconfirmed.json()).id,
    pipelineId: library.id,
    stageTemplateId: templates[0]?.id ?? failed("The Office has no Stage template."),
  };
});

test.afterAll(async () => {
  await repository.remove();
});

/** A tab of the seeded Installed app, ready once `filled` shows. */
function installedAppRoute(tab: string, filled: string): PhoneRoute {
  return {
    path: ({ projectId, installedAppId }) =>
      `/projects/${projectId}/installed-apps/${installedAppId}${tab}`,
    ready: (page) => page.locator(filled).first(),
  };
}

function failed(message: string): never {
  throw new Error(message);
}

async function newTask(request: APIRequestContext, projectId: string, title: string) {
  const created = await request.post("/api/tasks", {
    data: { title, projectId, priority: "normal" },
  });
  expect(created.status()).toBe(201);
  return taskSchema.parse(await created.json());
}

async function stubFirstRunSetup(page: Page): Promise<void> {
  await page.route(/\/api\/first-run-setup$/, (route) =>
    route.fulfill({ json: { basics: "open" } }),
  );
}

async function stubPullRequests(page: Page, { projectId, taskId }: Seeded): Promise<void> {
  const list: PullRequestList = {
    pullRequests: [
      {
        id: crypto.randomUUID(),
        projectId,
        taskId,
        number: 4096,
        url: "https://git.example.test/office/admin-panel/pull/4096",
        title: PULL_REQUEST_TITLE,
        branch: `office/${taskId}`,
        baseBranch: "main",
        openedAt: new Date().toISOString(),
        checks: "passing",
        mergeable: "yes",
        checkedAt: new Date().toISOString(),
        stale: false,
      },
    ],
    problems: [],
  };
  await page.route(/\/api\/pull-requests(\?.*)?$/, (route) => route.fulfill({ json: list }));
}

async function stubCiRuns(page: Page, { projectId, taskId }: Seeded): Promise<void> {
  const now = new Date().toISOString();
  const list: CiRunList = {
    runs: [
      {
        id: 4096,
        projectId,
        number: 128,
        attempt: 1,
        workflow: "A workflow named at some length, as a team names it",
        title: CI_RUN_TITLE,
        trigger: "pull_request",
        branch: `office/${taskId}`,
        commit: "0123456789abcdef0123456789abcdef01234567",
        status: "failed",
        startedAt: now,
        updatedAt: now,
        url: "https://git.example.test/office/admin-panel/actions/runs/4096",
        taskId,
        failure: {
          outcome: "opened",
          taskId,
          notTheCodes: { reason: "The runner ran out of disk space.", toDo: "Free some space." },
        },
      },
    ],
    projects: [{ projectId, checkedAt: now, stale: false, problem: null }],
  };
  await page.route(/\/api\/ci-runs(\?.*)?$/, (route) => route.fulfill({ json: list }));
}

/**
 * What reaches past the page's right edge, as the sweep reports it: the document or `.shell-main`
 * scrolling sideways, then up to 5 elements past the edge that no box scrolling sideways holds.
 * It compares with `clientWidth`, not `innerWidth`, which `isMobile` can widen.
 */
function sidewaysProblems(): string[] {
  const problems: string[] = [];
  const root = document.documentElement;
  const edge = root.clientWidth;
  for (const [name, scroller] of [
    ["document", root],
    [".shell-main", document.querySelector(".shell-main")],
  ] as const) {
    if (scroller && scroller.scrollWidth > scroller.clientWidth) {
      problems.push(`${name} scrolls ${scroller.scrollWidth}px in ${scroller.clientWidth}px`);
    }
  }
  // Runs in the page, so it can't borrow from the file.
  // oxlint-disable-next-line unicorn/consistent-function-scoping
  const named = (element: Element): string => {
    const first = element.classList.item(0);
    return `${element.tagName.toLowerCase()}${first ? `.${first}` : ""}`;
  };
  const reached: string[] = [];
  const visit = (element: Element): void => {
    if (reached.length >= 5) return;
    const style = getComputedStyle(element);
    // A fixed layer (a drawer waiting off screen) adds no width to the page.
    if (style.position === "fixed" || style.display === "none" || style.visibility === "hidden") {
      return;
    }
    const { right, width } = element.getBoundingClientRect();
    if (width > 0 && right > edge + 1)
      reached.push(`${named(element)} (right ${Math.round(right)}px)`);
    // What a box that scrolls or clips sideways holds stays in that box.
    if (style.overflowX !== "visible") return;
    for (const child of element.children) visit(child);
  };
  visit(document.body);
  return [...problems, ...reached];
}

for (const size of SIZES) {
  test.describe(`at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    for (const route of PHONE_ROUTES) {
      const name = route.path({
        projectId: ":project",
        taskId: ":task",
        initiativeId: ":initiative",
        roadmapId: ":roadmap",
        experimentId: ":experiment",
        projectPipelineId: ":project-pipeline",
        installedAppId: ":installed-app",
        serverId: ":server",
        unconfirmedServerId: ":unconfirmed-server",
        pipelineId: ":pipeline",
        stageTemplateId: ":stage-template",
        filesSpaceId: ":files-space",
        filesFolderId: ":folder",
        filesFileId: ":file",
        shelfToolId: ":tool",
      });
      const smoke = size.width === 390 && SMOKE_PATHS.has(name);
      test(`${name} doesn't scroll sideways`, { tag: smoke ? "@smoke" : [] }, async ({ page }) => {
        const to = route.path(seeded);
        if (route.signedOut) await page.context().clearCookies();
        await route.stub?.(page, seeded);
        await page.goto(to);
        await (route.ready ?? levelOneHeading)(page).first().waitFor();
        await expect
          .poll(() => page.evaluate(sidewaysProblems), {
            message: `${to} at ${size.width}px scrolls sideways`,
          })
          .toEqual([]);
      });
    }
  });
}

function flowStage(page: Page): Locator {
  return page.locator(".flow-canvas-stage");
}

function levelOneHeading(page: Page): Locator {
  return page.getByRole("heading", { level: 1 });
}
