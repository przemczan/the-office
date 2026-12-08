import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Notification, Now } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { activityQueries } from "../api/activity.ts";
import { engineSettingsQuery } from "../api/engine.ts";
import { notificationQueries, nowQueries } from "../api/notifications.ts";
import { workstationQueries } from "../api/workstation.ts";
import { FiguresSheet } from "./figures-sheet.tsx";
import { useOfficeMessages } from "./notifications/office-messages-slot.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
notifyManager.setScheduler((notify) => notify());

const opened = vi.hoisted(() => ({
  needsYou: vi.fn<() => void>(),
  activity: vi.fn<() => void>(),
  review: vi.fn<() => void>(),
  navigate: vi.fn<(to: { to: string }) => void>(),
}));
vi.mock("../api/event-stream-provider.tsx", () => ({
  useEventStreamStatus: () => "connected",
  useWebAppUpdated: () => false,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => opened.navigate,
}));
vi.mock("./notifications/use-needs-you-panel.ts", () => ({
  useNeedsYouPanel: () => ({ isOpen: false, open: opened.needsYou, close: () => undefined }),
}));
vi.mock("./activity/use-activity-panel.ts", () => ({
  useActivityPanel: () => ({ isOpen: false, open: opened.activity, close: () => undefined }),
}));
vi.mock("./fire-alarm/fire-alarm-review.tsx", () => ({
  useFireAlarmReview: () => ({ open: opened.review }),
}));
vi.mock("./notifications/use-needs-you.ts", () => ({
  useNeedsYou: () => ({ shown: [{}, {}], elsewhere: 0 }),
}));
vi.mock("./workstation/workstation-panel.tsx", () => ({
  WorkstationPanel: () => <p>CPU and memory</p>,
}));

const WINDOW_RESET: Notification = {
  id: "5d0c8a2e-3f6b-4a8e-9c1d-7b2e4f6a8c10",
  kind: "office.window.reset",
  roleKey: "office-manager",
  line: "Claude's 5-hour window reset, so we have all of it again.",
  shortLine: "Claude's window reset",
  pointsTo: { kind: "office" },
  channels: ["in-app"],
  held: [],
  raisedAt: "2026-11-09T09:00:00.000Z",
};
const NOW: Now = {
  needsYou: [],
  waitingForYou: [],
  running: [],
  queue: [],
  shaping: [],
  tokensToday: { input: 1200, output: 300, cacheRead: 0, cacheCreation: 0 },
  desks: { inUse: 2, limit: 3 },
  usageWindows: [
    {
      engineId: "claude",
      fiveHour: { percentUsed: 62, resetsAt: null },
      sevenDay: { percentUsed: 30, resetsAt: null },
    },
    {
      engineId: "codex",
      fiveHour: { percentUsed: 12, resetsAt: null },
      sevenDay: { percentUsed: 5, resetsAt: null },
    },
  ],
  fireAlarm: null,
};

let queryClient: QueryClient;
let root: Root;
let closed: ReturnType<typeof vi.fn<() => void>>;

function Sheet({ now }: { readonly now: Now }) {
  const messages = useOfficeMessages();
  return <FiguresSheet open onClose={closed} now={now} messages={messages} />;
}

function render(now: Now = NOW): void {
  queryClient.setQueryData(nowQueries.now().queryKey, now);
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Sheet now={now} />
      </QueryClientProvider>,
    ),
  );
}

function rows(): string[] {
  return [...document.body.querySelectorAll(".shell-figures > *")].map((item) =>
    (item.textContent ?? "").replace(/\s+/g, " ").trim(),
  );
}

function row(text: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll<HTMLButtonElement>("button.sheet-action")].find(
    (button) => button.textContent?.includes(text),
  );
  if (!found) throw new Error(`No row "${text}"`);
  return found;
}

beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise<never>(() => undefined));
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  for (const mock of Object.values(opened)) mock.mockClear();
  closed = vi.fn<() => void>();
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  queryClient.setQueryData(notificationQueries.open().queryKey, [WINDOW_RESET]);
  queryClient.setQueryData(engineSettingsQuery().queryKey, {
    engines: [
      { id: "claude", name: "Claude Code" },
      { id: "codex", name: "Codex" },
    ],
  } as never);
  queryClient.setQueryData(activityQueries.list().queryKey, {
    activities: [],
    otherWork: [],
    count: 3,
  });
  queryClient.setQueryData(workstationQueries.load().queryKey, {
    cpu: {
      model: "x",
      speedMhz: 1,
      loadAverage: null,
      temperatureCelsius: null,
      use: { percent: 12, perCore: [] },
      cores: 8,
    },
    memory: { usedBytes: 1, totalBytes: 2, availableBytes: 1 },
    officeMemoryBytes: 1,
    uptimeSeconds: 1,
  });
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  vi.unstubAllGlobals();
});

it("lists every figure and the Office Notifications", () => {
  render();

  expect(document.body.querySelector(".sheet-frame")?.textContent).toContain("Status strip");
  expect(rows()).toEqual([
    "Needs you2need you",
    "Activity3",
    expect.stringContaining("5-hour and 7-day windows"),
    "Desks in use2/ 3",
    "Tokens today1.5k",
    expect.stringContaining("Workstation"),
    expect.stringContaining("Office Notifications"),
  ]);
  const usage = document.body.querySelector(".shell-figures-usage");
  expect(usage?.textContent).toContain("Claude Code");
  expect(usage?.textContent).toContain("Codex");
  expect(usage?.textContent).toContain("62%");
  expect(usage?.textContent).toContain("5%");
  expect(document.body.querySelector(".shell-figures")?.textContent).toContain(WINDOW_RESET.line);
});

it("shows the fire alarm row only while it is on, first", () => {
  render();
  expect(document.body.textContent).not.toContain("Fire alarm");

  render({
    ...NOW,
    fireAlarm: {
      since: "2026-11-21T14:02:00.000Z",
      way: "asap",
      stopping: false,
      paused: [],
      goingOn: [],
      resumeTokens: 0,
    },
  });
  expect(rows()[0]).toContain("Fire alarm");
  act(() => row("Fire alarm").click());
  expect(closed).toHaveBeenCalledOnce();
  expect(opened.review).toHaveBeenCalledOnce();
  expect(opened.navigate).toHaveBeenCalledWith({ to: "/" });
});

it("closes the sheet and then opens the Needs you panel from its row", () => {
  render();

  act(() => row("Needs you").click());

  expect(closed).toHaveBeenCalledOnce();
  expect(opened.needsYou).toHaveBeenCalledOnce();
  expect(closed.mock.invocationCallOrder[0]).toBeLessThan(
    opened.needsYou.mock.invocationCallOrder[0] ?? 0,
  );
  expect(opened.activity).not.toHaveBeenCalled();
});

it("closes the sheet and then opens the Activity panel from its row", () => {
  render();

  act(() => row("Activity").click());

  expect(closed).toHaveBeenCalledOnce();
  expect(opened.activity).toHaveBeenCalledOnce();
});

it("closes the sheet and then opens the Workstation window from its row", () => {
  render();
  expect(document.body.textContent).not.toContain("CPU and memory");

  act(() => row("Workstation").click());

  expect(closed).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("CPU and memory");
});
