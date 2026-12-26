import { QueryClient } from "@tanstack/react-query";
import type { Notification, Now } from "@the-office/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { notificationEventCacheUpdates, notificationQueries, nowQueries } from "./notifications.ts";
import { ROUTINES } from "./routine-keys.ts";
import { usageTodayQuery } from "./work.ts";

const SHOWN = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const KNOWN = "7f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const NEWER = "8f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";

function notification(id: string): Notification {
  return {
    id,
    kind: "outcomes.task-done",
    roleKey: "developer",
    line: "I finished the Task.",
    pointsTo: { kind: "task", taskId: "9f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b" },
    channels: ["in-app"],
    held: [],
    raisedAt: "2026-12-10T09:00:00.000Z",
  };
}

/** One of a newer release's Notifications, as after a rollback: a kind this release doesn't know. */
function newerNotification(id: string): unknown {
  return {
    ...notification(id),
    kind: "office.files-space.full",
    pointsTo: { kind: "files-space" },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the open Notifications", () => {
  it("keeps every Notification it can read and leaves out one of a kind it doesn't know", async () => {
    const answer = [notification(SHOWN), newerNotification(NEWER), notification(KNOWN)];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(answer)),
    );

    const open = await new QueryClient().fetchQuery(notificationQueries.open());

    expect(open.map(({ id }) => id)).toEqual([SHOWN, KNOWN]);
  });
});

function raised(raisedNotification: unknown) {
  return {
    type: "notification.raised",
    occurredAt: "2026-12-10T09:00:00.000Z",
    notification: raisedNotification,
    replaces: [],
  };
}

describe("a raised Notification's event", () => {
  it("adds a Notification it can read to the open ones", () => {
    const queryClient = new QueryClient();
    const open = notificationQueries.open().queryKey;
    queryClient.setQueryData(open, [notification(SHOWN)]);

    notificationEventCacheUpdates["notification.raised"]?.(
      raised(notification(KNOWN)),
      queryClient,
    );

    expect(queryClient.getQueryData<Notification[]>(open)?.map(({ id }) => id)).toEqual([
      SHOWN,
      KNOWN,
    ]);
  });

  it("changes nothing for one of a kind it doesn't know", () => {
    const queryClient = new QueryClient();
    const open = notificationQueries.open().queryKey;
    queryClient.setQueryData(open, [notification(SHOWN)]);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    notificationEventCacheUpdates["notification.raised"]?.(
      raised(newerNotification(NEWER)),
      queryClient,
    );

    expect(queryClient.getQueryData<Notification[]>(open)?.map(({ id }) => id)).toEqual([SHOWN]);
    expect(queryClient.getQueryState(open)?.isInvalidated).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("a now.changed event", () => {
  it("has the use of the office day read again, as it follows each count of tokens", () => {
    const queryClient = new QueryClient();
    const today = usageTodayQuery().queryKey;
    queryClient.setQueryData(today, { resetsAt: "2026-12-11T00:00:00.000Z", engines: [] });

    // One this page can't read still has it read again.
    notificationEventCacheUpdates["now.changed"]?.(
      { type: "now.changed", occurredAt: "2026-12-10T09:00:00.000Z" },
      queryClient,
    );

    expect(queryClient.getQueryState(today)?.isInvalidated).toBe(true);
  });

  it("has the Routines read again only once an engine's use or the tokens changed", () => {
    const now: Now = {
      needsYou: [],
      waitingForYou: [],
      running: [],
      queue: [],
      shaping: [],
      tokensToday: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
      desks: { inUse: 0, limit: 3 },
      usageWindows: [],
      fireAlarm: null,
    };
    const queryClient = new QueryClient();
    queryClient.setQueryData(nowQueries.now().queryKey, now);
    queryClient.setQueryData(ROUTINES, []);
    const changedTo = (next: Now): void =>
      notificationEventCacheUpdates["now.changed"]?.(
        { type: "now.changed", occurredAt: "2026-12-10T09:00:00.000Z", now: next } as never,
        queryClient,
      );

    changedTo({ ...now, desks: { inUse: 1, limit: 3 } });
    expect(queryClient.getQueryState(ROUTINES)?.isInvalidated).toBe(false);

    changedTo({ ...now, tokensToday: { ...now.tokensToday, output: 900 } });
    expect(queryClient.getQueryState(ROUTINES)?.isInvalidated).toBe(true);
  });
});
