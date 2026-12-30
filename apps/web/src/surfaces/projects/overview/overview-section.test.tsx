import type { Action, ActionRun, Project, Routine } from "@the-office/contracts";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import {
  aCiRun,
  aGitOperation,
  anIdea,
  anInitiative,
  anInstance,
  aPullRequest,
  aSettingChange,
  aTask,
  hoursAgo,
  NOW,
  PROJECT,
  uuid,
} from "./overview.fixtures.ts";
import { CHOICES } from "../../../shell/work/publish-a-branch.fixtures.ts";
import { APP, summaryOf } from "../installed-apps/installed-apps.fixtures.tsx";
import { aRoutine, NOT_CONFIRMED } from "../routines/routines.fixtures.ts";
import { OVERVIEW_LANES } from "./overview-lanes.ts";
import { lanesOf, ProjectOverview } from "./overview-section.tsx";

const LAUNCH = uuid(1);
const PLANNED = uuid(2);
const BUILDING = uuid(3);
const SHIPPED = uuid(4);
const DARK_MODE = uuid(5);
const GIFT_CARDS = uuid(6);
const WEB = uuid(7);
const NINA_TASK = uuid(8);

/** In one lane, which is all jsdom's pane (no width) has room for. */
const TILE_TITLES = [
  "Onboarding",
  "Work",
  "Actions",
  "Routines",
  "Installed apps",
  "Initiatives",
  "Ideas",
  "Test instances",
  "CI",
  "Pull requests",
  "Environment",
  "Remote sign-in",
  "Recent activity",
];

const KEYS = [
  "actions",
  "routines",
  "installed-apps",
  "onboarding",
  "work",
  "initiatives",
  "ideas",
  "ci",
  "pull-requests",
  "test-instances",
  "environment",
  "remote-sign-in",
  "recent-activity",
];

const ok = (body: unknown) => () => ({ status: 200, body });

/** A Project command Action named `name`, keyed by it. */
function anAction(key: string, name: string): Action {
  return {
    key,
    name,
    kind: "project-command",
    leavesTheWorkstation: false,
    settings: {
      commandKey: "build",
      commandsBefore: [],
      timeLimitMinutes: null,
      projectDeviceId: null,
    },
    setBy: {},
  };
}

const RELEASE: Action = {
  key: "release",
  name: "Release",
  kind: "workflow",
  leavesTheWorkstation: true,
  settings: { file: "release.yml", inputs: {} },
  setBy: {},
};

/** The Routine `index`, On and due the sooner the higher its index. */
function aDueRoutine(index: number, fields: Partial<Routine> = {}): Routine {
  return aRoutine({
    id: uuid(70 + index),
    projectId: PROJECT.id,
    title: `Routine ${index}`,
    nextDue: [`2099-12-${20 - index}T06:00:00.000Z`],
    ...fields,
  });
}

/** A run of `actionKey`, running unless `outcome` says how it ended. */
function aRunOf(actionKey: string, fields: Partial<ActionRun> = {}): ActionRun {
  return {
    id: uuid(60),
    projectId: PROJECT.id,
    actionKey,
    actionName: actionKey,
    status: { kind: "project-command", state: "running" },
    outcome: null,
    ranFrom: { kind: "branch" },
    branch: "main",
    commit: null,
    note: null,
    startedBy: { userId: uuid(90), name: "Ann Lee" },
    startedAt: hoursAgo(1),
    endedAt: null,
    exitCode: null,
    endedBecause: null,
    testInstanceId: null,
    ciRun: null,
    workflowRunsUrl: null,
    deviceName: null,
    ...fields,
  };
}

/** Every read the Overview makes, answered with the Shop Project's records. */
function withData(more: Answers = {}): Answers {
  return {
    "GET /api/projects": ok([PROJECT]),
    "GET /api/projects/shop/actions": ok({ actions: [anAction("build", "Build"), RELEASE] }),
    "GET /api/projects/shop/actions/runs": ok({
      actions: [
        { actionKey: "build", runs: [aRunOf("build")] },
        {
          actionKey: "release",
          runs: [
            aRunOf("release", {
              status: { kind: "workflow", state: "succeeded" },
              outcome: "succeeded",
              endedAt: hoursAgo(1),
            }),
          ],
        },
      ],
    }),
    "GET /api/projects/shop/routines": ok({
      routines: [aRoutine({ projectId: PROJECT.id })],
      timeZone: "Europe/Warsaw",
    }),
    "GET /api/projects/shop/installed-apps": ok({ apps: [summaryOf(APP)], removed: [] }),
    "GET /api/onboardings": ok([]),
    "GET /api/tasks": ok([
      aTask(PLANNED, { initiativeId: LAUNCH, state: "done", endedAt: hoursAgo(2) }),
      aTask(BUILDING, { initiativeId: LAUNCH, state: "in-progress" }),
      aTask(SHIPPED, {
        state: "done",
        endedAt: hoursAgo(1),
        commitMessagePublishedAt: hoursAgo(1),
      }),
    ]),
    "GET /api/initiatives": ok([anInitiative(LAUNCH, { name: "Spring launch" })]),
    "GET /api/ideas": ok([
      anIdea(DARK_MODE, { title: "Dark mode", capturedAt: hoursAgo(3) }),
      anIdea(GIFT_CARDS, { title: "Gift cards", capturedAt: hoursAgo(4) }),
    ]),
    "GET /api/ci-runs?projectId=shop": ok({
      runs: [aCiRun(2, { status: "failed" })],
      projects: [{ projectId: PROJECT.id, checkedAt: hoursAgo(1), stale: false, problem: null }],
    }),
    "GET /api/pull-requests?projectId=shop": ok({
      pullRequests: [aPullRequest(7, { title: "Add the basket" })],
      problems: [],
    }),
    "GET /api/projects/shop/test-instances": ok({
      runEnvironmentOn: true,
      targets: [],
      initiatives: [{ id: LAUNCH, name: "Spring launch" }],
      branches: [
        {
          name: "initiative/launch",
          branchCommit: null,
          instances: [anInstance(WEB, { branch: "initiative/launch", initiativeId: LAUNCH })],
        },
      ],
    }),
    "GET /api/projects/shop/environment-check": ok({
      check: {
        projectId: PROJECT.id,
        environment: PROJECT.environment,
        state: "passed",
        checks: [],
        startedAt: hoursAgo(1),
        finishedAt: hoursAgo(1),
      },
    }),
    "GET /api/projects/shop/remote-needs": ok({
      remoteNeeds: { kind: "github-https", missing: [] },
    }),
    "GET /api/projects/shop/setting-changes": ok({
      changes: [
        aSettingChange(uuid(11), {
          setting: "run-environment",
          summary: "turned Run environment On",
          by: {
            kind: "person",
            roleKey: "devops",
            name: "Nina",
            title: "Devops",
            taskId: NINA_TASK,
          },
          at: hoursAgo(5),
        }),
        aSettingChange(uuid(12), {
          by: {
            kind: "proposal",
            proposalId: uuid(20),
            user: { userId: uuid(90), name: "Ann Lee" },
          },
          at: hoursAgo(6),
        }),
        aSettingChange(uuid(13), { summary: "changed Install", at: hoursAgo(7) }),
      ],
    }),
    "GET /api/projects/shop/git-state-operations": ok({
      operations: [
        aGitOperation(uuid(14), {
          operation: "release-worktree",
          taskId: NINA_TASK,
          madeBy: { kind: "user", userId: uuid(91) },
          madeByName: "Bo Ek",
          startedAt: hoursAgo(5.5),
        }),
        aGitOperation(uuid(15), {
          madeBy: { kind: "user", userId: uuid(90) },
          madeByName: "Ann Lee",
          startedAt: hoursAgo(6.5),
        }),
      ],
    }),
    ...more,
  };
}

/** Every read answered with nothing in it. */
function withNothing(): Answers {
  return withData({
    "GET /api/projects/shop/actions": ok({ actions: [] }),
    "GET /api/projects/shop/actions/runs": ok({ actions: [] }),
    "GET /api/projects/shop/routines": ok({ routines: [], timeZone: "Europe/Warsaw" }),
    "GET /api/tasks": ok([]),
    "GET /api/initiatives": ok([]),
    "GET /api/ideas": ok([]),
    "GET /api/ci-runs?projectId=shop": ok({
      runs: [],
      projects: [{ projectId: PROJECT.id, checkedAt: null, stale: false, problem: null }],
    }),
    "GET /api/pull-requests?projectId=shop": ok({ pullRequests: [], problems: [] }),
    "GET /api/projects/shop/test-instances": ok({
      runEnvironmentOn: true,
      targets: [],
      initiatives: [],
      branches: [],
    }),
    "GET /api/projects/shop/environment-check": ok({ check: null }),
    "GET /api/projects/shop/remote-needs": ok({ remoteNeeds: null }),
    "GET /api/projects/shop/setting-changes": ok({ changes: [] }),
    "GET /api/projects/shop/git-state-operations": ok({ operations: [] }),
  });
}

async function shown(answers: Answers, project: Project = PROJECT): Promise<HTMLElement> {
  stubService(answers);
  // In the Project page's pane, whose width says how many lanes there are.
  const { page } = await openPage("/", {
    "/": () => (
      <div className="project-page">
        <ProjectOverview project={project} />
      </div>
    ),
  });
  await until(() => expect(page.querySelector('[aria-busy="true"]')).toBeNull());
  return page;
}

function tilesOf(page: HTMLElement): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>(".project-overview-tile")];
}

function tileNamed(page: HTMLElement, title: string): HTMLElement {
  const tile = tilesOf(page).find(
    (candidate) =>
      shownText(candidate.querySelector(".project-block-title") ?? candidate) === title,
  );
  if (!tile) throw new Error(`There is no ${title} tile.`);
  return tile;
}

function titlesOf(page: HTMLElement): string[] {
  return tilesOf(page).map((tile) => shownText(tile.querySelector(".project-block-title") ?? tile));
}

function hrefOf(scope: HTMLElement, text: string): string | null {
  const link = [...scope.querySelectorAll("a")].find((anchor) => shownText(anchor) === text);
  if (!link) throw new Error(`There is no link ${text}.`);
  return link.getAttribute("href");
}

/** Every read sent, by path, as often as it was. */
function readsSent(): string[] {
  return vi.mocked(fetch).mock.calls.map(([input]) => String(input));
}

// jsdom has no layout, so the Publish a branch window's lists never resize.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe("a Project's Overview", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  it("reads each thing once as a pane with room for three lanes opens", async () => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1200);
    const page = await shown(withData());

    expect(page.querySelectorAll(".project-overview-lane")).toHaveLength(3);
    expect(readsSent().toSorted()).toEqual([...new Set(readsSent())].toSorted());
    const cancelled = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.signal?.aborted);
    expect(cancelled).toEqual([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closePage();
    vi.useRealTimers();
  });

  it("shows every tile with what it reads", async () => {
    const page = await shown(withData());

    const blocks = shownText(page);
    expect(blocks.indexOf("Onboarding")).toBeLessThan(blocks.indexOf("Running Tasks at once"));
    expect(titlesOf(page)).toEqual(TILE_TITLES);
    expect(shownText(tileNamed(page, "Initiatives"))).toContain("Spring launch");
    expect(shownText(tileNamed(page, "Initiatives"))).toContain("1 of 2 Tasks done");
    expect(shownText(tileNamed(page, "Ideas"))).toContain("2 New Ideas");
    expect(shownText(tileNamed(page, "Ideas"))).toContain("Dark mode");
    expect(shownText(tileNamed(page, "CI"))).toContain("Failed");
    expect(shownText(tileNamed(page, "CI"))).toContain("CI #2 · Run 2");
    expect(shownText(tileNamed(page, "CI"))).toContain("0123456");
    expect(shownText(tileNamed(page, "Pull requests"))).toContain("1 open");
    expect(shownText(tileNamed(page, "Pull requests"))).toContain("#7 Add the basket");
    expect(shownText(tileNamed(page, "Pull requests"))).toContain("Passing");
    expect(shownText(tileNamed(page, "Pull requests"))).toContain("Can merge");
    expect(shownText(tileNamed(page, "Test instances"))).toContain("Web app");
    expect(shownText(tileNamed(page, "Test instances"))).toContain("Open");
    expect(shownText(tileNamed(page, "Environment"))).toContain("Ready");
    expect(shownText(tileNamed(page, "Remote sign-in"))).toContain("Signed in");
    const activity = shownText(tileNamed(page, "Recent activity"));
    expect(activity).toContain(`Done: Task ${SHIPPED} · published`);
    expect(activity).toContain("Idea captured: Dark mode");
    expect(activity.indexOf(`Task ${SHIPPED}`)).toBeLessThan(activity.indexOf(`Task ${PLANNED}`));
  });

  it("lists the Project's setting changes in Recent activity by who made them, a person's linked to their Task", async () => {
    const page = await shown(withData());

    const activity = shownText(tileNamed(page, "Recent activity"));
    expect(activity).toContain("Nina (Devops) turned Run environment On");
    expect(activity).toContain("Ann Lee changed Commands by Proposal");
    expect(activity).toContain("Ann Lee changed Install");
    expect(activity.indexOf("Idea captured: Gift cards")).toBeLessThan(
      activity.indexOf("turned Run environment On"),
    );
    expect(hrefOf(tileNamed(page, "Recent activity"), "turned Run environment On")).toBe(
      `/tasks/${NINA_TASK}`,
    );
  });

  it("lists the Project's git operations in Recent activity by who made them, a Task's linked to it", async () => {
    const page = await shown(withData());

    const activity = shownText(tileNamed(page, "Recent activity"));
    expect(activity).toContain("Git: Release worktree by Bo Ek");
    expect(activity).toContain("Git: Fast-forward branch by Ann Lee");
    expect(activity.indexOf("turned Run environment On")).toBeLessThan(
      activity.indexOf("Release worktree by Bo Ek"),
    );
    expect(hrefOf(tileNamed(page, "Recent activity"), "Release worktree by Bo Ek")).toBe(
      `/tasks/${NINA_TASK}`,
    );
    const links = [...tileNamed(page, "Recent activity").querySelectorAll("a")].map(shownText);
    expect(links).not.toContain("Fast-forward branch by Ann Lee");
  });

  it("gives every tile its empty state", async () => {
    const page = await shown(withNothing());

    expect(shownText(tileNamed(page, "Actions"))).toContain(
      "No Actions yet: things to run on demand, such as an install on a phone or a release. Add one under Actions",
    );
    expect(shownText(tileNamed(page, "Routines"))).toContain(
      "No Routines yet: work that comes back, such as dependency updates every Monday. Add one under Routines",
    );
    expect(shownText(tileNamed(page, "Initiatives"))).toContain(
      "No Initiative spans Shop right now.",
    );
    expect(shownText(tileNamed(page, "Ideas"))).toContain("No new Ideas for Shop.");
    expect(shownText(tileNamed(page, "CI"))).toContain("No CI runs on GitHub yet.");
    expect(shownText(tileNamed(page, "Pull requests"))).toContain("No open pull requests.");
    expect(shownText(tileNamed(page, "Test instances"))).toContain("None running.");
    expect(shownText(tileNamed(page, "Environment"))).toContain("Not checked yet.");
    expect(shownText(tileNamed(page, "Remote sign-in"))).toContain(
      "Its base branch tracks no remote branch",
    );
    expect(shownText(tileNamed(page, "Recent activity"))).toContain("Nothing in the last 7 days.");
  });

  it("says CI runs need a code host when the Project's runs aren't listed", async () => {
    const page = await shown(
      withData({ "GET /api/ci-runs?projectId=shop": ok({ runs: [], projects: [] }) }),
    );

    expect(shownText(tileNamed(page, "CI"))).toContain(
      "CI runs need a code host The Office reads.",
    );
  });

  it("shows the listings' problems in the CI and Pull requests tiles, and in Remote sign-in", async () => {
    const refused = { kind: "cannot-read", text: "GitHub refused to be read." };
    const page = await shown(
      withData({
        "GET /api/ci-runs?projectId=shop": ok({
          runs: [],
          projects: [{ projectId: PROJECT.id, checkedAt: null, stale: true, problem: refused }],
        }),
        "GET /api/pull-requests?projectId=shop": ok({
          pullRequests: [],
          problems: [{ ...refused, projectId: PROJECT.id }],
        }),
      }),
    );

    expect(shownText(tileNamed(page, "CI"))).toContain("GitHub refused to be read.");
    expect(shownText(tileNamed(page, "CI"))).toContain("Out of date");
    expect(shownText(tileNamed(page, "Pull requests"))).toContain("GitHub refused to be read.");
    expect(shownText(tileNamed(page, "Remote sign-in"))).toContain("Needs attention");
    expect(shownText(tileNamed(page, "Remote sign-in"))).toContain("GitHub refused to be read.");
  });

  it("shows a failed read in its own tile only", async () => {
    const page = await shown(
      withData({
        "GET /api/projects/shop/environment-check": () => ({
          status: 500,
          body: { message: "The check can't be read." },
        }),
      }),
    );

    const failed = tilesOf(page).filter((tile) => tile.querySelector('[role="alert"]') !== null);
    expect(failed).toEqual([tileNamed(page, "Environment")]);
    expect(shownText(tileNamed(page, "Ideas"))).toContain("Dark mode");
  });

  it("lists the Actions, each with its last run and Run, disabled while it runs", async () => {
    const page = await shown(withData());

    const tile = tileNamed(page, "Actions");
    expect(shownText(tile)).toContain("Build");
    expect(shownText(tile)).toContain("Running");
    expect(shownText(tile)).toContain("Leaves the workstation");
    expect(shownText(tile)).toContain("Succeeded");
    expect(buttonNamed(tile, "Run Build")?.disabled).toBe(true);
    expect(buttonNamed(tile, "Run Release")?.disabled).toBe(false);
    expect(hrefOf(tile, "All Actions")).toBe("/projects/shop/actions");
    expect(hrefOf(tile, "Build")).toBe("/projects/shop/actions/build");
  });

  it("names 5 Actions in the Actions tile and links the rest", async () => {
    const actions = Array.from({ length: 7 }, (_, index) =>
      anAction(`a${index}`, `Action ${index}`),
    );
    const page = await shown(withData({ "GET /api/projects/shop/actions": ok({ actions }) }));

    const tile = tileNamed(page, "Actions");
    expect(tile.querySelectorAll("li")).toHaveLength(5);
    expect(shownText(tile)).toContain("Not run yet");
    expect(hrefOf(tile, "2 more under Actions")).toBe("/projects/shop/actions");
  });

  it("names 5 Routines, the next due first and why one can't run, and links the rest", async () => {
    const reason = "Nobody is the Reviewer.";
    const routines = [
      { ...NOT_CONFIRMED, projectId: PROJECT.id },
      ...[1, 2, 3, 4].map((index) => aDueRoutine(index)),
      aDueRoutine(5, { cannotRun: [{ reason, settledIn: "people" }] }),
      aDueRoutine(6),
    ];
    const page = await shown(
      withData({
        "GET /api/projects/shop/routines": ok({ routines, timeZone: "Europe/Warsaw" }),
      }),
    );

    const tile = tileNamed(page, "Routines");
    const rows = [...tile.querySelectorAll("li")].map(shownText);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain("Routine 6");
    expect(rows[1]).toContain(reason);
    expect(hrefOf(tile, "Routine 6")).toBe(`/projects/shop/routines/${uuid(76)}`);
    expect(hrefOf(tile, "2 more under Routines")).toBe("/projects/shop/routines");
  });

  it("opens the Run window from the Actions tile", async () => {
    const page = await shown(
      withData({
        "GET /api/projects/shop/actions/source?kind=branch&branch=main": ok({
          kind: "tip",
          branch: "main",
          commit: "f00ba1200000000000000000000000000000000",
          subject: "Fix the login",
        }),
      }),
    );

    act(() => buttonNamed(tileNamed(page, "Actions"), "Run Release")?.click());
    await until(() =>
      expect(document.body.textContent).toContain("Run Release on main at f00ba12"),
    );
  });

  it("leaves out the Actions tile while Actions is switched off", async () => {
    const page = await shown(withData(), {
      ...PROJECT,
      features: { ...PROJECT.features, actions: false },
    });

    expect(titlesOf(page)).toEqual(TILE_TITLES.filter((title) => title !== "Actions"));
  });

  it("leaves out Test instances while Test targets is switched off", async () => {
    const page = await shown(withData(), {
      ...PROJECT,
      features: { ...PROJECT.features, "test-targets": false },
    });

    expect(titlesOf(page)).toEqual(TILE_TITLES.filter((title) => title !== "Test instances"));
  });

  it("places every tile once in every lane count", () => {
    for (const lanes of Object.values(OVERVIEW_LANES)) {
      expect(lanes.flat().toSorted()).toEqual(KEYS.toSorted());
    }
  });

  it("leaves a switched-off tile out of its lane, the tiles under it moving up", () => {
    const off = { ...PROJECT, features: { ...PROJECT.features, actions: false } };

    expect(lanesOf(off, OVERVIEW_LANES[3])[1]).toEqual([
      "routines",
      "installed-apps",
      "test-instances",
      "ci",
      "pull-requests",
    ]);
  });

  it("opens the Publish a branch window from the Pull requests tile with the Project fixed", async () => {
    const page = await shown(
      withData({
        [`GET /api/projects/${PROJECT.id}/branches?fetch=1`]: () => ({
          status: 200,
          body: {
            baseBranch: { name: "main", kind: "local", commit: "aaaa" },
            branches: [],
            fetchProblem: null,
          },
        }),
        [`GET /api/projects/${PROJECT.id}/publish-a-branch?action=merge`]: () => ({
          status: 200,
          body: CHOICES,
        }),
        "GET /api/projects": () => ({ status: 200, body: [PROJECT] }),
      }),
    );

    act(() => buttonNamed(tileNamed(page, "Pull requests"), "Publish a branch…")?.click());

    await until(() => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
      expect(dialog?.textContent).toContain("Publish a branch");
      const project = [...(dialog?.querySelectorAll("input") ?? [])].find(
        (input) => input.value === PROJECT.name,
      );
      expect(project?.disabled).toBe(true);
    });
  });

  it("links each tile to where its details live", async () => {
    const page = await shown(withData());

    expect(hrefOf(tileNamed(page, "Initiatives"), "All Initiatives")).toBe("/work/initiatives");
    expect(hrefOf(tileNamed(page, "Initiatives"), "Spring launch")).toBe(
      `/work/initiatives/${LAUNCH}`,
    );
    expect(hrefOf(tileNamed(page, "Ideas"), "Open Ideas")).toBe("/work/ideas");
    expect(hrefOf(tileNamed(page, "Ideas"), "Dark mode")).toBe(`/work/ideas?idea=${DARK_MODE}`);
    expect(hrefOf(tileNamed(page, "CI"), "CI runs")).toBe("/work/ci");
    expect(hrefOf(tileNamed(page, "CI"), "CI #2 · Run 2")).toBe(
      "https://github.com/acme/shop/actions/runs/2",
    );
    expect(hrefOf(tileNamed(page, "Pull requests"), "Pull requests")).toBe("/work/pull-requests");
    expect(hrefOf(tileNamed(page, "Test instances"), "Test targets")).toBe(
      "/projects/shop/test-targets",
    );
    expect(hrefOf(tileNamed(page, "Environment"), "Environment")).toBe(
      "/projects/shop/environment",
    );
    expect(hrefOf(tileNamed(page, "Remote sign-in"), "Settings › Office identity")).toBe(
      "/settings/office-identity",
    );
    expect(hrefOf(tileNamed(page, "Recent activity"), `Task ${SHIPPED}`)).toBe(`/tasks/${SHIPPED}`);
  });
});
