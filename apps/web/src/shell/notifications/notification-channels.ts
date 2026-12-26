import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Notification } from "@the-office/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { notificationQueries } from "../../api/notifications.ts";
import { dutyQueries, roleQueries } from "../../api/people.ts";
import { projectQueries } from "../../api/projects.ts";
import { taskQueries } from "../../api/work.ts";
import {
  useEventStreamStatus,
  useEventStreamSubscriptions,
} from "../../api/event-stream-provider.tsx";
import { DesktopChannel } from "./desktop-channel.ts";
import { useInAppChannel } from "./in-app-channel.tsx";
import type { NotificationChannel, ShownNotification } from "./notification-channel.ts";
import { useNeedsYouTab } from "./needs-you-tab.ts";
import {
  aboutLine,
  notificationLineOf,
  personOf,
  serviceDown,
  linkOf,
  targetOf,
} from "./notification-words.ts";
import { useOpenToolMessage } from "./tool-message-opener.tsx";
import { siteOpenedBy } from "./tool-message-words.ts";
import { useMuteTool } from "./use-mute-tool.ts";

/**
 * Brings each Notification to its channels as it is raised, and takes it off them as it clears
 * (spec §2.7): to the desktop while the tab isn't focused and the desktop is routed and allowed,
 * otherwise as an in-app toast. Those open when the page loads, or raised while the page was out of
 * touch and read as the event stream subscribes again, are not shown: the first read after each
 * subscription is the new baseline.
 */
export function useNotificationChannels(): void {
  const { data: open, dataUpdatedAt } = useQuery(notificationQueries.open());
  const roles = useQuery(roleQueries.list()).data;
  // Read while the service answers, so Service down knows who speaks once it doesn't.
  const duties = useQuery(dutyQueries.list()).data;
  const routing = useQuery(notificationQueries.routing()).data;
  const subscriptions = useEventStreamSubscriptions();
  const reconnecting = useEventStreamStatus() === "reconnecting";
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const openToolMessage = useOpenToolMessage();
  const muteTool = useMuteTool();
  const inApp = useInAppChannel();
  const [desktop] = useState(() => new DesktopChannel());
  const all = useMemo(
    () =>
      open === undefined
        ? undefined
        : reconnecting
          ? [...open, serviceDown(duties, roles, routing)]
          : open,
    [open, reconnecting, duties, roles, routing],
  );
  // Each open Notification's id, with a token for the time it was raised.
  const raised = useRef<ReadonlyMap<string, symbol> | undefined>(undefined);
  // The subscription last seen and, from it until the next read, when the open Notifications were
  // last read before it: the subscription refetches them, and that read is a baseline.
  const seen = useRef({ subscriptions, staleSince: undefined as number | undefined });

  useEffect(() => {
    if (seen.current.subscriptions !== subscriptions) {
      // With no baseline yet, the first read is one anyway: nothing read before is stale.
      const staleSince = raised.current === undefined ? undefined : dataUpdatedAt;
      seen.current = { subscriptions, staleSince };
    }
    if (all === undefined) return;
    const { staleSince } = seen.current;
    const rebaselining = staleSince !== undefined && dataUpdatedAt > staleSince;
    if (rebaselining) seen.current = { subscriptions, staleSince: undefined };
    const before = rebaselining ? undefined : raised.current;
    const kept = raised.current;
    const now = new Map(all.map(({ id }) => [id, kept?.get(id) ?? Symbol(id)]));
    raised.current = now;
    if (before === undefined) {
      // A baseline shows nothing, but takes off what cleared since the one before.
      for (const id of kept?.keys() ?? []) {
        if (now.has(id)) continue;
        inApp.clear(id);
        desktop.clear(id);
      }
      return;
    }
    const showWhenReady = async (notification: Notification): Promise<void> => {
      const raising = now.get(notification.id);
      const toShow = await shownNotification(notification, queryClient, {
        open: (target) => void navigate(target),
        openToolMessage,
        muteTool,
      });
      // Cleared while its words loaded, its clear came before the show and would never come again;
      // raised again meanwhile, that raising shows it.
      if (raised.current?.get(notification.id) !== raising) return;
      channelFor(notification, inApp, desktop)?.show(toShow);
    };
    for (const notification of all) {
      if (!before.has(notification.id)) void showWhenReady(notification);
    }
    for (const id of before.keys()) {
      if (now.has(id)) continue;
      inApp.clear(id);
      desktop.clear(id);
    }
  }, [
    all,
    dataUpdatedAt,
    subscriptions,
    queryClient,
    navigate,
    openToolMessage,
    muteTool,
    inApp,
    desktop,
  ]);
}

/**
 * The browser's channel for it, if any; the phone is the service's to push to. Inside quiet hours
 * the desktop is held and the toast shows instead.
 */
function channelFor(
  { channels, held }: Notification,
  inApp: NotificationChannel,
  desktop: DesktopChannel,
): NotificationChannel | undefined {
  if (channels.includes("desktop") && !held.includes("desktop") && desktop.takesNow()) {
    return desktop;
  }
  return channels.includes("in-app") ? inApp : undefined;
}

/** What a shown Notification does once the user presses it. */
interface NotificationActions {
  readonly open: (target: ReturnType<typeof targetOf>) => void;
  readonly openToolMessage: ReturnType<typeof useOpenToolMessage>;
  readonly muteTool: ReturnType<typeof useMuteTool>;
}

/** Who speaks, the line and what it is about, read from the queries the page already keeps. */
async function shownNotification(
  notification: Notification,
  queryClient: QueryClient,
  { open, openToolMessage, muteTool }: NotificationActions,
): Promise<ShownNotification> {
  const { id, line, pointsTo } = notification;
  if (pointsTo.kind === "tool-message") {
    const { tool, opens } = pointsTo;
    return {
      id,
      person: undefined,
      tool: { face: tool, mute: () => muteTool(tool) },
      line,
      about: siteOpenedBy(opens),
      open: () => openToolMessage({ id, tool, opens }),
    };
  }
  const [roles, projects, task] = await Promise.all([
    queryClient.ensureQueryData(roleQueries.list()).catch(() => undefined),
    queryClient.ensureQueryData(projectQueries.list()).catch(() => undefined),
    "taskId" in pointsTo && pointsTo.taskId !== undefined
      ? queryClient.ensureQueryData(taskQueries.one(pointsTo.taskId)).catch(() => undefined)
      : undefined,
  ]);
  return {
    id,
    person: personOf(notification, roles),
    line: notificationLineOf(line, notification),
    about: aboutLine(
      task ?? ("projectId" in pointsTo ? { projectId: pointsTo.projectId } : undefined),
      projects,
    ),
    link: linkOf(notification),
    open: () => open(targetOf(notification)),
  };
}

/**
 * Where the channels run, beside the tab's count of Needs you: inside the shell's ToastProvider,
 * rendering nothing of its own.
 */
export function NotificationChannels(): null {
  useNotificationChannels();
  useNeedsYouTab();
  return null;
}
