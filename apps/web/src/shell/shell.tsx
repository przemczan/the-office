import { Outlet, useMatches, useRouter } from "@tanstack/react-router";
import { BackClosesProvider, browserHistoryLayers } from "@the-office/ui";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { AccountAppearance } from "./account-appearance.tsx";
import { ActivityPanel } from "./activity/activity-panel.tsx";
import { useSharedTabConnection } from "./page-bridge/use-shared-tab.ts";
import { ChatDrawer } from "./chat/chat-drawer.tsx";
import { useChatDrawerLayout } from "./chat/chat-drawer-width.ts";
import { ChatProvider, useChat } from "./chat/use-chat.tsx";
import { DecisionDraftsProvider } from "./conversation/decision-drafts.tsx";
import { useRunRelays } from "./devices/run-relays.ts";
import { HandoverNotesProvider } from "./conversation/handover-notes.tsx";
import { ThreadDraftsProvider } from "./conversation/thread-drafts.tsx";
import { FilesSpaceProgressProvider } from "./files-spaces/files-space-progress-provider.tsx";
import { FireAlarmReviewProvider } from "./fire-alarm/fire-alarm-review.tsx";
import { NeedsYouPanel } from "./notifications/needs-you-panel.tsx";
import { NotificationChannels } from "./notifications/notification-channels.ts";
import { ToolMessageOpenerProvider } from "./notifications/tool-message-opener.tsx";
import { useMotionWhenSeen } from "./motion-when-seen.ts";
import { PageHeadingProvider, usePageHeadingState } from "./page-heading.tsx";
import { Rail } from "./rail.tsx";
import "./shell.css";
import { StatusStrip } from "./status-strip.tsx";
import { TabBar } from "./tab-bar.tsx";
import { ToastProvider } from "./toasts.tsx";
import { TopBar } from "./top-bar.tsx";
import { usePageScrollReset } from "./use-page-scroll-reset.ts";
import { useOnScreenKeyboard } from "./on-screen-keyboard.ts";
import { useReportingActivity } from "./user-activity.ts";

/** Shell A3 · Desk: the frame every surface opens in. A phone gets the tab bar in the rail's place. */
export function Shell(): ReactNode {
  useReportingActivity();
  useMotionWhenSeen();
  useOnScreenKeyboard();
  const router = useRouter();
  const historyLayers = useMemo(() => browserHistoryLayers(() => router.history.flush()), [router]);
  return (
    <BackClosesProvider layers={historyLayers}>
      <ToastProvider>
        <AccountAppearance />
        {/* Over every page: uploads, moves and copies go on while the user moves around. */}
        <FilesSpaceProgressProvider>
          <HandoverNotesProvider>
            <ThreadDraftsProvider>
              <DecisionDraftsProvider>
                <ChatProvider>
                  <ToolMessageOpenerProvider>
                    <FireAlarmReviewProvider>
                      <ShellFrame />
                    </FireAlarmReviewProvider>
                    <NeedsYouPanel />
                    <ActivityPanel />
                    <NotificationChannels />
                  </ToolMessageOpenerProvider>
                </ChatProvider>
              </DecisionDraftsProvider>
            </ThreadDraftsProvider>
          </HandoverNotesProvider>
        </FilesSpaceProgressProvider>
      </ToastProvider>
    </BackClosesProvider>
  );
}

function ShellFrame(): ReactNode {
  useRunRelays();
  // Always mounted, so a share stays connected while the chat drawer is closed (spec 2.16).
  useSharedTabConnection();
  const routeTitle = useMatches({ select: (matches) => matches.at(-1)?.staticData.title });
  const [pageHeading, setPageHeading] = usePageHeadingState();
  const page = usePageScrollReset();
  const chat = useChat();
  const { place, width } = useChatDrawerLayout();
  const chatCovers = chat.isOpen && place !== "fills" ? width : 0;
  return (
    <div
      className="shell"
      style={
        {
          "--chat-drawer-width": `${width}px`,
          "--chat-drawer-covers": `${chatCovers}px`,
        } as CSSProperties
      }
    >
      <Rail />
      <TopBar
        title={pageHeading?.title ?? routeTitle}
        crumb={pageHeading?.crumb}
        parent={pageHeading?.parent}
        back={pageHeading?.back}
      />
      <StatusStrip />
      <main ref={page} className="shell-main">
        <PageHeadingProvider setPageHeading={setPageHeading}>
          <Outlet />
        </PageHeadingProvider>
      </main>
      <TabBar />
      <ChatDrawer />
    </div>
  );
}
