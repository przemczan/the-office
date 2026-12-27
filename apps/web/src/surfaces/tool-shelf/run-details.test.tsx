import type {
  ShelfToolRecordRun,
  ShelfToolRecordWebEvent,
  ShelfToolRun,
  ShelfToolRunEvent,
} from "@the-office/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { ThreadDraftsProvider } from "../../shell/conversation/thread-drafts.tsx";
import { tabOf, tell } from "./open-tool.fixtures.tsx";
import { ToolRecordTab } from "./record-tab.tsx";
import { TOOL, TOOL_ID } from "./tool-shelf.fixtures.ts";

vi.mock("../../shell/chat/use-chat.tsx", () => ({
  useChat: () => ({ open: vi.fn<() => void>() }),
}));

afterEach(closePage);

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const RUN_ID = "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01";
const CHANGED: ShelfToolRecordWebEvent = {
  type: "shelf-tool.record-changed",
  occurredAt: "2025-12-24T10:00:00.000Z",
  toolId: TOOL_ID,
};

const event = (number: number, over: Partial<ShelfToolRunEvent> = {}): ShelfToolRunEvent => ({
  id: `1d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c0${number}`,
  kind: "task.done",
  record: `record-${number}`,
  at: "2025-12-24T10:00:00.000Z",
  tries: 1,
  ...over,
});
const EVENTS = [
  event(1, { tries: 2 }),
  event(2, { kind: "task.state-changed", from: "ready", to: "in-progress" }),
  event(3, { kind: "initiative.state-changed", from: "active", to: "done" }),
  event(4, { kind: "idea.captured" }),
  event(5, { kind: "request.answered", created: null }),
  event(6, { kind: "request.answered", request: "change", about: "record-1" }),
  event(7, { kind: "request.answered", request: "start", about: null }),
];
const RUN: ShelfToolRecordRun = {
  kind: "run",
  files: { written: 12, moved: 0, deleted: 2 },
  id: RUN_ID,
  version: 7,
  state: "failed",
  at: "2025-12-24T10:00:00.000Z",
  endedAt: "2025-12-24T10:00:00.800Z",
  events: EVENTS.slice(0, 1),
  eventCount: EVENTS.length,
  error: { message: "Cannot read <b>tag</b>", file: "background.js", line: 23 },
  read: { projects: 1, tasks: 14 },
  installedApps: [{ name: "Radar", project: "Shop", reads: 2 }],
  secrets: [{ name: "Prices key", site: "api.example.com", requests: 2 }],
  repositories: [{ name: "acme/radar", reads: 3 }],
  requests: [{ site: "api.example.com", requests: 2, bytes: 2048, failed: 1, refused: 0 }],
  logLines: 2,
  logLinesLeftOut: 3,
  eventsSkipped: 1,
  eventsDropped: 2,
  eventsLeftOut: 4,
};
const WHOLE: ShelfToolRun = { ...RUN, events: EVENTS, log: ["5 events", "<i>looking</i>"] };

const serving = (listed: () => ShelfToolRecordRun, whole: () => ShelfToolRun): Answers => ({
  [`GET ${PATH}/record`]: () => ({ status: 200, body: { entries: [listed()], next: null } }),
  [`GET ${PATH}/requests`]: () => ({ status: 200, body: { requests: [] } }),
  [`GET ${PATH}/runs/${RUN_ID}`]: () => ({ status: 200, body: whole() }),
});

async function openRecord(): Promise<HTMLElement> {
  const tab = tabOf(TOOL, <ToolRecordTab />);
  const { page } = await openPage("/", {
    "/": () => <ThreadDraftsProvider>{tab()}</ThreadDraftsProvider>,
  });
  return page;
}
const details = (page: ParentNode): Element => {
  const open = page.querySelector(".tool-record-entry");
  if (!open) throw new Error("No entry is open.");
  return open;
};

describe("a background run in the record", () => {
  it("shows whole: its error, every event with its record, and what it read, reached and logged", async () => {
    stubService(
      serving(
        () => RUN,
        () => WHOLE,
      ),
    );
    const page = await openRecord();
    await until(() => expect(page.querySelector("pre")).not.toBeNull());

    const words = shownText(details(page));
    for (const each of [
      "Cannot read <b>tag</b>",
      "background.js, line 23",
      "for 0.8 seconds",
      "from Ready to In progress",
      "1 Project, 14 Tasks, acme/radar, Radar (Shop)",
      "api.example.com, 2 requests, 2 KB, 1 failed",
      "Secrets used",
      "Prices key",
      "12 written, 2 deleted",
      "Request to create answered, nothing created",
      "Request to change answered, changed or dropped",
      "Request to start answered, nothing started",
      "The second for 1 of its 7 events",
      "1 event skipped",
      "2 events dropped",
      "4 events left out",
      "3 more lines weren't kept.",
    ]) {
      expect(words).toContain(each);
    }
    expect(page.querySelector("pre")?.textContent).toBe("5 events\n<i>looking</i>");
    const links = [...details(page).querySelectorAll("li a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual([
      "/tasks/record-1",
      "/tasks/record-2",
      "/work/initiatives/record-3",
      "/work/ideas?idea=record-4",
      `/tools/${TOOL_ID}/record/record-5`,
      `/tools/${TOOL_ID}/record/record-6`,
      `/tools/${TOOL_ID}/record/record-7`,
    ]);
  });

  it("goes on from running to ended as the record changes", async () => {
    const running = { ...RUN, state: "running", endedAt: null, error: null } as const;
    let ended = false;
    stubService(
      serving(
        () => (ended ? RUN : running),
        () => (ended ? WHOLE : { ...WHOLE, ...running, log: [] }),
      ),
    );
    const page = await openRecord();
    await until(() => expect(shownText(details(page))).toContain("still running"));

    ended = true;
    tell(CHANGED);
    await until(() => expect(shownText(details(page))).toContain("for 0.8 seconds"));
    await until(() => expect(page.querySelector("pre")?.textContent).toContain("5 events"));
  });
});
