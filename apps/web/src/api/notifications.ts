import { queryOptions } from "@tanstack/react-query";
import {
  mutedToolListSchema,
  notificationRaisedEnvelopeSchema,
  notificationRoutingSchema,
  notificationSchema,
  notificationTimingSchema,
  notificationsWebEventSchema,
  nowSchema,
  openNotificationListSchema,
  sinceYouLeftSchema,
  type UserActivityReport,
  type ChannelSetting,
  type NamedShelfTool,
  type Notification,
  type NotificationRouting,
  type NotificationTiming,
  type Now,
} from "@the-office/contracts";
import {
  deleteFromApiReturning,
  getFromApi,
  sendToApi,
  sendToApiWithNoAnswer,
} from "./api-client.ts";
import { readEvent, type EventCacheUpdates } from "./event-stream-provider.tsx";
import { EXPERIMENTS } from "./experiment-keys.ts";
import { ROUTINES } from "./routine-keys.ts";
import { usageTodayQuery } from "./work.ts";

const MUTED_TOOLS_PATH = "/account/notifications/muted-tools";

export const nowQueries = {
  /** Now and the status strip, kept current by `now.changed`. */
  now: () =>
    queryOptions({
      queryKey: ["now"],
      queryFn: ({ signal }) => getFromApi("/now", nowSchema, signal),
    }),
  /** The signed-in user's own Since you left, read again on each `now.changed`. */
  sinceYouLeft: () =>
    queryOptions({
      queryKey: ["since-you-left"],
      queryFn: ({ signal }) => getFromApi("/now/since-you-left", sinceYouLeftSchema, signal),
    }),
};

export const notificationQueries = {
  /** The Notifications not yet cleared, oldest first, kept current by their events. */
  open: () =>
    queryOptions({
      queryKey: ["notifications"],
      queryFn: ({ signal }) => getFromApi("/notifications", openNotificationListSchema, signal),
    }),
  /**
   * The signed-in user's own What goes where: each level of the kinds tree with every channel as it
   * routes there.
   */
  routing: () =>
    queryOptions({
      queryKey: ["notification-routing"],
      queryFn: ({ signal }) =>
        getFromApi("/account/notifications/routing", notificationRoutingSchema, signal),
    }),
  /**
   * When the signed-in user's Notifications reach the desktop and the phone: the at-desk hold,
   * quiet hours, batching.
   */
  timing: () =>
    queryOptions({
      queryKey: ["notification-timing"],
      queryFn: ({ signal }) =>
        getFromApi("/account/notifications/timing", notificationTimingSchema, signal),
    }),
  /** The tools on the shelf the signed-in user muted, by name. */
  mutedTools: () =>
    queryOptions({
      queryKey: ["muted-tools"],
      queryFn: ({ signal }) => getFromApi(MUTED_TOOLS_PATH, mutedToolListSchema, signal),
    }),
};

/** Mutes a tool's own Notifications for the signed-in user alone; the answer is all they muted. */
export function muteTool(toolId: string): Promise<NamedShelfTool[]> {
  return sendToApi("PUT", `${MUTED_TOOLS_PATH}/${toolId}`, {}, mutedToolListSchema);
}

export function unmuteTool(toolId: string): Promise<NamedShelfTool[]> {
  return deleteFromApiReturning(`${MUTED_TOOLS_PATH}/${toolId}`, mutedToolListSchema);
}

/** The user opened what a tool told them, which handles it for everyone. */
export function markToolMessageOpened(notificationId: string): Promise<void> {
  return sendToApiWithNoAnswer("POST", `/notifications/${notificationId}/opened`, {});
}

/** Keeps the signed-in user's whole timing; the answer is what the service kept. */
export function setTiming(timing: NotificationTiming): Promise<NotificationTiming> {
  return sendToApi("PUT", "/account/notifications/timing", timing, notificationTimingSchema);
}

/** Sets a channel at a level of the signed-in user's kinds tree; the answer is their whole routing. */
export function setRoutingChannel(
  level: string,
  setting: ChannelSetting,
): Promise<NotificationRouting> {
  return sendToApi(
    "PUT",
    `/account/notifications/routing/${level}`,
    setting,
    notificationRoutingSchema,
  );
}

/** Gives one of the signed-in user's kinds back to its group; the answer is their whole routing. */
export function resetRouting(level: string): Promise<NotificationRouting> {
  return deleteFromApiReturning(
    `/account/notifications/routing/${level}`,
    notificationRoutingSchema,
  );
}

/**
 * Tells the service the user is active, and on which page: where Since you left begins, and what
 * the user opened, which handles the Notifications pointing at it.
 */
export function reportActivity(activity: UserActivityReport): Promise<void> {
  return sendToApiWithNoAnswer("POST", "/activity", activity);
}

/**
 * Now comes whole with each change, and each Notification as raised and as cleared, so the page,
 * the strip and the channels refetch nothing of them. Since you left is each user's own, so each
 * `now.changed` has it read again, as is the use of the office day, which it follows as tokens
 * are counted. A Routine shows its engines' use and its run's tokens, so a change of either has the
 * Routines read again.
 */
export const notificationEventCacheUpdates: EventCacheUpdates = {
  "now.changed": (event, queryClient) => {
    void queryClient.invalidateQueries({ queryKey: usageTodayQuery().queryKey });
    const now = nowQueries.now().queryKey;
    const sinceYouLeft = nowQueries.sinceYouLeft().queryKey;
    const changed = readEvent(notificationsWebEventSchema, event, queryClient, [now, sinceYouLeft]);
    if (changed?.type !== "now.changed") return;
    const before = queryClient.getQueryData<Now>(now);
    // What is equal in both keeps its identity, as every query's data does.
    const after = queryClient.setQueryData<Now>(now, changed.now);
    if (
      before?.usageWindows !== after?.usageWindows ||
      before?.tokensToday !== after?.tokensToday
    ) {
      void queryClient.invalidateQueries({ queryKey: ROUTINES });
      void queryClient.invalidateQueries({ queryKey: EXPERIMENTS });
    }
    void queryClient.invalidateQueries({ queryKey: sinceYouLeft });
  },
  "notification.raised": (event, queryClient) => {
    const open = notificationQueries.open().queryKey;
    const raised = readEvent(notificationRaisedEnvelopeSchema, event, queryClient, [open]);
    if (raised === undefined) return;
    // One of a newer release's kinds or pointers is left out, as the list leaves it out.
    const read = notificationSchema.safeParse(raised.notification);
    if (!read.success) return;
    // Collapsed Outcomes take the place of the Outcome, or the collapse, shown before them.
    const notification = read.data;
    const { replaces } = raised;
    queryClient.setQueryData(open, (shown: Notification[] = []) =>
      shown.some(({ id }) => id === notification.id)
        ? shown
        : [...shown.filter(({ id }) => !replaces.includes(id)), notification],
    );
  },
  "notifications.cleared": (event, queryClient) => {
    const open = notificationQueries.open().queryKey;
    const cleared = readEvent(notificationsWebEventSchema, event, queryClient, [open]);
    if (cleared?.type !== "notifications.cleared") return;
    queryClient.setQueryData(open, (shown: Notification[] = []) =>
      shown.filter(({ id }) => !cleared.notificationIds.includes(id)),
    );
  },
};
