import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_LOOK_COLOURS,
  removedShelfToolListSchema,
  shelfToolFileListSchema,
  shelfToolFileSchema,
  shelfToolListSchema,
  shelfToolPagePassSchema,
  shelfToolSchema,
  type ShelfTool,
  type ShelfToolPagePass,
} from "@the-office/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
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
import { GUIDE_EXAMPLE } from "../../domain/guide-example.js";
import { ShelfToolsModule } from "../../shelf-tools.module.js";
import { CTO_CHAT, CtosChat, shelfToolStandIns, SwitchedTabs } from "../../shelf-tools.fixtures.js";

const LOOK = {
  base: "dark",
  colours: Object.fromEntries(SHELF_TOOL_LOOK_COLOURS.map((name) => [name, "rgb(1, 2, 3)"])),
};
const DAY_MS = 24 * 60 * 60 * 1000;

const chat = new CtosChat();
const tabs = new SwitchedTabs();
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
      ShelfToolsModule.register({ imports: [EngineModule], fontsFolder: "" }),
    ],
    overrides: shelfToolStandIns(chat, tabs),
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
    expect((await call("read_shelf_tool_guide", {})).text).toContain("--accent");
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
