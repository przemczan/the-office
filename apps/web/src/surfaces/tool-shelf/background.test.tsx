import type {
  Now,
  ShelfTool,
  ShelfToolEventWebEvent,
  ShelfToolRequestList,
  ShelfToolWorkChangeContent,
} from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { ThreadDraftsProvider } from "../../shell/conversation/thread-drafts.tsx";
import { AccessTab } from "./access-tab.tsx";
import { badgeOf } from "./badge-of-tool.ts";
import { frameOf, helloFrom, opensVersionOne, tabOf, tell } from "./open-tool.fixtures.tsx";
import { ReviewInAddress } from "./review-dialog.tsx";
import { TOOL, TOOL_ID, toolVersion } from "./tool-shelf.fixtures.ts";
import { ToolTab } from "./tool-tab.tsx";
import { WaitingRequests } from "./waiting-requests.tsx";

vi.mock("../../shell/chat/use-chat.tsx", () => ({
  useChat: () => ({ open: vi.fn<() => void>() }),
}));

afterEach(closePage);

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const ACCESS = { key: "run-in-background", reason: "To tick off what is Done." } as const;
const RUNS: ShelfTool = {
  ...TOOL,
  backgroundState: "on",
  background: { events: ["task.done"], stopped: null, waitsWhy: null },
  access: [
    {
      ...ACCESS,
      setting: "allowed",
      projects: null,
      installedApps: null,
      people: null,
      givenBy: null,
    },
  ],
};
const STOPPED: ShelfTool = {
  ...RUNS,
  backgroundState: "stopped",
  background: {
    events: ["task.done"],
    stopped: { why: "failing", at: new Date("2025-12-24T03:12:00").toISOString() },
    waitsWhy: null,
  },
};
const ALARM_ON: Now = {
  needsYou: [],
  waitingForYou: [],
  running: [],
  queue: [],
  shaping: [],
  tokensToday: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
  desks: { inUse: 0, limit: 3 },
  usageWindows: [],
  fireAlarm: {
    since: "2026-12-26T10:00:00.000Z",
    way: "asap",
    stopping: false,
    paused: [],
    goingOn: [],
    resumeTokens: 0,
  },
};
const ok = (body: unknown) => () => ({ status: 200, body });

async function opened(tool: ShelfTool, tab: ReactNode, answers: Answers = {}, address = "/") {
  const sent = stubService(answers);
  const shown = tabOf(tool, tab);
  const { page, router } = await openPage(address, {
    "/": () => <ThreadDraftsProvider>{shown()}</ThreadDraftsProvider>,
  });
  const changes = () => sent.filter(({ request }) => !request.startsWith("GET"));
  return { page, router, sent, changes };
}

async function press(scope: ParentNode, name: string): Promise<void> {
  await until(() => expect(buttonNamed(scope, name)?.disabled).toBe(false));
  await act(async () => buttonNamed(scope, name)?.click());
}

const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]');
const notice = (page: ParentNode): string => page.querySelector(".tool-notice")?.textContent ?? "";

describe("an open tool", () => {
  it("is handed its own events, and none of another tool's", async () => {
    const { page } = await opened(RUNS, <ToolTab />, opensVersionOne);
    await until(() => expect(frameOf(page)).not.toBeNull());
    const port = helloFrom(frameOf(page));
    const heard: unknown[] = [];
    port.addEventListener("message", ({ data }) => heard.push(data));
    port.start();
    const told: ShelfToolEventWebEvent = {
      type: "shelf-tool.event",
      occurredAt: "2026-12-26T10:00:00.000Z",
      toolId: TOOL_ID,
      event: {
        id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01",
        kind: "task.done",
        record: "a-task",
        at: "2026-12-26T10:00:00.000Z",
      },
    };

    tell({ ...told, toolId: crypto.randomUUID(), event: { ...told.event, record: "another's" } });
    tell(told);

    await until(() => expect(heard).toEqual([{ event: told.event }]));

    const ended: ShelfToolEventWebEvent["event"] = {
      ...told.event,
      kind: "question.answered",
      outcome: "answered",
      answer: "Two are urgent.",
    };
    tell({ ...told, event: ended });
    await until(() => expect(heard.slice(1)).toEqual([{ event: ended }]));
    port.close();
  });

  it("says over its page why its background part was stopped, and starts it again", async () => {
    const again = `POST ${PATH}/background/start-again`;
    let refuses = true;
    const { page, changes } = await opened(STOPPED, <ToolTab />, {
      ...opensVersionOne,
      [again]: () =>
        refuses
          ? { status: 422, body: { message: "Stop sharing this tab first." } }
          : { status: 200, body: RUNS },
    });
    await until(() => expect(notice(page)).toContain("Its background part was stopped on"));
    expect(notice(page)).toMatch(/at 03:12, after 5 failed runs in a row\./);

    await press(page, "Start again");
    await until(() => expect(notice(page)).toContain("Stop sharing this tab first."));
    refuses = false;
    await press(page, "Start again");
    await until(() =>
      expect(document.body.textContent).toContain("The background part runs again."),
    );
    expect(changes().filter(({ request }) => request === again)).toHaveLength(2);
  });

  it("says first what the fire alarm holds back", async () => {
    const tool: ShelfTool = {
      ...RUNS,
      access: [
        ...RUNS.access,
        {
          key: "create-tasks",
          reason: "To make one.",
          setting: "asked",
          projects: { projects: null, officeWide: false },
          installedApps: null,
          people: null,
          givenBy: null,
        },
      ],
    };
    const { page } = await opened(tool, <ToolTab />, {
      ...opensVersionOne,
      "GET /api/now": ok(ALARM_ON),
    });
    await until(() =>
      expect(notice(page)).toBe(
        "The fire alarm is on. Tip splitter can't create Tasks, and its background runs wait for the all clear.",
      ),
    );
  });
});

describe("When it runs on the Access tab", () => {
  it("says what sets it off, and is taken back as other access is", async () => {
    const { page, changes } = await opened(RUNS, <AccessTab />);
    expect(shownText(page)).toContain("What sets it off: when a Task is Done.");
    expect(page.textContent).toContain("doesn't ask for your home network");

    await press(page, "Off");
    expect(changes().map(({ request }) => request)).toEqual([
      `DELETE ${PATH}/access/run-in-background`,
    ]);
  });

  it("says why it was stopped, and why its runs wait", async () => {
    const stopped = await opened(STOPPED, <AccessTab />);
    expect(stopped.page.textContent).toContain("after 5 failed runs in a row.");
    expect(buttonNamed(stopped.page, "Start again")).toBeDefined();
    closePage();

    const { page } = await opened(
      {
        ...RUNS,
        background: { events: ["task.done"], stopped: null, waitsWhy: "Docker doesn't answer." },
      },
      <AccessTab />,
    );
    expect(page.textContent).toContain("Docker doesn't answer.");
  });

  it("isn't there for a version that doesn't ask, and the review of one that does says what sets it off", async () => {
    const asking: ShelfTool = {
      ...TOOL,
      waitingVersion: 2,
      versions: [
        { ...toolVersion(2), asksFor: [ACCESS], backgroundEvents: ["task.done", "idea.captured"] },
        toolVersion(1),
      ],
    };
    const { page } = await opened(
      asking,
      <>
        <AccessTab />
        <ReviewInAddress />
      </>,
      {},
      "/?review=2",
    );
    expect(page.textContent).not.toContain("When it runs");

    expect(dialog()?.textContent).toContain("Runs in the background");
    expect(dialog()?.textContent).toContain("when a Task is Done or an Idea is captured.");
    expect(dialog()?.textContent).toContain("To tick off what is Done.");
  });
});

describe("a tool's badge", () => {
  it("tells of a version that waits, then a stop, then that it is switched off", () => {
    const off = { ...STOPPED, state: "switched-off" } as const;
    expect(badgeOf({ ...off, waitingVersion: 2 })?.words).toBe("Waits for you");
    expect(badgeOf(off)?.words).toBe("Background stopped");
    expect(badgeOf({ ...off, backgroundState: "off" })?.words).toBe("Switched off");
    expect(badgeOf(RUNS)).toBeUndefined();
  });
});

describe("what a tool asked first in the background", () => {
  const REQUEST: ShelfToolRequestList["requests"][number] = {
    id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c02",
    content: { record: "idea", title: "Watch zod", notes: "It broke.", projectId: null },
    askedAt: "2026-12-26T10:00:00.000Z",
    answerableUntil: "2027-01-02T10:00:00.000Z",
  };
  const ANSWER = `POST ${PATH}/creates/${REQUEST.id}/answer`;

  it("says of a change, a drop and a Start which Task or Idea each is of", async () => {
    const about = { id: "7c1f2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f", title: "Update vite" };
    const contents: readonly ShelfToolWorkChangeContent[] = [
      {
        record: "change",
        of: "idea",
        ...about,
        projectId: null,
        change: { notes: { from: "", to: "It broke." } },
      },
      { record: "drop", of: "task", ...about, projectId: "the-office" },
      { record: "start", of: "task", ...about, projectId: "the-office" },
    ];
    const requests = contents.map((content, index) => ({
      ...REQUEST,
      id: `0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c1${index}`,
      content,
    }));
    const { page } = await opened(RUNS, <WaitingRequests tool={RUNS} />, {
      [`GET ${PATH}/requests`]: () => ({ status: 200, body: { requests } }),
    });
    await until(() =>
      expect([...page.querySelectorAll("li b")].map((row) => row.textContent)).toEqual([
        "Asks to change the Idea “Update vite”",
        "Asks to drop the Task “Update vite”",
        "Asks to start the Task “Update vite”",
      ]),
    );
  });

  it("is left waiting as its window closes, and goes once the user answers it", async () => {
    let requests = [REQUEST];
    const { page, changes } = await opened(RUNS, <WaitingRequests tool={RUNS} />, {
      [`GET ${PATH}/requests`]: () => ({ status: 200, body: { requests } }),
      [ANSWER]: () => {
        requests = [];
        return { status: 200, body: { answer: { id: "an-idea" } } };
      },
    });
    await until(() => expect(page.textContent).toContain("Asks to create the Idea “Watch zod”"));
    const pressIn = async (name: string): Promise<void> => {
      await until(() =>
        expect(buttonNamed(dialog() ?? page, "Create the Idea")?.disabled).toBe(false),
      );
      await act(async () => buttonNamed(dialog() ?? page, name)?.click());
    };

    await press(page, "Answer");
    expect(dialog()?.textContent).toContain("It broke.");
    await pressIn("Close");
    await until(() => expect(dialog()).toBeNull());
    expect(changes()).toEqual([]);

    await press(page, "Answer");
    await pressIn("Create the Idea");
    await until(() => expect(page.textContent).not.toContain("Watch zod"));
    expect(changes()).toEqual([{ request: ANSWER, body: { create: true } }]);
    expect(document.body.textContent).toContain("The Idea was created.");
  });
});
