import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import {
  projectBuildCacheSchema,
  projectSchema,
  projectSharedCacheSchema,
  type AddProject,
  type Project,
  type ProjectRunEnvironment,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { GitHubModule } from "../../../github/index.js";
import { PipelineLibrary, PipelineLibraryModule } from "../../../pipelines/index.js";
import { ProjectsModule } from "../../../projects/index.js";
import {
  createTemporaryRepository,
  gitIn,
  REAL_GIT_TEST,
  type TemporaryRepository,
  UserNamesForTests,
  UserNamesForTestsModule,
} from "../../../projects/index.fixtures.js";
import { TaskService } from "../../../work/index.js";
import { ownProjectsQueue, workModuleForTests } from "../../../work/index.fixtures.js";
import {
  KnownPeopleForTests,
  KnownPeopleForTestsModule,
  ScriptedContainerRuntime,
} from "../../index.fixtures.js";
import { BuildCaches } from "../../application/build-caches.js";
import { RunEnvironmentsModule } from "../../run-environments.module.js";
import { newProjectIn, runEnvironmentOf } from "./project-run-environments.controller.fixtures.js";

const VALID_DEFINITION = {
  ".devcontainer/devcontainer.json": '{ "dockerComposeFile": "compose.yaml", "service": "app" }',
  ".devcontainer/compose.yaml": "services:\n  app:\n    image: node:22\n",
};

const INVALID_DEFINITION = {
  ".devcontainer/devcontainer.json": '{ "dockerComposeFile": "compose.yaml" }',
  ".devcontainer/compose.yaml": "services:\n  app:\n    image: node:22\n",
};

const BUILD_ID = "0b3e2d1c-4a5f-4e6d-8c7b-9a0f1e2d3c4b";

let repository: TemporaryRepository;
let app: INestApplication;
let url: string;
let project: Project;

beforeEach(async () => {
  repository = await createTemporaryRepository();
  const projects = ProjectsModule.register({
    imports: [PipelineLibraryModule, GitHubModule.register(), UserNamesForTestsModule],
    knownPipelines: PipelineLibrary,
    userNames: UserNamesForTests,
  });
  const work = workModuleForTests();
  ({ app, url } = await startTestApplication({
    database: true,
    overrides: [ownProjectsQueue()],
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(join(repository.folder, "office-data")),
      projects,
      work,
      RunEnvironmentsModule.register({
        imports: [work, projects, KnownPeopleForTestsModule],
        knownTasks: TaskService,
        knownPeople: KnownPeopleForTests,
        containerRuntime: new ScriptedContainerRuntime(),
      }),
    ],
  }));
  project = await addProject(newProjectIn(repository.path));
});

afterEach(async () => {
  await app.close();
  await repository.remove();
});

async function addProject(request: AddProject): Promise<Project> {
  const response = await send("POST", "/projects", request);
  expect(response.status).toBe(201);
  return projectSchema.parse(await response.json());
}

function send(method: "GET" | "PUT" | "POST", path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
}

const read = async (projectId = project.id): Promise<ProjectRunEnvironment> =>
  runEnvironmentOf(await send("GET", `/projects/${projectId}/run-environment`));

/** Commits the files on `branch`, made from main when it isn't there yet, and goes back to main. */
async function commitFiles(
  branch: string,
  files: Readonly<Record<string, string>>,
  repositoryPath = repository.path,
): Promise<void> {
  if (branch !== "main") gitIn(repositoryPath, "checkout", "--quiet", "-B", branch, "main");
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(repositoryPath, path)), { recursive: true });
    await writeFile(join(repositoryPath, path), text);
  }
  gitIn(repositoryPath, "add", ".");
  gitIn(repositoryPath, "commit", "--quiet", "--message", `Files on ${branch}`);
  gitIn(repositoryPath, "checkout", "--quiet", "main");
}

describe("GET /projects/:id/run-environment", REAL_GIT_TEST, () => {
  it("starts every Project Off, with no definition found", async () => {
    expect(project.runEnvironment).toBe("off");
    expect(await read()).toEqual({
      runEnvironment: "off",
      definition: { state: "not-found" },
      setUpProblems: [],
      setUpTask: null,
    });
  });
});

describe("PUT /projects/:id/run-environment", REAL_GIT_TEST, () => {
  it("turns On with no definition on the base branch, as each Task's branch has its own", async () => {
    const response = await send("PUT", `/projects/${project.id}/run-environment`, {
      runEnvironment: "on",
    });

    expect(response.status).toBe(200);
    expect((await runEnvironmentOf(response)).runEnvironment).toBe("on");
    expect((await read()).runEnvironment).toBe("on");
  });

  it("turns On and Off whatever the base branch's definition", async () => {
    await commitFiles("main", INVALID_DEFINITION);

    const on = await send("PUT", `/projects/${project.id}/run-environment`, {
      runEnvironment: "on",
    });
    expect((await runEnvironmentOf(on)).runEnvironment).toBe("on");

    await commitFiles("main", VALID_DEFINITION);
    const off = await send("PUT", `/projects/${project.id}/run-environment`, {
      runEnvironment: "off",
    });
    expect((await runEnvironmentOf(off)).runEnvironment).toBe("off");
    const saved = projectSchema.parse(await (await send("GET", `/projects/${project.id}`)).json());
    expect(saved.runEnvironment).toBe("off");
  });
});

describe("/api/projects/:id/shared-cache", REAL_GIT_TEST, () => {
  it("answers a Project's Shared cache, never filled, before and after Clear", async () => {
    const never = {
      setting: { commandKey: null, commandsBefore: [], files: [] },
      contents: null,
      fill: { state: "none" },
      lastFailure: null,
    };

    const answered = await send("GET", `/projects/${project.id}/shared-cache`);
    expect(projectSharedCacheSchema.parse(await answered.json())).toEqual(never);

    const cleared = await send("POST", `/projects/${project.id}/shared-cache/clear`);
    expect(cleared.status).toBe(201);
    expect(projectSharedCacheSchema.parse(await cleared.json())).toEqual(never);
  });

  it("refuses Fill now with every reason, and answers 404 for no such Project", async () => {
    const refused = await send("POST", `/projects/${project.id}/shared-cache/fill`);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      reasons: expect.arrayContaining([expect.stringContaining("Choose the command")]) as unknown,
    });
    expect((await send("GET", "/projects/none/shared-cache")).status).toBe(404);
  });
});

const readBuildCache = async (): Promise<unknown> =>
  projectBuildCacheSchema.parse(
    await (await send("GET", `/projects/${project.id}/build-cache`)).json(),
  );

describe("/api/projects/:id/build-cache", REAL_GIT_TEST, () => {
  it("answers the volume a build made, with no size while no image can read it, and clears it", async () => {
    expect(await readBuildCache()).toEqual({ exists: false, sizeBytes: null });

    const buildCaches = app.get(BuildCaches, { strict: false });
    await buildCaches.take(BUILD_ID, project.id);
    expect(await readBuildCache()).toEqual({ exists: true, sizeBytes: null });

    const refused = await send("POST", `/projects/${project.id}/build-cache/clear`);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      reasons: [expect.stringContaining("A Build to install build uses")],
    });

    buildCaches.giveBack(BUILD_ID);
    const cleared = await send("POST", `/projects/${project.id}/build-cache/clear`);
    expect(cleared.status).toBe(201);
    expect(await cleared.json()).toEqual({ exists: false, sizeBytes: null });
    expect(await readBuildCache()).toEqual({ exists: false, sizeBytes: null });
  });

  it("answers 404 for no such Project", async () => {
    expect((await send("GET", "/projects/none/build-cache")).status).toBe(404);
  });
});
