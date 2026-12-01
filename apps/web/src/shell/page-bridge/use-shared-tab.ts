import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  PageBridgeConnection,
  forgetThisTabsShare,
  sharedTabQueries,
  subscribeToThisTabsShare,
  thisTabsShareId,
} from "../../api/page-bridge.ts";
import { collectPageResult } from "./collectors.ts";
import { redactedRoute } from "./redaction.ts";

/** The id of the share this tab holds, undefined while it is shared with nobody. */
export function useThisTabsShareId(): string | undefined {
  return useSyncExternalStore(subscribeToThisTabsShare, thisTabsShareId);
}

/** This tab's share as the service lists it, undefined while there is none. */
export function useThisTabsShare() {
  const id = useThisTabsShareId();
  const shares = useQuery(sharedTabQueries.list());
  return shares.data?.sharedTabs.find((share) => share.id === id);
}

function pageNow(): { route: string; title: string } {
  return { route: redactedRoute(location), title: document.title.slice(0, 200) };
}

/**
 * Keeps this tab's socket for its share open while it has one: a reload finds the id in session
 * storage and attaches the same share. Tells the service where the page goes.
 */
export function useSharedTabConnection(): void {
  const id = useThisTabsShareId();
  const queryClient = useQueryClient();
  const router = useRouter();
  const connection = useRef<PageBridgeConnection>(undefined);
  const route = useRouterState({ select: (state) => state.location.href });
  useEffect(() => {
    if (id === undefined) return;
    const next = new PageBridgeConnection({
      sharedTabId: id,
      describePage: pageNow,
      collect: (request) =>
        collectPageResult(request, queryClient, (path) => router.navigate({ href: path })),
      onEnded: () => {
        forgetThisTabsShare();
        void queryClient.invalidateQueries({ queryKey: sharedTabQueries.list().queryKey });
      },
    });
    connection.current = next;
    next.start();
    const title = document.querySelector("title");
    const observer = title && new MutationObserver(() => next.pageChanged());
    if (title) observer?.observe(title, { childList: true, characterData: true, subtree: true });
    return () => {
      observer?.disconnect();
      next.stop();
      connection.current = undefined;
    };
  }, [id, queryClient, router]);
  const lastRoute = useRef(route);
  useEffect(() => {
    if (lastRoute.current === route) return;
    lastRoute.current = route;
    connection.current?.pageChanged();
  }, [route]);
}
