import { useQueryClient } from "@tanstack/react-query";
import type { Role, Thread } from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roleQueries } from "../../api/people.ts";
import { HandoverNotesProvider } from "../conversation/handover-notes.tsx";
import { ThreadDraftsProvider } from "../conversation/thread-drafts.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../page.fixtures.tsx";
import { ChatDrawer } from "./chat-drawer.tsx";
import { ChatProvider } from "./use-chat.tsx";

const TOOL_ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";
const THREAD_ID = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const NEW_ID = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4c";
const ANSWER_ID = "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01";
const AT = "2026-12-26T10:00:00.000Z";

const ANDY = {
  key: "cto",
  builtIn: false,
  hiredAt: AT,
  letGoAt: null,
  avatar: null,
  card: { name: "Andy", title: "CTO", capabilities: { chat: true } },
} as unknown as Role;

const THREAD: Thread = {
  id: THREAD_ID,
  home: { kind: "chat", roleKey: "cto" },
  roleKey: "cto",
  title: "Morning report asks: Sum up yesterday's Tasks",
  state: "waiting",
  tokens: { input: 100, output: 200, cacheRead: 0, cacheCreation: 0 },
  context: {
    move: "resume",
    reason: "cache-warm",
    cacheWarm: false,
    cacheWarmUntil: null,
    contextTokens: 1200,
    briefTokens: null,
    contextWindow: 200_000,
    contextReported: true,
    alternatives: [],
    override: null,
  },
  startedAt: AT,
  stageThread: false,
  stageContextLimits: null,
  consultation: null,
  startedByTool: {
    toolId: TOOL_ID,
    name: "Morning report",
    version: 3,
    answerMessageId: ANSWER_ID,
  },
  // As a Caretaker's Thread has it, so the switch is left out for the tool alone.
  changesAllowed: false,
  answered: false,
  lastMovedAt: AT,
  deletionLock: null,
  skillCommands: [],
};
const OWN: Thread = { ...THREAD, id: NEW_ID, title: null, startedByTool: null };

const ok = (body: unknown) => () => ({ status: 200, body });

/** The drawer once the people are read. */
function DrawerWithAndy(): ReactNode {
  const queryClient = useQueryClient();
  useState(() => {
    queryClient.setQueryData(roleQueries.list().queryKey, [ANDY]);
    queryClient.setQueryData(roleQueries.one(ANDY.key).queryKey, ANDY);
  });
  return <ChatDrawer />;
}

async function openedDrawer(shown: Thread, answers: Answers = {}) {
  // jsdom has none, and the drawer measures its room.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  const sent = stubService({
    "GET /api/chats/activity": ok([]),
    "GET /api/chats/cto/threads": ok({ rows: [shown], next: null, total: 1 }),
    [`GET /api/threads/${shown.id}`]: ok(shown),
    [`GET /api/threads/${shown.id}/messages`]: ok([
      { at: AT, id: ANSWER_ID, kind: "person", roleKey: "cto", text: "Two are urgent." },
    ]),
    "GET /api/shared-tabs": ok({ sharedTabs: [] }),
    ...answers,
  });
  const { page } = await openPage(`/?chat=cto&thread=${shown.id}`, {
    "/": () => (
      <HandoverNotesProvider>
        <ThreadDraftsProvider>
          <ChatProvider>
            <DrawerWithAndy />
          </ChatProvider>
        </ThreadDraftsProvider>
      </HandoverNotesProvider>
    ),
  });
  await until(() => expect(page.querySelector("textarea")).not.toBeNull());
  return { page, sent };
}

beforeEach(() => sessionStorage.clear());
afterEach(closePage);

describe("a Thread a tool started", () => {
  it("says what stays refused over the message box, and offers neither changes nor the tab", async () => {
    const { page } = await openedDrawer(THREAD);
    await until(() => expect(page.textContent).toContain("Two are urgent."));
    expect(page.querySelector(".chat-started-by-tool")?.textContent).toContain(
      "Started by the tool Morning report. Andy can't change settings, access or Plans here.",
    );
    expect(page.textContent).toContain(
      "Morning report got this answer. It gets nothing written after it.",
    );
    expect(buttonNamed(page, "Allow changes")).toBeUndefined();
    expect(buttonNamed(page, "Share this tab")).toBeUndefined();
  });

  it("leads to a new Thread with the person that carries nothing over", async () => {
    const { page, sent } = await openedDrawer(THREAD, {
      "POST /api/chats/cto/threads": () => ({ status: 201, body: OWN }),
      [`GET /api/threads/${NEW_ID}`]: ok(OWN),
      [`GET /api/threads/${NEW_ID}/messages`]: ok([]),
    });
    await act(async () => buttonNamed(page, "New Thread with Andy")?.click());
    await until(() => expect(page.querySelector(".chat-started-by-tool")).toBeNull());

    expect(sent.filter(({ request }) => request.startsWith("POST /api/chats"))).toEqual([
      { request: "POST /api/chats/cto/threads", body: {} },
    ]);
    expect(page.querySelector("textarea")?.value).toBe("");
    // Both are there in a Thread of the user's own.
    expect(buttonNamed(page, "Allow changes")).toBeDefined();
    expect(buttonNamed(page, "Share this tab")).toBeDefined();
  });

  it("has the tool's mark before its title in the list, grey once the tool is gone", async () => {
    const { page } = await openedDrawer(THREAD);
    await act(async () => page.querySelector<HTMLElement>(".chat-back")?.click());
    await until(() => expect(page.querySelector(".chat-thread-title .tool-mark")).not.toBeNull());
    const title = page.querySelector(".chat-thread-title")!;
    expect(title.firstElementChild?.getAttribute("data-colour")).toBe("grey");
    expect(shownText(title)).toContain(THREAD.title);
  });

  it("says a Consultation was called from it, with no mark of the tool's", async () => {
    const { page } = await openedDrawer({
      ...THREAD,
      consultation: { decisionId: ANSWER_ID, askerThreadId: NEW_ID, askerRoleKey: "developer" },
    });
    expect(page.querySelector(".chat-started-by-tool")?.textContent).toContain(
      "Called from a Thread the tool Morning report started.",
    );
    await act(async () => page.querySelector<HTMLElement>(".chat-back")?.click());
    await until(() => expect(page.querySelector(".chat-thread-title")).not.toBeNull());
    expect(page.querySelector(".chat-thread-title .tool-mark")).toBeNull();
  });
});
