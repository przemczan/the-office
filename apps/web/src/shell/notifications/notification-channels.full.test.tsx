import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Notification, Project, Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notificationQueries } from "../../api/notifications.ts";
import { roleQueries } from "../../api/people.ts";
import { projectQueries } from "../../api/projects.ts";
import { taskQueries } from "../../api/work.ts";
import { NotificationChannels } from "./notification-channels.ts";
import type { NotificationChannel } from "./notification-channel.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// The queries tell the page of each change at once, not on a later tick, so each step renders.
notifyManager.setScheduler((notify) => notify());

const inApp = vi.hoisted(() => ({
  show: vi.fn<NotificationChannel["show"]>(),
  clear: vi.fn<NotificationChannel["clear"]>(),
}));
vi.mock("./in-app-channel.tsx", () => ({ useInAppChannel: () => inApp }));
const stream = vi.hoisted(() => ({ subscriptions: 1 }));
vi.mock("../../api/event-stream-provider.tsx", () => ({
  useEventStreamStatus: () => "connected",
  useEventStreamSubscriptions: () => stream.subscriptions,
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => undefined }));
// What pressing or muting a tool's own does is tool-message.test.tsx's.
vi.mock("./tool-message-opener.tsx", () => ({ useOpenToolMessage: () => () => undefined }));
vi.mock("./use-mute-tool.ts", () => ({ useMuteTool: () => () => undefined }));
// jsdom draws no favicon; the badge is not what these tests are about.
vi.mock("./needs-you-tab.ts", () => ({ useNeedsYouTab: () => undefined }));

const TASK_ID = "6820f3e0-132c-414a-9d26-ed497c7ea9bf";
const NOTIFICATION: Notification = {
  id: "0b6a4f1e-6a55-4c1c-9d51-2f0d5a1c7e10",
  kind: "outcomes.task-done",
  roleKey: null,
  line: "The Task is done.",
  pointsTo: { kind: "task", taskId: TASK_ID },
  channels: ["in-app"],
  held: [],
  raisedAt: "2026-10-31T09:00:00.000Z",
};

let queryClient: QueryClient;
let root: Root;

function renderChannels(): void {
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <NotificationChannels />
      </QueryClientProvider>,
    ),
  );
}

beforeEach(() => {
  stream.subscriptions = 1;
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  queryClient.setQueryData(notificationQueries.open().queryKey, []);
  queryClient.setQueryData(notificationQueries.routing().queryKey, {});
  queryClient.setQueryData(roleQueries.list().queryKey, []);
  queryClient.setQueryData(projectQueries.list().queryKey, []);
  root = createRoot(document.createElement("div"));
  renderChannels();
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  vi.clearAllMocks();
});

/** Holds the Task's query in flight, so the toast's words wait for it, until the test lets it go. */
function loadTheTaskSlowly(): { readonly finish: () => Promise<void> } {
  const failed = new AbortController();
  void queryClient
    .fetchQuery({
      queryKey: taskQueries.one(TASK_ID).queryKey,
      queryFn: () =>
        new Promise<Task>((_, reject) => {
          failed.signal.addEventListener("abort", () => reject(failed.signal.reason));
        }),
    })
    .catch(() => undefined);
  return {
    finish: () =>
      act(async () => {
        failed.abort(new Error("The Task could not be read."));
        // The words' promise chain settles over several microtasks; one macrotask outlasts them.
        await new Promise((settled) => setTimeout(settled, 0));
      }),
  };
}

function setOpen(open: readonly Notification[]): void {
  act(() => queryClient.setQueryData(notificationQueries.open().queryKey, [...open]));
}

it("shows a raised Notification once its words are ready", async () => {
  const task = loadTheTaskSlowly();

  setOpen([NOTIFICATION]);
  await task.finish();

  expect(inApp.show).toHaveBeenCalledOnce();
  expect(inApp.show.mock.calls[0]?.[0]).toMatchObject({ id: NOTIFICATION.id });
});

it("never shows a Notification cleared while its words were loading", async () => {
  const task = loadTheTaskSlowly();

  setOpen([NOTIFICATION]);
  setOpen([]);
  await task.finish();

  expect(inApp.show).not.toHaveBeenCalled();
});

it("shows a Notification cleared and raised again while loading once, not twice", async () => {
  const task = loadTheTaskSlowly();

  setOpen([NOTIFICATION]);
  setOpen([]);
  setOpen([NOTIFICATION]);
  await task.finish();

  expect(inApp.show).toHaveBeenCalledOnce();
});

it("shows the time a Notification names worded in the browser's time zone", async () => {
  const task = loadTheTaskSlowly();
  const at = new Date();
  const clock = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

  setOpen([
    {
      ...NOTIFICATION,
      kind: "outcomes.task-paused",
      line: "Paused: Claude Code's 5-hour window is used up. Resumes at {time}.",
      at: at.toISOString(),
    },
  ]);
  await task.finish();

  expect(inApp.show.mock.calls[0]?.[0]).toMatchObject({
    line: `Paused: Claude Code's 5-hour window is used up. Resumes at ${clock}.`,
  });
});

it("names a test instance's Project as what it is about", async () => {
  queryClient.setQueryData(projectQueries.list().queryKey, [
    { id: "billing", name: "Billing" },
  ] as unknown as Project[]);

  setOpen([
    {
      ...NOTIFICATION,
      kind: "outcomes.test-instance.built",
      line: "Built web from main.",
      pointsTo: {
        kind: "test-instance",
        instanceId: "2d8c6b3a-8c77-4e3e-9f73-4b2f7c3e9a32",
        projectId: "billing",
      },
    },
  ]);
  await act(async () => {
    await new Promise((settled) => setTimeout(settled, 0));
  });

  expect(inApp.show.mock.calls[0]?.[0]).toMatchObject({ about: "Billing" });
});

it("shows nothing of the Notifications read as the event stream subscribes again, but what is raised after", async () => {
  const OTHER = { ...NOTIFICATION, id: "7c1d6f0a-2f4b-4a35-8d0e-6a0f6f5d1b21" };
  const LATER = { ...NOTIFICATION, id: "c5e3a9d2-1b6e-4f7a-9c48-3d2b8e0f4a65" };

  // The page was asleep; waking, the stream subscribes and the open Notifications are read again.
  stream.subscriptions = 2;
  renderChannels();
  // Nothing was read yet: the stale data is no baseline.
  await act(async () => {
    await new Promise((settled) => setTimeout(settled, 5));
    queryClient.setQueryData(notificationQueries.open().queryKey, [NOTIFICATION, OTHER]);
    await new Promise((settled) => setTimeout(settled, 0));
  });
  expect(inApp.show).not.toHaveBeenCalled();

  setOpen([NOTIFICATION, OTHER, LATER]);
  await act(async () => {
    await new Promise((settled) => setTimeout(settled, 0));
  });
  expect(inApp.show).toHaveBeenCalledOnce();
  expect(inApp.show.mock.calls[0]?.[0]).toMatchObject({ id: LATER.id });
});

it("shows what is raised after the page loads when the stream subscribed before the first read", async () => {
  const LATER = { ...NOTIFICATION, id: "c5e3a9d2-1b6e-4f7a-9c48-3d2b8e0f4a65" };
  act(() => root.unmount());
  queryClient.removeQueries({ queryKey: notificationQueries.open().queryKey });
  stream.subscriptions = 0;
  root = createRoot(document.createElement("div"));
  renderChannels();

  // The stream subscribes while the open Notifications are still being read.
  stream.subscriptions = 1;
  renderChannels();
  await act(async () => {
    await new Promise((settled) => setTimeout(settled, 5));
    queryClient.setQueryData(notificationQueries.open().queryKey, [NOTIFICATION]);
    await new Promise((settled) => setTimeout(settled, 5));
  });
  expect(inApp.show).not.toHaveBeenCalled();

  setOpen([NOTIFICATION, LATER]);
  await act(async () => {
    await new Promise((settled) => setTimeout(settled, 0));
  });
  expect(inApp.show).toHaveBeenCalledOnce();
  expect(inApp.show.mock.calls[0]?.[0]).toMatchObject({ id: LATER.id });
});

it("still takes a Notification cleared meanwhile off its channels as the stream subscribes again", async () => {
  setOpen([NOTIFICATION]);
  await act(async () => {
    await new Promise((settled) => setTimeout(settled, 0));
  });

  stream.subscriptions = 2;
  renderChannels();
  await act(async () => {
    await new Promise((settled) => setTimeout(settled, 5));
    queryClient.setQueryData(notificationQueries.open().queryKey, []);
  });

  expect(inApp.clear).toHaveBeenCalledWith(NOTIFICATION.id);
});
