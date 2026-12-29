import { describe, expect, it } from "vitest";
import { FIRST_CLAUDE_CODE_ENGINE, type EngineModels } from "../../engine/index.js";
import type { ProjectMcpServerValues, ProjectServerValues } from "../../mcp-servers/index.js";
import type { EnvironmentCheck } from "../domain/environment-check.js";
import { aProject } from "../domain/project.fixtures.js";
import type { Project } from "../domain/project.js";
import type { TestTarget } from "../domain/test-target.js";
import type { Action } from "../domain/action.js";
import type { ActionRepository } from "../ports/action-repository.js";
import type { ProjectSpaceOfProject, ProjectSpaceSource } from "../ports/project-space-source.js";
import type { TestTargetRepository } from "../ports/test-target-repository.js";
import type { BaseCheckouts } from "./base-checkouts.js";
import type { EnvironmentChecks } from "./environment-checks.js";
import type { ProjectService } from "./project-service.js";
import { ActionLastRuns, type ActionLastRun } from "./action-last-runs.js";
import { ProjectDeviceLines, type ProjectDeviceLine } from "./project-device-lines.js";
import { ProjectRoutineLines, type ProjectRoutineLine } from "./project-routine-lines.js";
import { ProjectRecords } from "./project-records.js";

interface Surroundings {
  readonly checks?: Readonly<Record<string, EnvironmentCheck>>;
  readonly serverValues?: Readonly<Record<string, readonly ProjectMcpServerValues[]>>;
  readonly testTargets?: Readonly<Record<string, readonly TestTarget[]>>;
  readonly actions?: Readonly<Record<string, readonly Action[]>>;
  readonly devices?: Readonly<Record<string, readonly ProjectDeviceLine[]>>;
  readonly routines?: Readonly<Record<string, readonly ProjectRoutineLine[]>>;
  /** Each Project's Actions' last runs by key, read through a registered stand-in of Actions'. */
  readonly lastRuns?: Readonly<Record<string, Readonly<Record<string, ActionLastRun>>>>;
  /** Each Project's Project space, read through Projects' own port that Files fills. */
  readonly projectSpaces?: Readonly<Record<string, ProjectSpaceOfProject>>;
}

function recordsOver(projects: Project[], surroundings: Surroundings = {}): ProjectRecords {
  const service: Pick<ProjectService, "list" | "find"> = {
    list: () => Promise.resolve(projects),
    find: (id) => Promise.resolve(projects.find((project) => project.id === id)),
  };
  const bases: Pick<BaseCheckouts, "list"> = {
    list: () =>
      Promise.resolve(
        projects.map((project) => ({
          projectId: project.id,
          name: project.name,
          baseBranch: project.baseBranch,
          folder: `/office/bases/${project.id}`,
        })),
      ),
  };
  const checks: Pick<EnvironmentChecks, "latest"> = {
    latest: (id) => Promise.resolve(surroundings.checks?.[id]),
  };
  const serverValues: Pick<ProjectServerValues, "of"> = {
    of: (id) => Promise.resolve(surroundings.serverValues?.[id] ?? []),
  };
  const testTargets: Pick<TestTargetRepository, "listOf"> = {
    listOf: (id) => Promise.resolve(surroundings.testTargets?.[id] ?? []),
  };
  const actions: Pick<ActionRepository, "listOf"> = {
    listOf: (id) => Promise.resolve(surroundings.actions?.[id] ?? []),
  };
  const devices = new ProjectDeviceLines();
  devices.register((id) => Promise.resolve(surroundings.devices?.[id] ?? []));
  const engines: Pick<EngineModels, "engines"> = {
    engines: () =>
      Promise.resolve([{ ...FIRST_CLAUDE_CODE_ENGINE, id: "claude", name: "Ann's Claude" }]),
  };
  const lastRuns = new ActionLastRuns();
  if (surroundings.lastRuns !== undefined) {
    const kept = surroundings.lastRuns;
    lastRuns.register((id) => Promise.resolve(new Map(Object.entries(kept[id] ?? {}))));
  }
  const projectSpaces: Pick<ProjectSpaceSource, "of" | "all"> = {
    of: (id) => Promise.resolve(surroundings.projectSpaces?.[id]),
    all: () => Promise.resolve(new Map(Object.entries(surroundings.projectSpaces ?? {}))),
  };
  const routines = new ProjectRoutineLines();
  routines.register((id) => Promise.resolve(surroundings.routines?.[id] ?? []));
  return new ProjectRecords(
    service as ProjectService,
    bases as BaseCheckouts,
    checks as EnvironmentChecks,
    serverValues as ProjectServerValues,
    testTargets as TestTargetRepository,
    actions as ActionRepository,
    devices,
    engines as EngineModels,
    lastRuns,
    projectSpaces as ProjectSpaceSource,
    routines,
  );
}

const A_FAILED_CHECK: EnvironmentCheck = {
  projectId: "admin-panel",
  environment: { set: [], unset: [], prependPath: [] },
  state: "failed",
  checks: [
    { step: "worktree", state: "passed" },
    { step: "install", state: "passed", commandLine: "npm ci" },
    {
      step: "command",
      key: "build",
      name: "Build",
      kind: "build",
      state: "passed",
      commandLine: "",
    },
    { step: "command", key: "test", name: "Test", kind: "test", state: "failed", commandLine: "" },
  ],
  startedAt: new Date("2026-11-19T08:00:00.000Z"),
  finishedAt: new Date("2026-11-19T08:05:00.000Z"),
};

describe("ProjectRecords.of", () => {
  it("gives the settings the Project's page shows, as list_projects does", async () => {
    const records = recordsOver([aProject(), aProject({ id: "shop", name: "Shop" })]);

    expect(await records.of("admin-panel")).toBe(
      [
        "Admin panel (id admin-panel)",
        "- Path: /work/admin-panel",
        "- Base branch: main, read-only in chats at /office/bases/admin-panel",
        "- Install: `npm ci`",
        "- Commands: build (Build, build) `npm run build`, lint (Lint, lint) `npm run lint`, test (Test, test) `npm test`",
        "- Install inputs: package-lock.json",
        "- Publishing: push and open a pull request",
        "- Before publishing: `none`",
        "- After publishing: `none`",
        "- Delete branches once merged: off",
        "- Ask when the Definition of Done isn't reported met: on",
        "- Failed CI runs create Tasks: off",
        "- Default Pipeline: full",
        "- Pipeline for publishing a branch: publish-a-branch, Stages unticked by default: none",
        "- Project limit: 1 Task started at once",
        "- Run environment: off",
        "- Android version: Newest installed",
        "- Shared cache: not filled, no command chosen",
        "- Project space: none",
        "- Features: Connected devices off (needs Run environment), Test targets on, GitHub issues on, Run environment off, Actions on",
        "- Variables to set: none",
        "- Secret variables (values never shown): none",
        "- Variables to remove: none",
        "- Folders in front of PATH: none",
        "- Environment check: never run",
        "- Default engine: the Office's default",
        "- Forced model and effort: none",
        "- Model and effort per person: none",
        "- Stand-in Engines: the Office's",
        "- Project skills: used",
        "- Server values: none",
        "- Test targets: none",
        "- Actions: none",
        "- Devices: none",
        "- Routines: none",
      ].join("\n"),
    );
  });

  it("names each Secret variable and secret Server value without its value", async () => {
    const project = aProject({
      repositoryUrl: "https://github.com/acme/admin-panel.git",
      projectLimit: 2,
      runEnvironment: "on",
      features: { "github-issues": false },
      environment: {
        set: [
          { name: "JAVA_HOME", value: "/opt/java-21", secret: false },
          { name: "NPM_TOKEN", value: "npm_s3cret", secret: true },
        ],
        unset: ["CI"],
        prependPath: ["/opt/tools"],
      },
      engine: {
        default: { engineType: "claude-code", engineId: "claude" },
        force: { model: "claude-sonnet-5-5", effort: null },
        people: [
          {
            roleKey: "cto",
            engineSettings: {
              "claude-code": { model: "claude-opus-5-5", effort: "high" },
              codex: { model: null, effort: "low" },
            },
          },
          { roleKey: "reviewer", engineSettings: { codex: { model: "gpt-5.5", effort: null } } },
        ],
        standIns: { useOwnList: true, engineIds: ["claude"] },
      },
      projectSkillsOff: ["deploy"],
    });
    const records = recordsOver([project], {
      checks: { "admin-panel": A_FAILED_CHECK },
      serverValues: {
        "admin-panel": [
          {
            serverName: "sentry",
            serverValues: [
              {
                serverValue: { name: "TOKEN", secret: true, required: true },
                projectValue: "sentry-s3cret",
              },
              {
                serverValue: {
                  name: "ORG",
                  secret: false,
                  required: true,
                  officeWideValue: "acme",
                },
                projectValue: undefined,
              },
              {
                serverValue: { name: "REGION", secret: false, required: false },
                projectValue: "eu",
              },
            ],
          },
        ],
      },
    });

    const record = await records.everyone();

    expect(record).not.toContain("npm_s3cret");
    expect(record).not.toContain("sentry-s3cret");
    expect(record.split("\n")).toEqual(
      expect.arrayContaining([
        "- Path: /work/admin-panel, cloned from https://github.com/acme/admin-panel.git",
        "- Project limit: 2 Tasks started at once",
        "- Run environment: on",
        "- Android version: Newest installed",
        "- Features: Connected devices on, Test targets on, GitHub issues off, Run environment on, Actions on",
        "- Variables to set: `JAVA_HOME=/opt/java-21`",
        "- Secret variables (values never shown): NPM_TOKEN (value set)",
        "- Variables to remove: CI",
        "- Folders in front of PATH: /opt/tools",
        "- Environment check: failed, 2026-11-19T08:05:00.000Z; failed: test",
        "- Default engine: Claude Code, account Ann's Claude",
        "- Forced model and effort: Claude Code: claude-sonnet-5-5 · Engine's default",
        "- Model and effort per person: cto: Claude Code claude-opus-5-5 · high, Codex Person's setting · low; reviewer: Codex gpt-5.5 · Person's setting",
        "- Stand-in Engines: the Project's own (Ann's Claude)",
        "- Project skills: used, but off: deploy",
        "- Server values: sentry TOKEN: the Project's own secret value, sentry ORG: the Office-wide value, sentry REGION: the Project's own `eu`",
      ]),
    );
  });

  it("gives each test target with who set each value, its Secret variables by name alone", async () => {
    const ann = { by: "user", user: { userId: "user-ann", name: "Ann" } } as const;
    const devops = {
      by: "proposal",
      proposalId: "proposal-1",
      agent: { roleKey: "devops", name: "Dana" },
    } as const;
    const records = recordsOver([aProject()], {
      testTargets: {
        "admin-panel": [
          {
            key: "web",
            name: "Web app",
            kind: "hosted",
            entryPoint: {
              kind: "package-script",
              manifest: "package.json",
              script: "start",
              arguments: [],
            },
            port: 3000,
            portVariable: "WEB_PORT",
            variables: [{ name: "MODE", value: "test" }],
            secretVariables: [
              { name: "API_KEY", value: "api-s3cret" },
              { name: "MAPS_KEY", value: null },
            ],
            commandsBefore: ["build", "seed"],
            memoryMegabytes: 2048,
            setBy: {
              name: ann,
              kind: devops,
              entryPoint: devops,
              port: ann,
              variables: devops,
              commandsBefore: devops,
              memoryMegabytes: ann,
            },
          },
          {
            key: "android",
            name: "Android",
            kind: "build-to-install",
            entryPoint: { kind: "gradle-task", task: "assembleDebug", arguments: [] },
            outputPatterns: ["app/build/outputs/apk/debug/*.apk"],
            variables: [],
            secretVariables: [],
            commandsBefore: [],
            memoryMegabytes: null,
            setBy: {},
          },
        ],
      },
    });

    const record = (await records.of("admin-panel")) ?? "";

    expect(record).not.toContain("api-s3cret");
    expect(record.split("\n").slice(-6, -3)).toEqual([
      "- Test targets:",
      "  - web (Web app, Hosted): script start of package.json; port 3000 in `WEB_PORT`; variables `MODE=test`; Secret variables (values never shown) API_KEY (value set), MAPS_KEY (no value); commands before the entry point build, seed; memory per service 2 GB; set by: name the user Ann, kind a Proposal by Dana (devops), entry point a Proposal by Dana (devops), port the user Ann, variables a Proposal by Dana (devops), Secret variables unknown, commands before the entry point a Proposal by Dana (devops), port variable unknown, memory per service the user Ann",
      "  - android (Android, Build to install): Gradle task assembleDebug; output files app/build/outputs/apk/debug/*.apk; variables none; Secret variables (values never shown) none; commands before the entry point none; memory per service the Office-wide value; set by: name unknown, kind unknown, entry point unknown, output files unknown, variables unknown, Secret variables unknown, commands before the entry point unknown, memory per service unknown",
    ]);
  });

  it("gives each Action with its kind's settings, whether it leaves the workstation and who set each value", async () => {
    const ann = { by: "user", user: { userId: "user-ann", name: "Ann" } } as const;
    const devops = {
      by: "proposal",
      proposalId: "proposal-2",
      agent: { roleKey: "devops", name: "Dana" },
    } as const;
    const records = recordsOver([aProject()], {
      actions: {
        "admin-panel": [
          {
            key: "build-web",
            name: "Build web",
            kind: "project-command",
            settings: {
              commandKey: "build",
              commandsBefore: ["install"],
              timeLimitMinutes: null,
              projectDeviceId: null,
            },
            leavesTheWorkstation: false,
            setBy: { name: ann, kind: ann, settings: ann, leavesTheWorkstation: ann },
          },
          {
            key: "phone",
            name: "Install on my phone",
            kind: "test-target",
            settings: { targetKey: "android" },
            leavesTheWorkstation: false,
            setBy: {},
          },
          {
            key: "release",
            name: "Release",
            kind: "workflow",
            settings: { file: "release.yml", inputs: { channel: "stable" } },
            leavesTheWorkstation: true,
            setBy: { name: devops, kind: devops, settings: devops, leavesTheWorkstation: devops },
          },
        ],
      },
    });

    const record = (await records.of("admin-panel")) ?? "";

    expect(record.split("\n").slice(-6, -2)).toEqual([
      "- Actions:",
      "  - build-web (Build web, Project command): command build; commands before it install; time limit the default 60 minutes; stays on the workstation; set by: name the user Ann, kind the user Ann, settings the user Ann, leaves the workstation the user Ann; last run: none",
      "  - phone (Install on my phone, Test target): test target android; stays on the workstation; set by: name unknown, kind unknown, settings unknown, leaves the workstation unknown; last run: none",
      "  - release (Release, Workflow): Workflow release.yml; inputs `channel=stable`; leaves the workstation; set by: name a Proposal by Dana (devops), kind a Proposal by Dana (devops), settings a Proposal by Dana (devops), leaves the workstation a Proposal by Dana (devops); last run: none",
    ]);
  });

  it("names the device an Install on a device target installs on and a Project command Action holds", async () => {
    const records = recordsOver([aProject()], {
      devices: {
        "admin-panel": [
          {
            id: "device-1",
            kind: "Android phone over USB",
            name: "Pixel 9",
            state: "Over USB",
            androidPhone: true,
          },
        ],
      },
      testTargets: {
        "admin-panel": [
          {
            key: "phone",
            name: "Install on the phone",
            kind: "install-on-a-device",
            buildTargetKey: "android",
            projectDeviceId: "device-1",
            setBy: {},
          },
        ],
      },
      actions: {
        "admin-panel": [
          {
            key: "build-web",
            name: "Build web",
            kind: "project-command",
            settings: {
              commandKey: "build",
              commandsBefore: [],
              timeLimitMinutes: null,
              projectDeviceId: "device-1",
            },
            leavesTheWorkstation: false,
            setBy: {},
          },
        ],
      },
    });

    const record = (await records.of("admin-panel")) ?? "";

    expect(record).toContain(
      "  - phone (Install on the phone, Install on a device): Installs android on Pixel 9 (device-1); set by: name unknown, kind unknown, Build to install target unknown, device unknown",
    );
    expect(record).toContain("holds Pixel 9 (device-1) while it runs");
  });

  it("names each Action's last run as the Actions module's registered reader gives it", async () => {
    const records = recordsOver([aProject()], {
      actions: {
        "admin-panel": [
          {
            key: "build-web",
            name: "Build web",
            kind: "project-command",
            settings: {
              commandKey: "build",
              commandsBefore: [],
              timeLimitMinutes: 15,
              projectDeviceId: null,
            },
            leavesTheWorkstation: false,
            setBy: {},
          },
          {
            key: "lint",
            name: "Lint",
            kind: "project-command",
            settings: {
              commandKey: "lint",
              commandsBefore: [],
              timeLimitMinutes: null,
              projectDeviceId: null,
            },
            leavesTheWorkstation: false,
            setBy: {},
          },
        ],
      },
      lastRuns: {
        "admin-panel": {
          "build-web": { state: "Failed", startedAt: new Date("2026-11-20T09:30:00.000Z") },
        },
      },
    });

    const record = (await records.of("admin-panel")) ?? "";

    expect(record).toContain(
      "set by: name unknown, kind unknown, settings unknown, leaves the workstation unknown; last run: Failed, started 2026-11-20T09:30:00.000Z",
    );
    expect(record).toMatch(/- lint \(Lint, Project command\).*; last run: none$/m);
  });

  it("lists each device by id, name, kind and state, never its address", async () => {
    const records = recordsOver([aProject()], {
      devices: {
        "admin-panel": [
          {
            id: "device-1",
            kind: "Android phone over wireless debugging",
            name: "Pixel 9",
            state: "In use by Install on the phone",
            androidPhone: true,
          },
          {
            id: "device-2",
            kind: "Serial board over USB",
            name: "Arduino Uno",
            state: "Over USB",
            androidPhone: false,
          },
        ],
      },
    });

    const record = (await records.of("admin-panel")) ?? "";

    expect(record.split("\n").slice(-4, -1)).toEqual([
      "- Devices:",
      "  - device-1 (Pixel 9, Android phone over wireless debugging): In use by Install on the phone",
      "  - device-2 (Arduino Uno, Serial board over USB): Over USB",
    ]);
  });

  it("leaves out a device lister that fails, logging it", async () => {
    const lines = new ProjectDeviceLines();
    lines.register(() => Promise.reject(new Error("The database is down.")));
    lines.register(() =>
      Promise.resolve([
        {
          id: "device-1",
          kind: "Serial board over USB",
          name: "Uno",
          state: "Over USB",
          androidPhone: false,
        },
      ]),
    );

    expect(await lines.of("admin-panel")).toEqual([
      {
        id: "device-1",
        kind: "Serial board over USB",
        name: "Uno",
        state: "Over USB",
        androidPhone: false,
      },
    ]);
  });

  it("names each Routine with its id, On or Off and its schedule", async () => {
    const records = recordsOver([aProject({ id: "shop" })], {
      routines: {
        shop: [{ id: "routine-1", title: "Updates", on: true, schedule: "Every Monday, 06:00" }],
      },
    });

    expect((await records.of("shop"))?.split("\n").slice(-2)).toEqual([
      "- Routines:",
      "  - Updates (id routine-1): On; Every Monday, 06:00",
    ]);
  });

  it("gives the Project space's folder and Files space, and its state when not there", async () => {
    const records = recordsOver([aProject(), aProject({ id: "shop", name: "Shop" })], {
      projectSpaces: {
        "admin-panel": {
          filesSpaceId: "4f0c6a8e-6f1e-4c55-9d43-0b1f6f3f6a01",
          filesSpaceName: "Team files",
          folderId: "9a7c2b1d-3e4f-4a5b-8c6d-7e8f9a0b1c2d",
          path: "Projects/Admin panel",
          state: "there",
        },
        shop: {
          filesSpaceId: "4f0c6a8e-6f1e-4c55-9d43-0b1f6f3f6a01",
          filesSpaceName: "Team files",
          folderId: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e",
          path: "Projects/Shop",
          state: "in-the-bin",
        },
      },
    });

    expect((await records.of("admin-panel"))?.split("\n")).toContain(
      "- Project space: Projects/Admin panel of Team files (Files space 4f0c6a8e-6f1e-4c55-9d43-0b1f6f3f6a01, folder 9a7c2b1d-3e4f-4a5b-8c6d-7e8f9a0b1c2d)",
    );
    expect((await records.of("shop"))?.split("\n")).toContain(
      "- Project space: Projects/Shop of Team files (Files space 4f0c6a8e-6f1e-4c55-9d43-0b1f6f3f6a01, folder 0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e), its folder in the bin",
    );
  });

  it("is undefined for a Project The Office doesn't have", async () => {
    expect(await recordsOver([]).of("gone")).toBeUndefined();
  });
});
