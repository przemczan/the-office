import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_LOOK_COLOURS,
  removedShelfToolListSchema,
  shelfToolFileToOpenSchema,
  shelfToolFileListSchema,
  shelfToolFilesSchema,
  shelfToolFolderMarksSchema,
  shelfToolsFolderSchema,
  shelfToolFileSchema,
  shelfToolListSchema,
  shelfToolPagePassSchema,
  shelfToolPeopleSchema,
  shelfToolCallOutcomeSchema,
  shelfToolCallResponseSchema,
  shelfToolReadAnswerSchemas,
  shelfToolRecordSchema,
  shelfToolRefusedSitesSchema,
  shelfToolRequestListSchema,
  shelfToolTokensTodaySchema,
  shelfToolDataSchema,
  shelfToolSchema,
  shelfToolsReadingAppSchema,
  type ShelfTool,
  type ShelfToolCallResponse,
  type ShelfToolPagePass,
  type ShelfToolReadName,
} from "@the-office/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { Schedule } from "../../../../platform/schedule/schedule.js";
import type { ManualSchedule } from "../../../../platform/schedule/schedule.fixtures.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import {
  EngineModule,
  OfficeToolRegistry,
  ScriptedEngine,
  ScriptedEngineModule,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import { ToolQuestions } from "../../application/tool-questions.js";
import type { RequestCount } from "../../domain/background-run.js";
import { GUIDE_EXAMPLE } from "../../domain/guide-example.js";
import { SiteNotNamed } from "../../domain/tool-call.js";
import { ShelfToolsModule } from "../../shelf-tools.module.js";
import {
  CTO_CHAT,
  CtosChat,
  CtosSession,
  EchoingInternet,
  EVERYWHERE,
  INSTALLED_APPS,
  pickedForAll,
  RECORDS,
  shelfToolStandIns,
  SwitchedTabs,
  UNASKED_SESSION,
} from "../../shelf-tools.fixtures.js";
import { CLOUD_TOOLS, FilesInMemory, NAS, NAS_TOOLS } from "../../tool-files.fixtures.js";
import { shelfToolRuns } from "../postgres/shelf-tools.schema.js";

const LOOK = {
  base: "dark",
  colours: Object.fromEntries(SHELF_TOOL_LOOK_COLOURS.map((name) => [name, "rgb(1, 2, 3)"])),
};
/** The examples The Office comes with. */
const EXAMPLES = new URL("../../../../../shelf-tool-examples/", import.meta.url).pathname;
const PAGE = "7a4c5a0e-1b0c-4a53-9d0f-0c7c3f1f2a11";
const DAY_MS = 24 * 60 * 60 * 1000;

const chat = new CtosChat();
const tabs = new SwitchedTabs();
const internet = new EchoingInternet();
const session = new CtosSession();
const keptFiles = new FilesInMemory();
let app: INestApplication;
let database: FreshTestDatabase;
let url: string;

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app, url } = await startTestApplication({
    database: { url: database.url },
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      EngineModule,
      ShelfToolsModule.register({
        imports: [EngineModule],
        fontsFolder: "",
        examplesFolder: EXAMPLES,
      }),
    ],
    overrides: shelfToolStandIns(chat, tabs, internet, session, undefined, keptFiles),
    moduleOverrides: [
      { module: EngineModule, useModule: ScriptedEngineModule.register(new ScriptedEngine([])) },
    ],
  }));
}, 60_000);

afterAll(async () => {
  await app.close();
  await database.drop();
});

function call(tool: string, input: unknown, sessionId = "cto-session"): Promise<OfficeToolResult> {
  const { input: schema, run } = app
    .get(OfficeToolRegistry, { strict: false })
    .named([tool], RUN_EVERY_CALL)[0]!;
  return run(schema.parse(input) as never, { sessionId } as never);
}

function send(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

/** Makes the guide's example by the Office tool; answers its id. */
async function made(name: string): Promise<string> {
  const { text, isError } = await call("create_shelf_tool", {
    name,
    whatItDoes: "Splits a bill.",
    icon: "receipt",
    colour: "teal",
    files: GUIDE_EXAMPLE,
  });
  expect({ text, isError }).toMatchObject({ isError: false });
  return /id ([0-9a-f-]{36})/.exec(text)![1]!;
}

async function read(toolId: string): Promise<ShelfTool> {
  return shelfToolSchema.parse(await (await send("GET", `/shelf-tools/${toolId}`)).json());
}

async function opened(toolId: string): Promise<ShelfToolPagePass> {
  const response = await send("POST", `/shelf-tools/${toolId}/page-passes`, LOOK);
  return shelfToolPagePassSchema.parse(await response.json());
}

/** A request with a Host and an Origin of its own, which `fetch` doesn't let a test set. */
function raw(
  path: string,
  { method = "GET", headers = {} }: { method?: string; headers?: Record<string, string> } = {},
): Promise<{ status: number; headers: IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const { hostname, port } = new URL(url);
    httpRequest({ hostname, port, path, method, headers }, (response) => {
      let text = "";
      response.setEncoding("utf8");
      response.on("data", (part: string) => (text += part));
      response.on("end", () =>
        resolve({ status: response.statusCode ?? 0, headers: response.headers, text }),
      );
    })
      .on("error", reject)
      .end();
  });
}

async function statusAt({ address }: ShelfToolPagePass): Promise<number> {
  return (await raw(address)).status;
}

describe("the Tool shelf's routes and Office tools", { timeout: 30_000 }, () => {
  it("lets a person give a tool of another's access, named on its row and in its record", async () => {
    const { text } = await call("create_shelf_tool", {
      name: "Radar",
      whatItDoes: "Reads Tasks.",
      icon: "receipt",
      colour: "teal",
      files: [
        {
          path: "tool.json",
          text: JSON.stringify({
            format: 1,
            page: "index.html",
            sites: { "api.example.com": "Prices." },
            access: { "read-tasks": "To count them.", "read-installed-app-status": "Health." },
          }),
        },
        { path: "index.html", text: "<p>Radar</p>" },
      ],
    });
    const toolId = /id ([0-9a-f-]{36})/.exec(text)![1]!;
    const tasks = { key: "read-tasks", setting: "allowed", projects: ["shown"] };
    const give = (input: object, sessionId = "planner-session") =>
      call("give_shelf_tool_access", { toolId, version: 1, rows: [tasks], ...input }, sessionId);

    expect((await give({}, "cto-session")).text).toContain("You made version 1");
    expect((await give({}, UNASKED_SESSION)).text).toContain("only when a user asks you to");
    const status = { key: "read-installed-app-status", setting: "allowed" };
    const unknown = await give({
      rows: [
        { ...tasks, projects: ["gone"] },
        { ...status, installedApps: [PAGE] },
      ],
    });
    expect(unknown).toMatchObject({ isError: true });
    expect(unknown.text).toContain("no Project gone");
    expect(unknown.text).toContain(`no Installed app ${PAGE}`);
    expect(await read(toolId)).toMatchObject({ versionInUse: null });

    expect(await give({ sites: ["api.example.com"] })).toEqual({
      isError: false,
      text: "Version 1 is in use. The access it has now: read-tasks is allowed in 1 Project. The internet sites it may reach: api.example.com alone.",
    });
    const byPlanner = { roleKey: "planner", user: "Ann Lee" };
    const given = await read(toolId);
    expect(given.access.map(({ key, setting, givenBy }) => [key, setting, givenBy])).toEqual([
      ["read-tasks", "allowed", { ...byPlanner, at: expect.any(String) }],
      ["read-installed-app-status", "off", null],
    ]);
    const { entries } = shelfToolRecordSchema.parse(
      await (await send("GET", `/shelf-tools/${toolId}/record`)).json(),
    );
    expect(entries).toMatchObject([{ kind: "access", givenBy: byPlanner, allowedVersion: true }]);

    const next = { toolId, madeFrom: 1, changed: "Said more." };
    const write = [{ path: "index.html", text: "<p>Radar, more</p>" }];
    await call("change_shelf_tool", { ...next, write }, "planner-session");
    const { versionInUse, waitingVersion, versions } = await read(toolId);
    expect({ versionInUse, waitingVersion }).toEqual({ versionInUse: 1, waitingVersion: 2 });
    expect(versions[0]?.givenByItsMakers).toEqual({
      access: ["read-tasks"],
      sites: ["api.example.com"],
    });
  });

  it("shows a tool an Agent made and changed, with its versions, files and cards", async () => {
    const toolId = await made("Tip splitter");

    const changed = await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Rounds up.",
      edit: [{ path: "split.js", edits: [{ oldText: "toFixed(2)", newText: "toFixed(1)" }] }],
    });

    expect(changed).toMatchObject({ isError: false });
    const tool = await read(toolId);
    expect(tool).toMatchObject({ name: "Tip splitter", state: "on", versionInUse: 2 });
    expect(tool.versions[0]).toMatchObject({
      number: 2,
      changed: "Rounds up.",
      filesChanged: 1,
      madeFrom: 1,
      madeBy: "the person in the Role cto, asked by Ann Lee",
      thread: { roleKey: "cto", threadId: CTO_CHAT },
    });
    expect(chat.cards.filter((card) => card.toolId === toolId)).toEqual([
      { toolId, toolName: "Tip splitter", version: 1 },
      { toolId, toolName: "Tip splitter", version: 2 },
    ]);
    const files = await send("GET", `/shelf-tools/${toolId}/versions/2/files`);
    expect(shelfToolFileListSchema.parse(await files.json()).files.map(({ path }) => path)).toEqual(
      ["index.html", "main.js", "split.js", "tool.json"],
    );
    const file = await send("GET", `/shelf-tools/${toolId}/versions/1/file?path=split.js`);
    expect(shelfToolFileSchema.parse(await file.json()).text).toContain("toFixed(2)");
    expect((await call("read_shelf_tool", { toolId })).text).toContain("- split.js (");
    expect((await call("read_shelf_tool_file", { toolId, path: "split.js" })).text).toContain(
      "toFixed(1)",
    );
    const guide = (await call("read_shelf_tool_guide", {})).text;
    expect(guide).toContain("--accent");
    expect(guide).toContain("{ id, name, mark, repositoryAddress }");
    expect(guide).toContain('task.done ("read-tasks")');
    expect(guide).toContain("request.answered (needs none)");
    expect(guide).toContain("After 7 days without an answer");
  });

  it("goes back to an earlier version, renames, removes, restores and deletes for good", async () => {
    const toolId = await made("Bins");
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Notes.",
      write: [{ path: "notes.txt", text: "x" }],
    });

    await send("PUT", `/shelf-tools/${toolId}/version-in-use`, { version: 1 });
    await send("PUT", `/shelf-tools/${toolId}/details`, { name: "Bin days" });

    expect(await read(toolId)).toMatchObject({
      name: "Bin days",
      versionInUse: 1,
      versions: [{ number: 2 }, { number: 1 }],
    });
    expect((await send("DELETE", `/shelf-tools/${toolId}`)).status).toBe(204);
    expect((await send("GET", `/shelf-tools/${toolId}`)).status).toBe(404);
    const removed = await (await send("GET", "/removed-shelf-tools")).json();
    expect(removedShelfToolListSchema.parse(removed).tools.map(({ id }) => id)).toEqual([toolId]);
    expect(await call("restore_shelf_tool", { toolId })).toMatchObject({ isError: false });
    const list = shelfToolListSchema.parse(await (await send("GET", "/shelf-tools")).json());
    expect(list.tools.map(({ id }) => id)).toContain(toolId);
    await send("DELETE", `/shelf-tools/${toolId}`);
    tabs.operated = true;
    const refused = await send("DELETE", `/removed-shelf-tools/${toolId}`);
    tabs.operated = false;
    expect(refused.status).toBe(422);
    expect((await send("DELETE", `/removed-shelf-tools/${toolId}`)).status).toBe(204);
    expect((await send("POST", `/removed-shelf-tools/${toolId}/restore`)).status).toBe(404);
  });

  it("adds an example as a tool of the user's own, listed again once that is removed", async () => {
    const listed = async () =>
      shelfToolListSchema
        .parse(await (await send("GET", "/shelf-tools")).json())
        .examples.map(({ key }) => key);
    const add = "/example-shelf-tools/project-release-radar/add";
    expect(await listed()).toEqual(["app-watch", "morning-report", "project-release-radar"]);

    const added = await send("POST", add);

    expect(added.status).toBe(200);
    const tool = shelfToolSchema.parse(await added.json());
    expect(tool).toMatchObject({ name: "Release radar", versionInUse: null, waitingVersion: 1 });
    expect(tool.versions[0]).toMatchObject({ madeBy: "Ann Lee", thread: null, waitsFor: [] });
    expect(await listed()).toEqual(["app-watch", "morning-report"]);
    expect((await send("POST", add)).status).toBe(422);

    await send("DELETE", `/shelf-tools/${tool.id}`);
    expect((await call("list_shelf_tools", {})).text).toContain("key project-release-radar");
    expect(
      await call("add_example_shelf_tool", { example: "project-release-radar" }),
    ).toMatchObject({
      isError: false,
    });
    expect(chat.cards.at(-1)).toMatchObject({ toolName: "Release radar", version: 1 });
  });

  it("answers every problem at once, and makes nothing for a session nobody keeps", async () => {
    const toolId = await made("Refusals");

    const refused = await send("PUT", `/shelf-tools/${toolId}/details`, {
      name: "",
      whatItDoes: "",
    });

    expect(refused.status).toBe(422);
    expect(((await refused.json()) as { reasons: string[] }).reasons).toHaveLength(2);
    expect(await call("switch_off_shelf_tool", { toolId }, "nobodys-session")).toEqual({
      text: "- The Office doesn't know whose session this is.",
      isError: true,
    });
  });

  it("is switched on by the user alone, and not from a tab an Agent operates", async () => {
    const toolId = await made("Switch");
    await call("switch_off_shelf_tool", { toolId });
    tabs.operated = true;
    const refused = await send("POST", `/shelf-tools/${toolId}/switch-on`);
    tabs.operated = false;

    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ message: "Stop sharing this tab first." });
    expect((await send("POST", `/shelf-tools/${toolId}/page-passes`, LOOK)).status).toBe(422);
    expect((await send("POST", `/shelf-tools/${toolId}/switch-on`)).status).toBe(200);
    expect(await read(toolId)).toMatchObject({ state: "on", switchedOff: null });
  });

  it("has its background part started again by the user alone, and not from a shared tab", async () => {
    const toolId = await made("Stopped");
    await app.get(ShelfTools).stopBackground(toolId, "failing");
    const startAgain = `/shelf-tools/${toolId}/background/start-again`;
    tabs.operated = true;
    expect((await send("POST", startAgain)).status).toBe(422);
    tabs.operated = false;
    expect((await app.get(ShelfTools).get(toolId)).backgroundStopped).not.toBeNull();

    expect((await send("POST", startAgain)).status).toBe(200);
    expect((await app.get(ShelfTools).get(toolId)).backgroundStopped).toBeNull();
  });
});

/** What an open page's call of a tool answers, made of version 1 unless told. */
async function calledByPage(
  toolId: string,
  toolsCall: unknown,
  version = 1,
): Promise<ShelfToolCallResponse> {
  const response = await send("POST", `/shelf-tools/${toolId}/calls`, {
    version,
    page: PAGE,
    call: toolsCall,
  });
  expect(response.status).toBe(200);
  return shelfToolCallResponseSchema.parse(await response.json());
}

const ACCESS = { version: 2, key: "reach-home-network", setting: "allowed" };

function cursor(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("a tool's calls and data over HTTP", { timeout: 30_000 }, () => {
  it("answers a call or says why not, whatever the tool sent", async () => {
    const [mine, others] = [await made("Mine"), await made("Others")];

    expect(await calledByPage(mine, { call: "data.set", name: "bins", value: [1] })).toEqual({
      answer: { saved: true },
    });
    expect(await calledByPage(mine, { call: "data.get", name: "bins" })).toMatchObject({
      answer: { value: [1] },
    });
    expect(await calledByPage(others, { call: "data.get", name: "bins" })).toEqual({
      answer: { revision: 0 },
    });
    // Naming another tool is no part of any call.
    for (const wrong of [
      { call: "data.get", name: "bins", toolId: mine },
      { call: "data.drop" },
      "data.get",
      null,
    ]) {
      expect(await calledByPage(others, wrong)).toMatchObject({ refusal: { code: "wrong-call" } });
    }
  });

  it("sends a request's body and answers the address's, in base64", async () => {
    const toolId = await made("Requests");
    const body = Buffer.from([0, 255, 10]).toString("base64");

    const { answer } = (await calledByPage(toolId, {
      call: "fetch",
      address: "https://example.com/",
      method: "POST",
      body,
    })) as { answer: { status: number; body: string } };

    expect([...internet.sent.at(-1)!.request.body!]).toEqual([0, 255, 10]);
    expect(answer.status).toBe(200);
    expect(Buffer.from(answer.body, "base64").toString()).toBe("https://example.com/");
  });

  it("answers each read with the contract's fields and no other", async () => {
    const reading = ["read-projects", "read-tasks", "read-initiatives", "read-ideas", "read-stats"];
    const toolId = await made("Overview");
    const access = Object.fromEntries(reading.map((key) => [key, "To show it."]));
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Reads The Office.",
      write: [
        { path: "tool.json", text: JSON.stringify({ format: 1, page: "index.html", access }) },
      ],
    });
    const allowed = Object.fromEntries(reading.map((key) => [key, "allowed" as const]));
    await send("POST", `/shelf-tools/${toolId}/versions/2/use-reviewed`, {
      access: allowed,
      projects: pickedForAll(allowed),
    });

    const reads: Record<ShelfToolReadName, object> = {
      "read.projects": {},
      "read.tasks": { state: "ready" },
      "read.task": { id: RECORDS.shownTask },
      "read.initiatives": {},
      "read.roadmaps": {},
      "read.ideas": {},
      "read.stats": {},
      "read.stats-over-time": { split: "project" },
    };
    for (const [name, asked] of Object.entries(reads)) {
      const answered = await calledByPage(toolId, { call: name, ...asked }, 2);
      if (!("answer" in answered)) throw new Error(`${name}: ${JSON.stringify(answered)}`);
      // Parsing drops what the contract doesn't name, so an equal answer held nothing more.
      const parsed = shelfToolReadAnswerSchemas[name as ShelfToolReadName].parse(answered.answer);
      expect(parsed).toEqual(answered.answer);
      expect(JSON.stringify(answered.answer)).not.toMatch(/never read|hunter2/);
    }
  });

  it("refuses a page of Tasks no answer named", async () => {
    const toolId = await made("Pages");
    const id = RECORDS.shownTask;
    for (const after of [
      "nonsense",
      cursor({ at: "yesterday", id }),
      cursor({ at: "2026-12-01T10:00:00.000Z", id: "no-id" }),
      cursor({ at: "0000-01-01T00:00:00.000Z", id }),
    ]) {
      expect(await calledByPage(toolId, { call: "read.tasks", after })).toMatchObject({
        refusal: { code: "wrong-call" },
      });
    }
  });

  it("downloads the data and its copies, clears it and brings a copy back", async () => {
    const toolId = await made("Bin days");
    await calledByPage(toolId, { call: "data.set", name: "bins", value: "glass" });
    const saved = async () =>
      shelfToolDataSchema.parse(await (await send("GET", `/shelf-tools/${toolId}/data`)).json());

    const download = await send("GET", `/shelf-tools/${toolId}/data/values`);
    expect(download.headers.get("content-disposition")).toMatch(/^attachment;.*Bin days data/);
    expect(await download.json()).toEqual({ bins: "glass" });

    expect((await send("DELETE", `/shelf-tools/${toolId}/data`)).status).toBe(204);
    const { values, copies } = await saved();
    expect([values, copies.length]).toEqual([0, 1]);
    const copy = `/shelf-tools/${toolId}/data/copies/${copies[0]!.id}`;
    expect(await (await send("GET", `${copy}/values`)).json()).toEqual({ bins: "glass" });
    expect((await send("POST", `${copy}/bring-back`)).status).toBe(204);
    expect((await saved()).values).toBe(1);
  });

  it("asks the user first, makes the Task on their word, and shows it in the record", async () => {
    const toolId = await made("Radar");
    const declaration = {
      format: 1,
      page: "index.html",
      access: { "create-tasks": "To plan an update." },
    };
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Asks.",
      write: [{ path: "tool.json", text: JSON.stringify(declaration) }],
    });
    const tool = `/shelf-tools/${toolId}`;
    const access = { "create-tasks": "asked" } as const;
    const projects = pickedForAll(access);
    await send("POST", `${tool}/versions/2/use-reviewed`, { access, projects });
    const task = { call: "create.task", title: "Update Vite", project: "shown" };

    const asked = await calledByPage(toolId, task, 2);
    if (!("asked" in asked)) throw new Error("It wasn't asked first.");
    expect(asked.asked.content).toEqual({
      record: "task",
      title: "Update Vite",
      description: "",
      projectId: "shown",
      priority: "normal",
      kind: "feature",
      tags: [],
    });
    const answering = `${tool}/creates/${asked.asked.id}/answer`;
    tabs.operated = true;
    const shared = await send("POST", answering, { create: true });
    tabs.operated = false;
    expect(shared.status).toBe(422);
    const answered = shelfToolCallOutcomeSchema.parse(
      await (await send("POST", answering, { create: true })).json(),
    );
    const recordId = (answered as { answer: { id: string } }).answer.id;

    const record = shelfToolRecordSchema.parse(await (await send("GET", `${tool}/record`)).json());
    expect(record).toMatchObject({
      entries: [
        { kind: "create", record: "task", title: "Update Vite", state: "created", recordId },
        { kind: "access", givenBy: { roleKey: null }, allowedVersion: true },
      ],
      next: null,
    });
    expect((await send("GET", `/shelf-tools/${PAGE}/record`)).status).toBe(404);

    const forAgents = await call("read_shelf_tool_record", { toolId });
    expect(forAgents.isError).toBe(false);
    expect(forAgents.text).toMatch(
      new RegExp(`version 2, .*the Task "Update Vite" was created, id ${recordId}, allowed by `),
    );
    expect(await call("read_shelf_tool_record", { toolId: PAGE })).toMatchObject({ isError: true });
  });

  it("asks the user before a person, and shows the question and the day's tokens", async () => {
    const toolId = await made("Morning report");
    const declaration = {
      format: 1,
      page: "index.html",
      access: { "ask-people": "To sum up the day." },
      sites: {},
    };
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Asks.",
      write: [{ path: "tool.json", text: JSON.stringify(declaration) }],
    });
    const tool = `/shelf-tools/${toolId}`;
    const access = { "ask-people": "asked" } as const;
    const given = { access, people: { "ask-people": ["cto"] }, tokenLimit: 20_000 };
    expect((await send("POST", `${tool}/versions/2/use-reviewed`, given)).status).toBeLessThan(300);
    const ask = { call: "ask", person: "cto", question: "How was the day?", material: "A log." };

    const asked = await calledByPage(toolId, ask, 2);
    if (!("asked" in asked)) throw new Error("It wasn't asked first.");
    expect(asked.asked.content).toEqual({
      record: "question",
      person: { roleKey: "cto", name: "Andy" },
      question: "How was the day?",
      material: "A log.",
    });
    const answering = `${tool}/questions/${asked.asked.id}/answer`;
    tabs.operated = true;
    const shared = await send("POST", answering, { ask: true });
    tabs.operated = false;
    expect(shared.status).toBe(422);
    const answered = await (await send("POST", answering, { ask: true })).json();
    expect(shelfToolCallOutcomeSchema.parse(answered)).toEqual({ answer: { id: asked.asked.id } });

    const record = shelfToolRecordSchema.parse(await (await send("GET", `${tool}/record`)).json());
    expect(record.entries).toMatchObject([
      { kind: "question", id: asked.asked.id, state: "answering", person: { name: "Andy" } },
      { kind: "access", givenBy: { roleKey: null }, allowedVersion: true },
    ]);
    const today = await (await send("GET", `${tool}/tokens-today`)).json();
    expect(shelfToolTokensTodaySchema.parse(today)).toMatchObject({ used: 0, usedBy: [] });
    expect((await send("GET", `/shelf-tools/${PAGE}/tokens-today`)).status).toBe(404);

    const { id } = await app
      .get(ToolQuestions, { strict: false })
      .ask(
        { toolId, version: 2, openedBy: null, causes: [] },
        { person: "cto", question: "And now?", material: "" },
      );
    const waiting = await (await send("GET", `${tool}/requests`)).json();
    expect(shelfToolRequestListSchema.parse(waiting).requests).toMatchObject([
      { id, content: { record: "question", question: "And now?" } },
    ]);
  });

  it("keeps the data and the access from a tab an Agent operates", async () => {
    const toolId = await made("Shared");
    const declaration = {
      format: 1,
      page: "index.html",
      access: { "reach-home-network": "To read the meter." },
    };
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Asks.",
      write: [{ path: "tool.json", text: JSON.stringify(declaration) }],
    });
    const tool = `/shelf-tools/${toolId}`;
    const copy = `${tool}/data/copies/${PAGE}`;

    tabs.operated = true;
    const refused = await Promise.all([
      send("PUT", `${tool}/access`, ACCESS),
      send("PUT", `${tool}/projects`, { keys: ["read-tasks"], ...EVERYWHERE }),
      send("GET", `${tool}/data/values`),
      send("GET", `${copy}/values`),
      send("POST", `${copy}/bring-back`),
      send("DELETE", `${tool}/data`),
      send("POST", `${tool}/versions/2/use-reviewed`, {}),
    ]);
    const sentBefore = internet.sent.length;
    const calls = [
      await calledByPage(toolId, { call: "data.list" }, 2),
      await calledByPage(toolId, { call: "fetch", address: "http://192.168.1.4/" }, 2),
    ];
    const takenBack = await send("DELETE", `${tool}/access/reach-home-network`);
    tabs.operated = false;

    expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 422));
    expect(calls).toEqual(
      calls.map(() => ({
        refusal: { code: "not-allowed", message: "Stop sharing this tab first." },
      })),
    );
    expect(internet.sent).toHaveLength(sentBefore);
    expect(takenBack.status).toBe(200);
    expect(await read(toolId)).toMatchObject({
      waitingVersion: 2,
      versions: [{ waitsFor: [{ kind: "maker-lacks", lacks: ["reach-home-network"] }] }, {}],
    });
    await send("POST", `${tool}/versions/2/use-reviewed`, {});
    await send("PUT", `${tool}/access`, ACCESS);
    expect(await read(toolId)).toMatchObject({ access: [{ setting: "allowed" }] });
    expect((await call("read_shelf_tool", { toolId })).text).toContain(
      "reach-home-network is allowed",
    );
  });
});

describe("a tool's Installed apps over HTTP", { timeout: 30_000 }, () => {
  it("are picked by the user alone, never from a shared tab, and an app names its tools", async () => {
    const toolId = await made("App watch");
    const key = "read-installed-app-status";
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Reads the apps.",
      write: [
        {
          path: "tool.json",
          text: JSON.stringify({
            format: 1,
            page: "index.html",
            access: { [key]: "To show the version." },
            sites: {},
          }),
        },
      ],
    });
    await send("POST", `/shelf-tools/${toolId}/versions/2/use-reviewed`, {
      access: { [key]: "allowed" },
    });
    const pick = (row: string) =>
      send("PUT", `/shelf-tools/${toolId}/installed-apps`, {
        key: row,
        installedApps: [INSTALLED_APPS.open],
      });
    const toolsReading = async (appId: string) =>
      shelfToolsReadingAppSchema.parse(
        await (await send("GET", `/installed-apps/${appId}/shelf-tools`)).json(),
      ).tools;
    expect(await read(toolId)).toMatchObject({ access: [{ key, installedApps: [] }] });

    tabs.operated = true;
    const shared = await pick(key);
    tabs.operated = false;
    expect([shared.status, (await pick("read-installed-app-logs")).status]).toEqual([422, 422]);
    expect(await toolsReading(INSTALLED_APPS.open)).toEqual([]);

    expect((await pick(key)).status).toBe(200);
    expect(await read(toolId)).toMatchObject({
      access: [{ installedApps: [INSTALLED_APPS.open] }],
    });
    expect(await toolsReading(INSTALLED_APPS.open)).toMatchObject([
      { id: toolId, name: "App watch", state: "on", status: true, logs: false },
    ]);
    expect(await toolsReading(INSTALLED_APPS.closed)).toEqual([]);
  });
});

describe("a tool's people and tokens over HTTP", { timeout: 30_000 }, () => {
  it("are set by the user alone, never from a shared tab", async () => {
    const toolId = await made("Morning report");
    const tool = `/shelf-tools/${toolId}`;
    const key = "ask-people";
    const access = { [key]: "To sum up the day." };
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Asks people.",
      write: [
        {
          path: "tool.json",
          text: JSON.stringify({ format: 1, page: "index.html", access, sites: {} }),
        },
      ],
    });
    expect(await read(toolId)).toMatchObject({ waitingVersion: 2, tokenLimit: null });
    await send("POST", `${tool}/versions/2/use-reviewed`, {});
    const give = (tokenLimit?: number) =>
      send("PUT", `${tool}/access`, { version: 2, key, setting: "asked", tokenLimit });
    expect([(await give()).status, (await give(9_999)).status]).toEqual([422, 400]);
    expect((await give(20_000)).status).toBe(200);
    expect(await read(toolId)).toMatchObject({
      tokenLimit: 20_000,
      access: [{ key, setting: "asked", people: [], installedApps: null }],
    });

    const { people } = shelfToolPeopleSchema.parse(
      await (await send("GET", "/shelf-tools-people")).json(),
    );
    expect(people).toEqual([
      { roleKey: "cto", name: "Andy" },
      { roleKey: "developer", name: "Jim" },
    ]);
    const pick = () => send("PUT", `${tool}/people`, { key, people: ["cto"] });
    const limit = () => send("PUT", `${tool}/token-limit`, { tokenLimit: 30_000 });
    tabs.operated = true;
    const shared = [(await pick()).status, (await limit()).status];
    tabs.operated = false;
    expect(shared).toEqual([422, 422]);
    expect([(await pick()).status, (await limit()).status]).toEqual([200, 200]);
    expect(await read(toolId)).toMatchObject({
      tokenLimit: 30_000,
      access: [{ people: ["cto"] }],
    });
  });
});

describe("a tool's secrets over HTTP", { timeout: 30_000 }, () => {
  it("are typed and removed by a user, their value never answered, and refused from a shared tab", async () => {
    const toolId = await made("Meter");
    const site = "http://192.168.1.20:8123";
    const declaration = {
      format: 1,
      page: "index.html",
      sites: {},
      access: { "reach-home-network": "To ask the meter." },
      secrets: { Meter: { site, header: "X-Key", why: "To read the meter." } },
    };
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Names a secret.",
      write: [{ path: "tool.json", text: JSON.stringify(declaration) }],
    });
    await send("POST", `/shelf-tools/${toolId}/versions/2/use-reviewed`, {});
    const named = { name: "Meter", site, reason: "To read the meter.", sentInTheOpen: true };
    expect(await read(toolId)).toMatchObject({
      secrets: [{ ...named, set: null }],
      versions: [{ secrets: [{ ...named, set: false }] }, { secrets: [] }],
    });

    const path = `/shelf-tools/${toolId}/secrets`;
    const body = { version: 2, name: "Meter", value: "k3y-of-the-meter" };
    tabs.operated = true;
    expect((await send("PUT", path, body)).status).toBe(422);
    tabs.operated = false;
    const put = await send("PUT", path, body);
    expect(put.status).toBe(200);
    const answered = await put.text();
    expect(answered).not.toContain(body.value);
    expect(shelfToolSchema.parse(JSON.parse(answered)).secrets).toMatchObject([
      { ...named, set: { by: expect.any(String) } },
    ]);

    // The next version sends it in another header, so its review says that the user types it again.
    declaration.secrets.Meter.header = "X-Other";
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 2,
      changed: "Sends it in another header.",
      write: [{ path: "tool.json", text: JSON.stringify(declaration) }],
    });
    expect((await read(toolId)).versions.map(({ secrets }) => secrets[0]?.set)).toEqual([
      false,
      true,
      undefined,
    ]);

    const removed = await send("DELETE", `${path}?name=Meter`);
    expect(shelfToolSchema.parse(await removed.json()).secrets).toEqual([{ ...named, set: null }]);
  });
});

describe("a tool's sites over HTTP", { timeout: 30_000 }, () => {
  it("are allowed for the version in use, never from a shared tab", async () => {
    const toolId = await made("Sites");
    const sites = { "a.example": "To read.", "b.example": "To read more." };
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Names its sites.",
      write: [
        { path: "tool.json", text: JSON.stringify({ format: 1, page: "index.html", sites }) },
      ],
    });
    const put = (body: object) => send("PUT", `/shelf-tools/${toolId}/sites`, body);
    const allowed = async () =>
      (await read(toolId)).sites!.filter((each) => each.allowed).map(({ site }) => site);
    expect(await allowed()).toEqual(["a.example", "b.example"]);

    tabs.operated = true;
    const shared = await put({ version: 2, site: "a.example", allowed: false });
    tabs.operated = false;
    const stale = await put({ version: 1, site: "a.example", allowed: false });

    expect([shared.status, stale.status]).toEqual([422, 422]);
    expect(await allowed()).toEqual(["a.example", "b.example"]);
    const changed = await put({ version: 2, site: "a.example", allowed: false });
    expect(changed.status).toBe(200);
    expect(shelfToolSchema.parse(await changed.json()).sites).toMatchObject([
      { site: "a.example", allowed: false },
      { site: "b.example", allowed: true },
    ]);
    expect((await put({ version: 2, sites: null })).status).toBe(422);
    // The other stays Off, whatever the page that sends this one still shows of it.
    await put({ version: 2, site: "b.example", allowed: false });
    await put({ version: 2, site: "b.example", allowed: true });
    expect(await allowed()).toEqual(["b.example"]);
  });

  it("lists the last 7 days' refusals, of the page and the background together", async () => {
    const toolId = await made("Refused");
    const ask = async (site: string) => {
      internet.refusal = new SiteNotNamed(site);
      const outcome = await calledByPage(toolId, { call: "fetch", address: `https://${site}/` });
      internet.refusal = undefined;
      expect(outcome).toMatchObject({ refusal: { code: "site-not-named" } });
    };
    await ask("page.example");
    await ask("both.example");
    const now = app.get<ManualSchedule>(Schedule, { strict: false }).now().getTime();
    const run = (daysAgo: number, requests: RequestCount[]) =>
      app
        .get<Database>(DATABASE, { strict: false })
        .insert(shelfToolRuns)
        .values({
          id: crypto.randomUUID(),
          toolId,
          version: 1,
          state: "done",
          startedAt: new Date(now - daysAgo * DAY_MS),
          events: [],
          requests,
        });
    const counted = { bytes: 0, requests: 3 };
    await run(6, [
      { ...counted, site: "both.example", failed: 3, refused: 3 },
      { ...counted, site: "failed.example", failed: 3 },
      { ...counted, site: "run.example", failed: 2, refused: 2 },
    ]);
    await run(8, [{ ...counted, site: "old.example", failed: 1, refused: 1 }]);

    const response = await send("GET", `/shelf-tools/${toolId}/refused-sites`);

    expect(shelfToolRefusedSitesSchema.parse(await response.json()).sites).toEqual([
      { site: "both.example", times: 4 },
      { site: "run.example", times: 2 },
      { site: "page.example", times: 1 },
    ]);
  });
});

function inBase64(text: string): string {
  return Buffer.from(text).toString("base64");
}

async function keepingFiles(name: string): Promise<string> {
  const toolId = await made(name);
  const setting = "read-and-write";
  const access = { "own-folder": { setting, why: "To keep reports." } };
  const declaration = { format: 1, page: "index.html", access, sites: {} };
  const changed = await call("change_shelf_tool", {
    toolId,
    madeFrom: 1,
    changed: "Keeps files.",
    write: [{ path: "tool.json", text: JSON.stringify(declaration) }],
  });
  expect(changed).toMatchObject({ isError: false });
  const reviewed = await send("POST", `/shelf-tools/${toolId}/versions/2/use-reviewed`, {
    access: { "own-folder": setting },
  });
  expect(await reviewed.json()).toMatchObject({ versionInUse: 2 });
  return toolId;
}

describe("a tool's files over HTTP", { timeout: 30_000 }, () => {
  const SETTING = "/shelf-tools-folder";

  async function overview() {
    return shelfToolsFolderSchema.parse(await (await send("GET", SETTING)).json());
  }

  it("are kept in the folder the user chose, shown, opened and in the record", async () => {
    expect(await overview()).toEqual({ folder: null, tools: [], move: null, leftovers: [] });
    const toolId = await keepingFiles("Reports");
    const tool = `/shelf-tools/${toolId}`;
    expect((await send("PUT", SETTING, NAS_TOOLS)).status).toBe(200);

    const write = { call: "files.write", path: "a/b.txt", content: inBase64("Hi") };
    const written = await calledByPage(toolId, write, 2);
    const { changeTag } = (written as { answer: { changeTag: string } }).answer;
    expect(await calledByPage(toolId, { call: "files.read", path: "a/b.txt" }, 2)).toEqual({
      answer: { bytes: inBase64("Hi"), size: 2, changeTag },
    });
    const card = async () =>
      shelfToolFilesSchema.parse(await (await send("GET", `${tool}/files`)).json());
    expect(await card()).toMatchObject({
      folder: { filesSpaceId: NAS, path: "tools/Reports", files: 1, bytes: 2 },
      trouble: null,
    });
    const toOpen = async (path: string) => {
      const response = await send("GET", `${tool}/files/entry?path=${encodeURIComponent(path)}`);
      return shelfToolFileToOpenSchema.parse(await response.json());
    };
    expect(await toOpen("a/b.txt")).toMatchObject({ filesSpaceId: NAS });
    expect(await toOpen("no.txt")).toMatchObject({ refusal: { code: "changed-since" } });
    expect(await toOpen("../b.txt")).toMatchObject({ refusal: { code: "wrong-call" } });

    const gone = { call: "files.delete", path: "a/b.txt", changeTag };
    expect(await calledByPage(toolId, gone, 2)).toEqual({ answer: null });
    const record = shelfToolRecordSchema.parse(await (await send("GET", `${tool}/record`)).json());
    expect(record.entries).toMatchObject([
      { kind: "files", version: 2, files: { written: 1, moved: 0, deleted: 1 } },
      { kind: "access", givenBy: { roleKey: null }, allowedVersion: true },
    ]);
    const marks = await (await send("GET", `${SETTING}/marks`)).json();
    expect(shelfToolFolderMarksSchema.parse(marks)).toMatchObject({
      toolsFolder: NAS_TOOLS,
      tools: [{ toolId, name: "Reports", filesSpaceId: NAS }],
    });

    expect((await send("POST", `${tool}/folder`)).status).toBe(422);
    keptFiles.folders.clear();
    expect(await card()).toMatchObject({ trouble: { kind: "gone" } });
    const anew = await send("POST", `${tool}/folder`);
    expect(shelfToolFilesSchema.parse(await anew.json())).toMatchObject({ trouble: null });
  });

  it("move to another tools' folder on the user's word alone, never from a shared tab", async () => {
    await keepingFiles("Moved");
    await vi.waitFor(() => expect(keptFiles.names()).toContain("tools/Moved"));
    const toolId = (await overview()).tools[0]!.toolId;
    tabs.operated = true;
    const refused = await Promise.all([
      send("PUT", SETTING, CLOUD_TOOLS),
      send("POST", `${SETTING}/move-the-rest`),
      send("POST", `${SETTING}/cancel-move`),
      send("POST", `${SETTING}/leftovers/${PAGE}/remove`),
      send("POST", `/shelf-tools/${toolId}/folder`),
    ]);
    tabs.operated = false;
    expect(refused.map(({ status }) => status)).toEqual([422, 422, 422, 422, 422]);
    keptFiles.fail(NAS, "No route to host");
    const unreachable = await send("PUT", SETTING, CLOUD_TOOLS);
    expect([unreachable.status, await unreachable.json()]).toMatchObject([
      422,
      { reasons: ["NAS: No route to host"] },
    ]);
    keptFiles.fail(NAS, null);
    expect((await overview()).folder).toMatchObject(NAS_TOOLS);

    const chosen = await send("PUT", SETTING, CLOUD_TOOLS);
    expect(shelfToolsFolderSchema.parse(await chosen.json()).folder).toMatchObject(CLOUD_TOOLS);
    await vi.waitFor(async () => {
      const { tools, move } = await overview();
      expect(move).toBeNull();
      expect(tools.every(({ folder }) => folder.filesSpaceName === "Cloud")).toBe(true);
    });
    const same = ["move-the-rest", "cancel-move", `leftovers/${PAGE}/remove`];
    for (const path of same) expect((await send("POST", `${SETTING}/${path}`)).status).toBe(200);
  });
});

describe("a file from an address", { timeout: 30_000 }, () => {
  const address = "https://example.com/library.js";
  const adding = (toolId: string, given: object = {}) =>
    call("add_shelf_tool_file_from_address", {
      toolId,
      madeFrom: 1,
      changed: "Adds the library.",
      path: "libraries/library.txt",
      address,
      ...given,
    });

  it("is fetched from the internet alone, and makes the tool's next version", async () => {
    const toolId = await made("Charts");

    expect(await adding(toolId)).toMatchObject({ isError: false });

    expect(internet.sent.at(-1)).toMatchObject({
      request: { address, method: "GET" },
      rules: { homeNetwork: false, receivedBytes: 2 * 1024 * 1024 },
    });
    expect(await read(toolId)).toMatchObject({
      versionInUse: 2,
      versions: [{ filesChanged: 1 }, {}],
    });
    expect((await call("read_shelf_tool", { toolId })).text).toContain(`fetched from ${address}`);
  });

  it("is refused without Web, at The Office's own path, and when no file answers", async () => {
    const toolId = await made("No library");

    session.mayUseWeb = false;
    const withoutWeb = await adding(toolId);
    session.mayUseWeb = true;
    internet.status = 404;
    const notThere = await adding(toolId);
    internet.status = 200;

    expect(withoutWeb).toMatchObject({ isError: true, text: expect.stringContaining("Web") });
    expect(notThere).toMatchObject({ isError: true, text: expect.stringContaining("404") });
    expect(await adding(toolId, { path: "office.js" })).toMatchObject({ isError: true });
    expect(await read(toolId)).toMatchObject({ versionInUse: 1 });
  });
});

describe("a tool's page", { timeout: 30_000 }, () => {
  it("serves the version's files and The Office's own, each cut off from The Office", async () => {
    const { address, pass, version } = await opened(await made("Page"));
    const base = `/tool-pages/${pass}/`;
    expect([address, version]).toEqual([`${base}index.html`, 1]);

    const page = await raw(address);
    const passAddress = `${url}${base}`;

    expect(page.status).toBe(200);
    expect(page.headers).toMatchObject({
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `sandbox allow-scripts allow-forms allow-downloads; default-src 'none'; script-src ${passAddress} 'unsafe-inline'; style-src ${passAddress} 'unsafe-inline'; img-src ${passAddress} data: blob:; font-src ${passAddress} data:; media-src ${passAddress} data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'`,
      "access-control-allow-origin": "*",
      "referrer-policy": "no-referrer",
      "connection-allowlist": "(response-origin)",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    });
    expect((await raw(`${base}main.js`)).headers["content-type"]).toMatch("text/javascript");
    expect((await raw(`${base}office.js`)).text).toContain("globalThis.office");
    expect((await raw(`${base}office.css`)).text).toContain("--accent: rgb(1, 2, 3);");
    expect((await raw(`${base}office-fonts/Geist-Variable.woff2`)).text).toBe(
      "Geist-Variable.woff2",
    );
  });

  it("runs a held tool's script files alone, each without peer connections", async () => {
    const toolId = await made("Held");
    const declaration = { format: 1, page: "index.html", sites: { "a.example": "To read." } };
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Names its site.",
      write: [{ path: "tool.json", text: JSON.stringify(declaration) }],
    });
    const { address, pass } = await opened(toolId);
    const base = `/tool-pages/${pass}/`;

    const { headers } = await raw(address);

    expect(headers["content-security-policy"]).toContain(`script-src ${url}${base}; style-src`);
    expect(headers["connection-allowlist"]).toBe("(response-origin)");
    for (const script of ["main.js", "office.js"]) {
      expect((await raw(`${base}${script}`)).text.split("\n")[0]).toContain("RTCPeerConnection");
    }
  });

  it("lets a page of no origin read its files, and nothing of The Office's API", async () => {
    const { address } = await opened(await made("Origin"));
    const headers = { origin: "null" };

    expect((await raw(address, { headers })).status).toBe(200);
    expect((await raw("/api/shelf-tools", { headers })).status).toBe(403);
    expect((await raw(address, { method: "POST", headers })).status).toBe(403);
  });

  it("answers 404, as cut off, for what the pass doesn't open", async () => {
    const { pass } = await opened(await made("Missing"));

    for (const path of [`/tool-pages/${pass}/no.js`, "/tool-pages/no-pass/index.html"]) {
      const { status, headers } = await raw(path);
      expect(status).toBe(404);
      expect(headers["content-security-policy"]).toMatch(/^sandbox allow-scripts/);
    }
  });

  it("goes on with the version it was opened with", async () => {
    const toolId = await made("Stays");
    const { pass } = await opened(toolId);
    await call("change_shelf_tool", {
      toolId,
      madeFrom: 1,
      changed: "Rounds.",
      write: [{ path: "split.js", text: "export const split = () => 0;\n" }],
    });

    expect((await raw(`/tool-pages/${pass}/split.js`)).text).toContain("toFixed");
    expect(await opened(toolId)).toMatchObject({ version: 2 });
  });

  it("ends as the tool closes, is switched off or removed, and after a day", async () => {
    const toolId = await made("Ends");

    const closed = await opened(toolId);
    await send("DELETE", `/shelf-tools/${toolId}/page-passes/${closed.pass}`);
    expect(await statusAt(closed)).toBe(404);

    const switchedOff = await opened(toolId);
    await send("POST", `/shelf-tools/${toolId}/switch-off`);
    expect(await statusAt(switchedOff)).toBe(404);
    await send("POST", `/shelf-tools/${toolId}/switch-on`);

    const old = await opened(toolId);
    const schedule = app.get<ManualSchedule>(Schedule, { strict: false });
    await schedule.advanceBy(DAY_MS);
    expect(await statusAt(old)).toBe(404);

    const removed = await opened(toolId);
    await send("DELETE", `/shelf-tools/${toolId}`);
    expect(await statusAt(removed)).toBe(404);
  });
});
