import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request as httpRequest } from "node:http";
import { RequestMethod, type INestApplication } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { DiscoveryModule, DiscoveryService, MetadataScanner } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import {
  EVENTS_PATH,
  OFFICE_ACTIONS,
  WRITE_ROUTE_REGISTER,
  authorityAreaKeySchema,
  type WriteRouteMethod,
} from "@the-office/contracts";
import { WebSocket as WsClient } from "ws";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../test/test-application.js";
import { testDatabaseUrl } from "../test/test-database.js";
import { AppModule } from "./app.module.js";
import {
  StageDecisions as ConversationsStageDecisions,
  TaskTokens,
  ThreadsAtWork,
} from "./modules/conversations/index.js";
import {
  isAllowedInToolThread,
  isAlwaysAskedInToolThread,
  officeToolRulingsOver,
} from "./modules/conversations/index.fixtures.js";
import {
  EngineModule,
  OfficeToolRegistry,
  ScriptedEngine,
  ScriptedEngineModule,
} from "./modules/engine/index.js";
import { anOfficeToolCall } from "./modules/engine/index.fixtures.js";
import { GitHubAccess } from "./modules/github/index.js";
import {
  StageDecisions,
  StageRunsRunningNow,
  TaskCommands,
  TaskGit,
  TaskUsage,
} from "./modules/pipelines/index.js";
import { ownProjectsStartedTasks } from "./modules/pipelines/index.fixtures.js";
import { TaskWorktrees } from "./modules/projects/index.js";
import {
  BrowserConnections,
  HealthReadings,
  SessionsRunning,
  StageRunsRunning,
} from "./modules/telemetry/index.js";
import { ownProjectsQueue } from "./modules/work/index.fixtures.js";
import { OfficeIdentity } from "./modules/office-identity/index.js";
import { GITHUB_SITE } from "./platform/config/github-site.js";
import { SIGN_IN_FIRST } from "./platform/http/signed-in-requests.js";
import { SystemHealthRecorder } from "./platform/system-health/system-health-recorder.js";
import { EventStream } from "./platform/websocket/event-stream.js";

// Compiled, not started: the composition root's bindings resolve without the engine or listening.
let folder: string;
let app: INestApplication;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-app-module-"));
  const compiled = await Test.createTestingModule({
    imports: [
      AppModule.register(
        {
          host: "127.0.0.1",
          port: 0,
          databaseUrl: testDatabaseUrl(),
          officeDataDirectory: folder,
          gitHub: GITHUB_SITE,
        },
        { directory: folder, source: "built" },
      ),
      DiscoveryModule,
    ],
  }).compile();
  // An application, so closing it finds the HTTP server the event stream lets go of.
  app = compiled.createNestApplication();
});

afterAll(async () => {
  await app.close();
  await rm(folder, { recursive: true, force: true });
});

it.each([
  ["git", TaskGit],
  ["commands", TaskCommands],
])("binds Pipelines' Task %s to the Tasks' worktrees of the one Projects module", (_, port) => {
  const bound: unknown = app.get(port, { strict: false });

  expect(bound).toBeInstanceOf(TaskWorktrees);
  expect(bound).toBe(app.get(TaskWorktrees, { strict: false }));
});

it("binds Pipelines' Task usage to Conversations' Task tokens", () => {
  const bound: unknown = app.get(TaskUsage, { strict: false });

  expect(bound).toBeInstanceOf(TaskTokens);
  expect(bound).toBe(app.get(TaskTokens, { strict: false }));
});

it.each([
  ["Health readings", HealthReadings, SystemHealthRecorder],
  ["sessions running", SessionsRunning, ThreadsAtWork],
  ["Stage runs running", StageRunsRunning, StageRunsRunningNow],
  ["browser connections", BrowserConnections, EventStream],
] as const)("binds System health's %s to the one service that knows them", (_, port, service) => {
  const bound: unknown = app.get(port, { strict: false });

  expect(bound).toBe(app.get(service, { strict: false }));
});

it("binds Pipelines' Stage Decisions to Conversations' one service", () => {
  const bound: unknown = app.get(StageDecisions, { strict: false });

  expect(bound).toBeInstanceOf(ConversationsStageDecisions);
  expect(bound).toBe(app.get(ConversationsStageDecisions, { strict: false }));
});

it("binds the Office identity's GitHub user token to the one GitHub module's access", async () => {
  const access = app.get(GitHubAccess, { strict: false });
  vi.spyOn(access, "isSignedIn").mockResolvedValue(true);

  const needs = await app.get(OfficeIdentity, { strict: false }).needsOf("https://github.com/a/b");

  expect(needs).toEqual({
    kind: "signed-in-https",
    site: "GitHub",
    signIn: "Sign in with GitHub",
    missing: [],
  });
});

const WRITE_METHODS: ReadonlyMap<RequestMethod, WriteRouteMethod> = new Map([
  [RequestMethod.POST, "POST"],
  [RequestMethod.PUT, "PUT"],
  [RequestMethod.PATCH, "PATCH"],
  [RequestMethod.DELETE, "DELETE"],
]);

function declaredPaths(target: object): string[] {
  const declared: unknown = Reflect.getMetadata(PATH_METADATA, target);
  if (Array.isArray(declared)) return declared.map(String);
  return typeof declared === "string" ? [declared] : ["/"];
}

function joinedPath(controllerPath: string, handlerPath: string): string {
  const joined = `/${controllerPath}/${handlerPath}`.replaceAll(/\/+/g, "/");
  return joined.length > 1 ? joined.replace(/\/$/, "") : joined;
}

/**
 * Every write route the controllers declare, as the register writes it, with the handler that
 * declares it: read from Nest's own route metadata, inherited handlers (Office actions') included.
 */
function writeRoutesOf(compiled: INestApplication): { route: string; where: string }[] {
  const scanner = compiled.get(MetadataScanner);
  return compiled
    .get(DiscoveryService)
    .getControllers()
    .flatMap(({ instance, metatype }) => {
      if (metatype === null || metatype === undefined) return [];
      const prototype = Object.getPrototypeOf(instance) as object;
      return declaredPaths(metatype).flatMap((controllerPath) =>
        scanner.getAllMethodNames(prototype).flatMap((name) => {
          const handler = (prototype as Record<string, unknown>)[name];
          if (typeof handler !== "function") return [];
          const method = WRITE_METHODS.get(Reflect.getMetadata(METHOD_METADATA, handler));
          if (method === undefined) return [];
          return declaredPaths(handler).map((handlerPath) => ({
            route: `${method} ${joinedPath(controllerPath, handlerPath)}`,
            where: `${metatype.name}.${name}`,
          }));
        }),
      );
    });
}

it("classifies every write route as an Office action, the user's alone, no action or a known gap", () => {
  const discovered = writeRoutesOf(app);
  const officeActions = new Set<string>(
    OFFICE_ACTIONS.map(({ route }) => `${route.method} ${route.path}`),
  );
  const registered = new Set<string>(
    [
      ...WRITE_ROUTE_REGISTER.usersAlone,
      ...WRITE_ROUTE_REGISTER.noAction,
      ...WRITE_ROUTE_REGISTER.knownGaps,
    ].map(({ route }) => route),
  );
  const found = new Set(discovered.map(({ route }) => route));

  expect(discovered.length).toBeGreaterThan(200);
  expect(
    discovered
      .filter(({ route }) => !officeActions.has(route) && !registered.has(route))
      .map(({ route, where }) => `${route} (${where})`),
    "Make each an Office action, or add it to WRITE_ROUTE_REGISTER (packages/contracts/src/write-routes.ts) with its reason",
  ).toEqual([]);
  expect(
    [...registered].filter((route) => !found.has(route)),
    "No controller declares these any more: remove them from WRITE_ROUTE_REGISTER",
  ).toEqual([]);
});

/** Express's own list of what it routes: each route's path and methods. */
interface RouterLayer {
  readonly route?: { readonly path: string; readonly methods: Readonly<Record<string, boolean>> };
}

function routesOf(served: INestApplication): { method: string; path: string }[] {
  const express = served.getHttpAdapter().getInstance() as { router: { stack: RouterLayer[] } };
  return express.router.stack.flatMap(({ route }) =>
    // One on every method is Nest's own 404 for a path outside the API's prefix, no route of ours.
    route === undefined || route.methods["connect"]
      ? []
      : Object.keys(route.methods).map((method) => ({
          method: method.toUpperCase(),
          // Any value stands in for a parameter: the guard answers before the route looks.
          path: route.path.replaceAll(/[:*]\w+/g, "x"),
        })),
  );
}

/** The paths the guard leaves open (spec §2.10). */
function isOpen(path: string): boolean {
  return (
    path === "/api/sign-in" ||
    path.startsWith("/api/sign-in/") ||
    path === "/api/health" ||
    path === "/api/engine/claude-code-p/hook" ||
    // A page pass in the address stands in for the sign-in there (spec §2.19).
    path.startsWith("/tool-pages/")
  );
}

/** By area; what is asked for each call whatever the card says is marked. */
const ALLOWED_IN_A_TOOLS_THREAD = {
  core: [
    "answer_consultation",
    "attach_file",
    "capture_idea",
    "consult",
    "list_experiments",
    "list_files_spaces",
    "list_ideas",
    "list_people",
    "list_pipelines",
    "list_projects",
    "list_prompt_templates",
    "list_roadmaps",
    "list_routines",
    "list_source_skills",
    "list_stage_templates",
    "list_tasks",
    "open_decision",
    "read_attachment",
    "read_experiment",
    "read_git_state",
    "read_idea",
    "read_initiative",
    "read_office_instructions",
    "read_prompt_template",
    "read_repository",
    "read_roadmap",
    "read_role",
    "read_routine",
    "read_skill_update",
    "read_stage_history",
    "read_task",
    "read_threads",
  ],
  filesSpace: [
    "copy_in_files_space",
    "copy_to_worktree",
    "delete_in_files_space",
    "list_files_space_bin",
    "list_files_space_folder",
    "make_files_space_folder",
    "move_in_files_space",
    "read_files_space_file",
    "rename_files_space",
    "rescan_files_space",
    "restore_from_bin",
    "save_attachment_to_files_space",
    "save_to_files_space",
    "search_files_spaces",
    "write_files_space_file",
  ],
  ideas: [
    "attach_files_space_copies_to_idea",
    "attach_files_space_links_to_idea",
    "drop_idea",
    "edit_idea",
    "plan_idea_as_task",
    "restore_idea",
    "shape_idea_into_initiative",
    "shape_idea_into_task",
  ],
  initiatives: [
    "add_dependency",
    "add_task",
    "add_to_roadmap",
    "add_wait",
    "archive_initiative",
    "archive_roadmap",
    "attach_files_space_copies_to_initiative",
    "attach_files_space_links_to_initiative",
    "change_roadmap",
    "create_initiative",
    "create_roadmap",
    "drop_initiative",
    "initiative_back_to_shaping",
    "pause_initiative",
    "remove_dependency",
    "remove_wait",
    "restore_initiative",
    "restore_roadmap",
    "resume_initiative",
    "set_initiative_engine",
    "start_ready_tasks",
    "take_out_of_initiative",
    "take_out_of_roadmap",
    "write_initiative_outcome",
    "write_initiative_short_name",
  ],
  installedApps: [
    "back_up_installed_app",
    "list_installed_apps",
    "read_installed_app",
    "read_installed_app_logs",
    "read_installed_app_status",
    "restart_installed_app",
    "run_command_on_server (asked)",
    "update_installed_app",
  ],
  operations: [
    "cancel_office_restart",
    "cancel_office_update",
    "check_for_updates",
    "check_github_permissions",
    "check_grafana",
    "run_environment_check",
    "run_workstation_command (asked)",
    "schedule_office_restart",
    "schedule_office_update",
    "sound_fire_alarm",
    "start_bundled_grafana",
  ],
  projectsAndSettings: [
    "close_pull_request",
    "fetch_base_branch",
    "import_issues",
    "rerun_ci_run",
    "start_workflow",
  ],
  testInstancesAndDevices: [
    "launch_initiative_test_instance",
    "launch_project_test_instance",
    "lend_project_device",
    "link_built_file",
    "open_test_instance",
    "remove_ended_test_instances",
    "remove_test_instance",
    "stop_test_instance",
  ],
  work: [
    "archive_task",
    "attach_link",
    "change_experiment",
    "change_task_description",
    "change_task_kind",
    "change_task_priority",
    "change_task_title",
    "choose_target_branch",
    "choose_task_engine",
    "copy_experiment",
    "create_experiment",
    "create_task",
    "create_task_from_try",
    "delete_view",
    "detach_office_clone",
    "discard_clone_changes",
    "discard_task_changes",
    "drop_task",
    "fast_forward_branch",
    "move_back_to_backlog",
    "move_in_queue",
    "move_task",
    "move_to_top_of_queue",
    "move_up_in_queue",
    "open_bug_task_from_statement",
    "park_task",
    "pause_task",
    "place_task",
    "plan_with",
    "release_worktree",
    "remove_experiment",
    "restore_task",
    "resume_task",
    "save_view",
    "start_experiment (asked)",
    "start_task",
    "stop_experiment",
    "stop_task",
    "switch_to_stand_in",
    "take_out_of_queue",
    "unpark_task",
    "write_commit_message",
  ],
};

describe("the whole app, signed out", () => {
  let served: INestApplication;
  let port: number;

  beforeAll(async () => {
    ({ app: served, port } = await startTestApplication({
      imports: [
        AppModule.register(
          {
            host: "127.0.0.1",
            port: 0,
            databaseUrl: testDatabaseUrl(),
            officeDataDirectory: folder,
            gitHub: GITHUB_SITE,
          },
          { directory: folder, source: "built" },
        ),
      ],
      // Its start releases the queue and takes up runs: none of other files' Tasks.
      overrides: [ownProjectsQueue(), ownProjectsStartedTasks()],
      moduleOverrides: [
        { module: EngineModule, useModule: ScriptedEngineModule.register(new ScriptedEngine([])) },
      ],
      requestAccess: "guarded",
    }));
  }, 30_000);

  afterAll(async () => {
    await served.close();
  });

  // node:http, since fetch does not let a test choose the Host header.
  function answerTo(method: string, path: string): Promise<{ status: number; message: unknown }> {
    return new Promise((resolve, reject) => {
      const outgoing = httpRequest(
        { host: "127.0.0.1", port, method, path, headers: { host: `localhost:${port}` } },
        (incoming) => {
          let text = "";
          incoming.setEncoding("utf8");
          incoming.on("data", (chunk: string) => (text += chunk));
          incoming.on("end", () => {
            const body: unknown = text.startsWith("{") ? JSON.parse(text) : undefined;
            resolve({
              status: incoming.statusCode ?? 0,
              message:
                typeof body === "object" && body !== null && "message" in body
                  ? body.message
                  : undefined,
            });
          });
        },
      );
      outgoing.on("error", (error) => reject(new Error(`${method} ${path}`, { cause: error })));
      outgoing.end();
    });
  }

  it("answers every /api route 401 from localhost but the sign-in pages, health and the -p hook", async () => {
    const routes = routesOf(served);
    expect(routes.length).toBeGreaterThan(100);
    // The scripted engine stands in for the engine module, whose -p hook route it leaves out.
    expect(routes.filter(({ path }) => isOpen(path))).toEqual(
      expect.arrayContaining([
        { method: "GET", path: "/api/sign-in" },
        { method: "POST", path: "/api/sign-in/first-user" },
        { method: "POST", path: "/api/sign-in/password" },
        { method: "POST", path: "/api/sign-in/set-password" },
        { method: "POST", path: "/api/sign-in/github" },
        { method: "GET", path: "/api/sign-in/github/callback" },
        { method: "POST", path: "/api/sign-in/google" },
        { method: "GET", path: "/api/sign-in/google/callback" },
        { method: "GET", path: "/api/health" },
      ]),
    );
    expect(routes).toEqual(
      expect.arrayContaining([
        { method: "GET", path: "/api/users" },
        { method: "POST", path: "/api/users" },
        { method: "POST", path: "/api/users/x/one-time-password" },
        { method: "DELETE", path: "/api/users/x" },
        { method: "PATCH", path: "/api/account" },
        { method: "POST", path: "/api/account/password" },
        { method: "PUT", path: "/api/account/appearance" },
        { method: "GET", path: "/api/account/linked-identities" },
        { method: "POST", path: "/api/account/linked-identities/github" },
        { method: "DELETE", path: "/api/account/linked-identities/github" },
        { method: "GET", path: "/api/account/identity-callback-urls/github" },
        { method: "POST", path: "/api/account/linked-identities/google" },
        { method: "DELETE", path: "/api/account/linked-identities/google" },
        { method: "GET", path: "/api/account/identity-callback-urls/google" },
        { method: "GET", path: "/api/settings/google-client" },
        { method: "PUT", path: "/api/settings/google-client" },
        { method: "DELETE", path: "/api/settings/google-client" },
        { method: "GET", path: "/api/first-run-setup" },
        { method: "POST", path: "/api/first-run-setup/close" },
        { method: "GET", path: "/api/settings/telemetry" },
        { method: "PUT", path: "/api/settings/telemetry" },
      ]),
    );

    const answered: { route: string; signInFirst: boolean }[] = [];
    for (const { method, path } of routes) {
      const answer = await answerTo(method, path);
      answered.push({
        route: `${method} ${path}`,
        signInFirst: answer.status === 401 && answer.message === SIGN_IN_FIRST,
      });
    }
    expect(answered).toEqual(
      routes.map(({ method, path }) => ({
        route: `${method} ${path}`,
        signInFirst: !isOpen(path),
      })),
    );
  });

  it("derives a route and an Office tool from every declared Office action, each with its Authority group", () => {
    const routes = routesOf(served);
    const tools = served.get(OfficeToolRegistry, { strict: false });

    for (const { name, route, group } of OFFICE_ACTIONS) {
      expect(routes, `${name} has no route`).toContainEqual({
        method: route.method,
        path: `/api${route.path}`.replaceAll(/:\w+/g, "x"),
      });
      // A module registers an action's tool only from its handler, so no handler, no tool.
      const ruled = tools.actionTools().find((tool) => tool.name === name);
      expect(ruled, `${name} has no Office tool`).toBeDefined();
      expect(ruled?.group).toBe(group);
    }
  });

  it("lists every registered Office tool with its area: an action's own, Core or one of the area's hand-written tools", () => {
    const tools = served.get(OfficeToolRegistry, { strict: false });
    const declared = new Map<string, string>(OFFICE_ACTIONS.map(({ name, area }) => [name, area]));
    const registered = tools.areas();
    const byArea: Record<string, string[]> = {};
    for (const handWritten of registered.filter((tool) => !declared.has(tool.name))) {
      (byArea[handWritten.area] ??= []).push(handWritten.name);
    }

    expect(
      registered.filter(({ name, area }) => declared.has(name) && declared.get(name) !== area),
      "actions whose tool has another area than their declaration",
    ).toEqual([]);
    expect(
      registered.filter(
        ({ area }) => area !== "core" && !authorityAreaKeySchema.safeParse(area).success,
      ),
      "tools of an area the Authority catalog doesn't have",
    ).toEqual([]);
    expect(
      Object.fromEntries(Object.entries(byArea).map(([area, names]) => [area, names.toSorted()])),
    ).toEqual({
      core: [
        "answer_consultation",
        "answer_decision",
        "attach_file",
        "capture_idea",
        "choose_route",
        "consult",
        "end_tries",
        "finish_try",
        "list_experiments",
        "list_files_spaces",
        "list_ideas",
        "list_people",
        "list_pipelines",
        "list_projects",
        "list_prompt_templates",
        "list_roadmaps",
        "list_routines",
        "list_source_skills",
        "list_stage_templates",
        "list_tasks",
        "mark_planned",
        "open_decision",
        "open_finding",
        "propose_bug_task",
        "propose_pipeline",
        "query_database",
        "read_attachment",
        "read_drawn_parts_instructions",
        "read_experiment",
        "read_git_state",
        "read_idea",
        "read_initiative",
        "read_office_instructions",
        "read_prompt_template",
        "read_repository",
        "read_roadmap",
        "read_role",
        "read_routine",
        "read_skill_update",
        "read_stage_history",
        "read_task",
        "read_threads",
        "remember",
        "report_ci_failure_not_the_codes",
        "run_project_command",
        "start_planning",
        "update_branch",
        "write_bug_details",
        "write_definition_of_done",
        "write_kind",
        "write_plan",
        "write_run_environment_definition",
        "write_tags",
      ],
      filesSpace: [
        "copy_to_worktree",
        "list_files_space_bin",
        "list_files_space_folder",
        "read_files_space_file",
        "save_to_files_space",
        "search_files_spaces",
      ],
      initiatives: ["create_initiative"],
      installedApps: [
        "back_up_installed_app",
        "list_installed_apps",
        "propose_installed_app_commands",
        "propose_installed_app_notes",
        "read_installed_app",
        "read_installed_app_logs",
        "read_installed_app_status",
        "restart_installed_app",
        "run_command_on_server",
        "update_installed_app",
      ],
      officeSettings: ["post_link_card", "propose_office_setup", "show_office_status"],
      operations: ["run_environment_check", "run_workstation_command"],
      pageBridge: [
        "click",
        "go_to_route",
        "list_shared_tabs",
        "page_performance",
        "press_keys",
        "read_app_state",
        "read_console",
        "read_network",
        "read_page",
        "run_script",
        "scroll",
        "type_text",
      ],
      projectsAndSettings: ["change_project_settings", "propose_project"],
      testInstancesAndDevices: ["record_emulator_screen", "take_emulator_screenshot"],
      toolShelf: [
        "add_shelf_tool_file_from_address",
        "change_shelf_tool",
        "create_shelf_tool",
        "give_shelf_tool_access",
        "list_shelf_tools",
        "read_shelf_tool",
        "read_shelf_tool_file",
        "read_shelf_tool_guide",
        "read_shelf_tool_record",
      ],
      work: ["create_task"],
    });
  });

  // Every registered tool, as a Thread a Shelf tool started holds it (spec 2.19.1 › Off limits to
  // every tool). A new tool that works there fails here until someone has weighed it.
  it("allows these Office tools alone in a Thread a tool started, asking for each command", async () => {
    const tools = served.get(OfficeToolRegistry, { strict: false });
    const areas = tools.areas();
    const { rulings } = officeToolRulingsOver(tools, {
      setting: { kind: "allowed" },
      thread: {
        startedByTool: { toolId: "t", name: "Morning report", version: 1, questionId: "q" },
      },
    });
    const everyTool = tools.named(
      areas.map(({ name }) => name),
      rulings,
    );
    const allowed: Record<string, string[]> = {};
    const notRefused: string[] = [];
    for (const [index, tool] of everyTool.entries()) {
      const { name, area } = areas[index]!;
      if (isAllowedInToolThread(name, tool.authority)) {
        const held = isAlwaysAskedInToolThread(name) ? `${name} (asked)` : name;
        (allowed[area] ??= []).push(held);
        continue;
      }
      const { text } = await tool.run({} as never, anOfficeToolCall("session-1"));
      if (!text.startsWith("Not allowed in a Thread a tool started: ")) notRefused.push(name);
    }

    expect(notRefused).toEqual([]);
    expect(
      Object.fromEntries(Object.entries(allowed).map(([area, names]) => [area, names.toSorted()])),
    ).toEqual(ALLOWED_IN_A_TOOLS_THREAD);

    const startTask = everyTool[areas.findIndex(({ name }) => name === "start_task")]!;
    const started = async (answers: object) => {
      const input = { taskId: crypto.randomUUID(), ...answers };
      return (await startTask.run(input, anOfficeToolCall("session-1"))).text;
    };
    for (const answers of [
      { onOverlap: "queue-behind" },
      { onUsageCaps: "start-anyway" },
      { onLimits: "start-anyway" },
    ]) {
      expect(await started(answers)).toMatch(/^Not allowed in a Thread a tool started: /);
    }
    expect(await started({})).not.toContain("Not allowed in a Thread a tool started");

    const createTask = everyTool[areas.findIndex(({ name }) => name === "create_task")]!;
    const created = async (parts: object) => {
      const input = { title: "A Task", projectId: "none", ...parts };
      return (await createTask.run(input, anOfficeToolCall("session-1"))).text;
    };
    for (const parts of [{ plan: "Do it." }, { definitionOfDone: ["It is done."] }]) {
      expect(await created(parts)).toMatch(/^Not allowed in a Thread a tool started: /);
    }
    expect(await created({})).not.toContain("Not allowed in a Thread a tool started");
  });

  it("refuses the event stream's WebSocket on localhost", async () => {
    const client = new WsClient(`ws://localhost:${port}${EVENTS_PATH}`);

    const refusedWith = await new Promise((resolve) => {
      client.on("unexpected-response", (_request, response) => resolve(response.statusCode));
      client.on("open", () => resolve("open"));
    });

    expect(refusedWith).toBe(401);
  });
});
