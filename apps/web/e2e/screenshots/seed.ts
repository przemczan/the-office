// The sample office, Dunder Mifflin Scranton from The Office: its people, Projects, Pipeline and
// Tasks, made through the API as a user would. What the API stamps "now" or can't make (history,
// states) is `history.ts`'s. Every name is a fictional character of the show: no real person.
import { execFileSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, type APIRequestContext } from "@playwright/test";
import { pipelineListSchema, projectSchema, taskSchema, type Project } from "@the-office/contracts";
import { FAKE_GITHUB_URL, grantPermissions, installApp, issueUserToken } from "../fake-github.ts";
import { queryOfficeDatabase } from "../office-database.ts";
import { addedFilesSpaces, type SampleFilesSpaces } from "./files-spaces.ts";
import {
  PIPELINE_NAME,
  PROJECTS,
  TASKS,
  designAndImplementStages,
  type ProjectKey,
  type TaskSpec,
} from "./sample-office.ts";

export const USER = { name: "Michael Scott", email: "michael@dundermifflin.example" } as const;
export const GITHUB_ACCOUNT = "dunder-mifflin";

/** The people The Office ships with, by preset, as Dunder Mifflin names them. */
export const PEOPLE = {
  planner: "Angela",
  developer: "Jim",
  reviewer: "Dwight",
  cto: "Oscar",
  devops: "Darryl",
  "office-manager": "Pam",
} as const;

export interface SampleOffice {
  readonly userId: string;
  readonly projects: Readonly<Record<ProjectKey, Project>>;
  readonly pipelineId: string;
  /** Every Task's id, by its key in `TASKS`. */
  readonly taskIds: Readonly<Record<string, string>>;
  readonly filesSpaces: SampleFilesSpaces;
}

async function ok(response: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<void> {
  expect(response.ok(), `${response.url()}: ${await response.text()}`).toBe(true);
}

/**
 * The user, the dark theme, the people, the Pipeline, the Projects, the Files spaces and the Tasks
 * in Backlog.
 */
export async function seedOffice(request: APIRequestContext): Promise<SampleOffice> {
  const userId = await renamedUser(request);
  await hiredPeople(request);
  await officeSettings(request);
  const pipelineId = await addedPipeline(request);
  const projects = await addedProjects(request);
  await addedTargetsAndActions(request, projects);
  const filesSpaces = await addedFilesSpaces(request, projects.infinity);
  const taskIds = await createdTasks(request, projects, pipelineId);
  return { userId, projects, pipelineId, taskIds, filesSpaces };
}

async function renamedUser(request: APIRequestContext): Promise<string> {
  await ok(await request.patch("/api/account", { data: USER }));
  const account = (await (await request.get("/api/account")).json()) as {
    id: string;
    appearance: Record<string, unknown>;
  };
  await ok(
    await request.put("/api/account/appearance", {
      data: { ...account.appearance, palette: "dark" },
    }),
  );
  return account.id;
}

async function hiredPeople(request: APIRequestContext): Promise<void> {
  for (const [roleKey, name] of Object.entries(PEOPLE)) {
    await ok(await request.post("/api/roles", { data: { roleKey, name } }));
  }
  await addedCodexEngine(request);
  const codex = { model: "gpt-6-luna", effort: "medium" } as const;
  const claude = { model: "claude-sonnet-5-5", effort: "medium" } as const;
  const engineSettings: Record<string, Record<string, unknown>> = {
    planner: { "claude-code": claude },
    developer: { "claude-code": claude },
    reviewer: { "claude-code": claude, codex },
    cto: { "claude-code": { model: "claude-opus-5-5", effort: "high" } },
    devops: { "claude-code": claude, codex },
    "office-manager": { "claude-code": { model: "claude-haiku-5-5", effort: "low" } },
  };
  for (const roleKey of Object.keys(PEOPLE)) {
    const { card } = (await (await request.get(`/api/roles/${roleKey}`)).json()) as {
      card: Record<string, unknown>;
    };
    await ok(
      await request.put(`/api/roles/${roleKey}/card`, {
        data: {
          ...card,
          engineSettings: engineSettings[roleKey],
          taskLimit: 3,
          ...(roleKey === "developer" ? { authority: DEVELOPER_AUTHORITY } : {}),
        },
      }),
    );
  }
}

/** The Developer's Authority: allowed, ask me, consult and never in one card. */
const DEVELOPER_AUTHORITY = {
  runInstalls: { kind: "allowed" },
  checks: { kind: "allowed" },
  testInstances: { kind: "allowed" },
  changeProjectSettings: { kind: "ask-me" },
  projectUpkeep: { kind: "ask-me" },
  publishOutsideThePipeline: { kind: "consult", role: "cto" },
  mcpServers: { kind: "consult", role: "devops" },
  changeRoles: { kind: "never" },
  fireAlarm: { kind: "never" },
} as const;

/** A second engine type beside Claude Code, so people run on two. */
async function addedCodexEngine(request: APIRequestContext): Promise<void> {
  await ok(
    await request.post("/api/settings/engines", {
      data: { engine: { kind: "codex", name: "Codex", defaultModel: "gpt-6-luna" } },
    }),
  );
}

const OFFICE_INSTRUCTIONS = `# How Dunder Mifflin Scranton works

## Communication

- Keep replies short. Handover notes and Plans carry the detail.
- When a choice matters and the Task doesn't settle it, ask.

## Engineering

- Read the code before changing it, and keep each change to its Task.
- Dunder Mifflin Infinity works offline first: no order a rep writes is lost without a connection.
- Every change to the Accounting API keeps the v2 contract working.

## Tests

- Run the tests of what you changed; the Tests Stage runs the rest.
`;

/** The MCP servers Dunder Mifflin added, each assigned to the Roles that use it. */
const MCP_SERVERS = [
  {
    server: {
      name: "play-console",
      transport: "streamable-http",
      url: "https://mcp.dundermifflin.example/play-console",
      serverValues: [{ name: "Authorization", secret: true, required: true }],
    },
    roles: ["devops"],
  },
  {
    server: {
      name: "paper-orders",
      transport: "stdio",
      command: "npx",
      arguments: ["paper-orders-mcp", "--read-only"],
      serverValues: [{ name: "ACCOUNTING_DB_URL", secret: true, required: true }],
    },
    roles: ["developer", "reviewer"],
  },
] as const;

/** Office instructions and MCP servers, so their Settings sections aren't empty. */
async function officeSettings(request: APIRequestContext): Promise<void> {
  await ok(
    await request.put("/api/settings/office-instructions", {
      data: { officeInstructions: OFFICE_INSTRUCTIONS },
    }),
  );
  for (const { server, roles } of MCP_SERVERS) {
    await ok(await request.post("/api/mcp-servers", { data: server }));
    await ok(await request.put(`/api/mcp-servers/${server.name}/roles`, { data: { roles } }));
  }
}

async function addedPipeline(request: APIRequestContext): Promise<string> {
  const response = await request.post("/api/pipelines", {
    data: {
      name: PIPELINE_NAME,
      description: "Design it, get a nod, build it, review it.",
      stages: designAndImplementStages(),
    },
  });
  await ok(response);
  const library = pipelineListSchema.parse(await (await request.get("/api/pipelines")).json());
  const added = library.find(({ name }) => name === PIPELINE_NAME);
  if (!added) throw new Error(`${PIPELINE_NAME} isn't in the library.`);
  return added.id;
}

async function addedProjects(request: APIRequestContext): Promise<Record<ProjectKey, Project>> {
  const root = path.join(tmpdir(), "dunder-mifflin");
  await rm(root, { recursive: true, force: true });
  const projects: Partial<Record<ProjectKey, Project>> = {};
  for (const [key, spec] of Object.entries(PROJECTS) as [
    ProjectKey,
    (typeof PROJECTS)[ProjectKey],
  ][]) {
    const repository = await repositoryOf(root, spec.folder, spec.files);
    const passing = "node --version";
    const added = await request.post("/api/projects", {
      data: {
        name: spec.name,
        path: repository,
        baseBranch: "main",
        mark: spec.mark,
        installCommand: passing,
        commands: [
          {
            key: "build",
            name: "Build",
            kind: "build",
            commandLine: passing,
            rerunCommandLine: "",
          },
          { key: "lint", name: "Lint", kind: "lint", commandLine: passing, rerunCommandLine: "" },
          { key: "test", name: "Test", kind: "test", commandLine: passing, rerunCommandLine: "" },
        ],
        installInputs: [],
        publishingMode: "push-and-pull-request",
        defaultPipeline: "full",
        runEnvironmentAnswer: "no",
      },
    });
    expect(added.status(), await added.text()).toBe(201);
    const project = projectSchema.parse(await added.json());
    execFileSync(
      "git",
      ["remote", "add", "origin", `${FAKE_GITHUB_URL}/${GITHUB_ACCOUNT}/${spec.folder}.git`],
      { cwd: repository, stdio: "ignore" },
    );
    projects[key] = project;
  }
  await installApp(
    GITHUB_ACCOUNT,
    Object.values(PROJECTS).map(({ folder }) => ({ fullName: `${GITHUB_ACCOUNT}/${folder}` })),
  );
  await grantPermissions(GITHUB_ACCOUNT, {
    checks: "read",
    statuses: "read",
    actions: "write",
    issues: "write",
  });
  await queryOfficeDatabase(
    `insert into github_sign_in (id, login, access_token, access_token_expires_at)
     values (1, $1, $2, now() + interval '8 hours')
     on conflict (id) do update set login = excluded.login, access_token = excluded.access_token,
       access_token_expires_at = excluded.access_token_expires_at, signed_out_reason = null`,
    [GITHUB_ACCOUNT, await issueUserToken(GITHUB_ACCOUNT)],
  );
  return projects as Record<ProjectKey, Project>;
}

/**
 * The test targets and Actions the Projects' Overviews show. "Install on a phone" is left out: it
 * needs a Project device, which only a real phone's helper can add.
 */
async function addedTargetsAndActions(
  request: APIRequestContext,
  projects: Record<ProjectKey, Project>,
): Promise<void> {
  const noArguments: string[] = [];
  const targets = [
    {
      project: projects.infinity,
      targets: [
        {
          key: "debug-apk",
          name: "Debug APK",
          kind: "build-to-install",
          entryPoint: {
            kind: "repository-file",
            path: "scripts/build-debug.sh",
            arguments: noArguments,
          },
          outputPatterns: ["app/build/outputs/apk/debug/*.apk"],
          variables: [],
          secretVariables: [],
          commandsBefore: [],
          memoryMegabytes: null,
        },
      ],
      actions: [
        {
          key: "build-debug-apk",
          name: "Build the Debug APK",
          kind: "test-target",
          leavesTheWorkstation: false,
          settings: { targetKey: "debug-apk" },
        },
        {
          key: "run-tests",
          name: "Run the tests",
          kind: "project-command",
          leavesTheWorkstation: false,
          settings: {
            commandKey: "test",
            commandsBefore: ["install"],
            timeLimitMinutes: null,
            projectDeviceId: null,
          },
        },
      ],
    },
    {
      project: projects.site,
      targets: [
        {
          key: "site",
          name: "Site preview",
          kind: "hosted",
          entryPoint: { kind: "repository-file", path: "scripts/serve.sh", arguments: noArguments },
          port: 4321,
          portVariable: "PORT",
          variables: [],
          secretVariables: [],
          commandsBefore: [],
          memoryMegabytes: null,
        },
      ],
      actions: [],
    },
  ];
  for (const { project, targets: projectTargets, actions } of targets) {
    await ok(
      await request.put(`/api/projects/${project.id}/test-targets`, {
        data: { targets: projectTargets },
      }),
    );
    if (actions.length > 0) {
      await ok(await request.put(`/api/projects/${project.id}/actions`, { data: { actions } }));
    }
  }
}

/** A repository in the sample office's folder, with a first commit of the files the Project's targets run. */
async function repositoryOf(
  root: string,
  folder: string,
  files: Readonly<Record<string, string>>,
): Promise<string> {
  const repository = path.join(root, folder);
  await mkdir(repository, { recursive: true });
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(repository, file)), { recursive: true });
    await writeFile(path.join(repository, file), content);
  }
  const git = (...args: string[]): void => {
    execFileSync(
      "git",
      ["-c", "user.name=Dunder Mifflin", "-c", "user.email=dev@dundermifflin.example", ...args],
      {
        cwd: repository,
        stdio: "ignore",
      },
    );
  };
  git("init", "--quiet", "--initial-branch", "main");
  git("add", ".");
  git("commit", "--quiet", "--message", "First commit");
  return repository;
}

/** Every Task of the sample office, made in Backlog on the sample office's Pipeline; `history.ts` moves them. */
async function createdTasks(
  request: APIRequestContext,
  projects: Record<ProjectKey, Project>,
  pipelineId: string,
): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const spec of TASKS) {
    ids[spec.key] = await createdTask(request, projects[spec.project], spec, pipelineId);
  }
  return ids;
}

async function createdTask(
  request: APIRequestContext,
  project: Project,
  spec: TaskSpec,
  pipelineId: string,
): Promise<string> {
  const created = await request.post("/api/tasks", {
    data: { title: spec.title, projectId: project.id, priority: spec.priority, tags: spec.tags },
  });
  expect(created.status(), await created.text()).toBe(201);
  const id = taskSchema.parse(await created.json()).id;
  await ok(await request.put(`/api/tasks/${id}/pipeline`, { data: { pipelineId } }));
  if (spec.kind !== "feature") {
    await ok(await request.put(`/api/tasks/${id}/kind`, { data: { kind: spec.kind } }));
  }
  return id;
}
