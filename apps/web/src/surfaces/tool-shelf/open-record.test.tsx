import type { ShelfToolCallResponse, ShelfToolOpenedRecord } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closePage, openPage, stubService, until } from "../../shell/page.fixtures.tsx";
import { frameOf, helloFrom, opensVersionOne, tabOf } from "./open-tool.fixtures.tsx";
import { TOOL, TOOL_ID } from "./tool-shelf.fixtures.ts";
import { ToolTab } from "./tool-tab.tsx";

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
  Reflect.deleteProperty(navigator, "userActivation");
  closePage();
  vi.restoreAllMocks();
});

const TOOL_PAGE = `/tools/${TOOL_ID}`;
const CALLS = `POST /api/shelf-tools/${TOOL_ID}/calls`;
const ID = "7c1f2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

/** Opens the tool and has it open `record`, `pressed` or not in the tool just before. */
async function openRecord(
  record: unknown,
  { pressed = true, response = { answer: null } as ShelfToolCallResponse } = {},
) {
  const sent = stubService({
    ...opensVersionOne,
    [CALLS]: () => ({ status: 200, body: response }),
  });
  Object.defineProperty(navigator, "userActivation", {
    value: { isActive: pressed },
    configurable: true,
  });
  const now = performance.now();
  const clock = vi.spyOn(performance, "now").mockReturnValue(now);
  const { page, router } = await openPage(TOOL_PAGE, {
    "/tools/$toolId": tabOf(TOOL, <ToolTab />),
    "/tasks/$taskId": () => <p>A Task</p>,
    "/work/ideas": () => <p>Ideas</p>,
    "/work/initiatives/$initiativeId": () => <p>An Initiative</p>,
  });
  await until(() => expect(frameOf(page)).not.toBeNull());
  const port = helloFrom(frameOf(page));
  ports.push(port);
  const heard: unknown[] = [];
  port.addEventListener("message", ({ data }) => heard.push(data));
  port.start();
  clock.mockReturnValue(now + 6_000);
  port.postMessage({ id: 1, openRecord: record });
  await until(() => expect(heard).toHaveLength(1));
  return {
    heard,
    router,
    page,
    calls: sent.filter(({ request }) => request === CALLS).map(({ body }) => body),
  };
}

describe("a record a tool opens", () => {
  it.each([
    ["task", `/tasks/${ID}`],
    ["initiative", `/work/initiatives/${ID}`],
    ["idea", `/work/ideas?idea=${ID}`],
  ] as const)("opens a %s in place of the tool, which Back returns to", async (kind, address) => {
    const record: ShelfToolOpenedRecord = { kind, id: ID };
    const { heard, router, page, calls } = await openRecord(record);
    await until(() => expect(router.state.location.href).toBe(address));
    // Answered before the tool went, and told nothing of the record.
    expect(heard).toEqual([{ id: 1, answer: null }]);
    expect(calls).toMatchObject([{ version: 1, call: { call: "open-record", record } }]);

    await act(async () => router.history.back());
    await until(() => expect(frameOf(page)).not.toBeNull());
    expect(router.state.location.pathname).toBe(TOOL_PAGE);
  });

  it("opens on the user's press in the tool alone", async () => {
    const { heard, router, calls } = await openRecord({ kind: "task", id: ID }, { pressed: false });
    expect(heard).toEqual([
      {
        id: 1,
        refusal: { code: "wrong-call", message: "A record opens on the user's press alone." },
      },
    ]);
    expect(calls).toEqual([]);
    expect(router.state.location.pathname).toBe(TOOL_PAGE);
  });

  it("opens nothing when the tool may not, and tells it why", async () => {
    const refusal = {
      code: "not-allowed",
      message: "This tool may not open Tasks, Ideas and Initiatives.",
    } as const;
    const { heard, router } = await openRecord({ kind: "task", id: ID }, { response: { refusal } });
    expect(heard).toEqual([{ id: 1, refusal }]);
    expect(router.state.location.pathname).toBe(TOOL_PAGE);
  });

  it.each([
    ["a kind it doesn't know", { kind: "project", id: ID }],
    ["an address for its id", { kind: "task", id: "../settings" }],
    ["no record", null],
  ])("refuses %s as a wrong call", async (_what, record) => {
    const { heard, router, calls } = await openRecord(record);
    expect(heard).toMatchObject([{ id: 1, refusal: { code: "wrong-call" } }]);
    expect(calls).toEqual([]);
    expect(router.state.location.pathname).toBe(TOOL_PAGE);
  });
});
