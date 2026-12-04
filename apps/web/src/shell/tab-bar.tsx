import { useLinkProps, useRouterState } from "@tanstack/react-router";
import { Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ChatMark, useChatToggle } from "./chat/chat-button.tsx";
import { useChat } from "./chat/use-chat.tsx";
import { MoreSheet } from "./more-sheet.tsx";
import { useNeedsYou } from "./notifications/use-needs-you.ts";
import { useNeedsYouPanel } from "./notifications/use-needs-you-panel.ts";
import { useShowingPage } from "./showing-page.ts";
import { ACCOUNT_PATH, isOnSurface, SETTINGS, SURFACES, type Surface } from "./surfaces.ts";
import { SectionSheet, useSectionPage, useSectionSheet } from "./section-sheet.tsx";

const TAB_ICON_SIZE = 20;

/** The surfaces More holds: lit while the page is one of them, or Account. */
function isOnMore(pathname: string): boolean {
  return (
    pathname === ACCOUNT_PATH ||
    pathname.startsWith(`${ACCOUNT_PATH}/`) ||
    [...SURFACES, SETTINGS].some(
      (surface) => surface.phone === "more" && isOnSurface(surface, pathname),
    )
  );
}

function TabFace({ icon, children }: { readonly icon: ReactNode; readonly children?: ReactNode }) {
  return (
    <span className="shell-tab-icon">
      {icon}
      {children}
    </span>
  );
}

/**
 * The phone's bottom bar, in the rail's place under 600px: Now, Work, Chat, Needs you and More,
 * five equal tabs. Chat and Needs you open their drawer and panel; More opens a sheet, and so does
 * Work while a Work section shows (the section sheet). They work like radio buttons: one view shows,
 * and its tab alone is lit.
 */
export function TabBar(): ReactNode {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [moreOpen, setMoreOpen] = useState(false);
  const chatOpen = useChat().isOpen;
  const needsYouOpen = useNeedsYouPanel().isOpen;
  // A drawer, panel or sheet covers the page, so the page's own tab is not the one lit.
  const sectionSheet = useSectionSheet();
  const pageShown = !chatOpen && !needsYouOpen && !moreOpen && !sectionSheet.isOpen;
  return (
    <nav className="shell-tabs" aria-label="Tab bar">
      {SURFACES.filter(({ phone }) => phone === "tab").map((surface) => (
        <SurfaceTab key={surface.to} surface={surface} pathname={pathname} lit={pageShown} />
      ))}
      {/* A sheet opens over the drawer or panel, and is then the view lit alone. */}
      <ChatTab lit={chatOpen && !moreOpen && !sectionSheet.isOpen} />
      <NeedsYouTab lit={needsYouOpen && !moreOpen && !sectionSheet.isOpen} />
      <button
        type="button"
        className="shell-tab"
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        aria-current={
          moreOpen || ((pageShown || sectionSheet.isOpen) && isOnMore(pathname))
            ? "page"
            : undefined
        }
        onClick={() => setMoreOpen(true)}
      >
        <TabFace icon={<Icon name="ellipsis" size={TAB_ICON_SIZE} />} />
        More
      </button>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
      <SectionSheet />
    </nav>
  );
}

function SurfaceTab({
  surface,
  pathname,
  lit,
}: {
  readonly surface: Surface;
  readonly pathname: string;
  readonly lit: boolean;
}): ReactNode {
  const showPage = useShowingPage();
  const sectionSheet = useSectionSheet();
  const sectionPage = useSectionPage();
  // The router's Link lights itself on its own page; this tab is lit only while the page shows.
  const link = useLinkProps({ to: surface.to });
  const opensSheet = sectionPage?.surface === surface;
  if (opensSheet && (lit || sectionSheet.isOpen)) {
    return (
      <button
        type="button"
        className="shell-tab"
        aria-haspopup="dialog"
        aria-expanded={sectionSheet.isOpen}
        aria-current="page"
        onClick={sectionSheet.open}
      >
        <TabFace icon={<Icon name={surface.icon} size={TAB_ICON_SIZE} />} />
        {surface.label}
      </button>
    );
  }
  return (
    <a
      {...link}
      className="shell-tab"
      aria-current={lit && isOnSurface(surface, pathname) ? "page" : undefined}
      onClick={(event) => {
        showPage(surface.to)(event);
        if (!event.defaultPrevented) link.onClick?.(event);
      }}
    >
      <TabFace icon={<Icon name={surface.icon} size={TAB_ICON_SIZE} />} />
      {surface.label}
    </a>
  );
}

function ChatTab({ lit }: { readonly lit: boolean }): ReactNode {
  const { look, words, isOpen, toggle, openerProps } = useChatToggle();
  return (
    <button
      {...openerProps}
      type="button"
      className="shell-tab"
      aria-label={words}
      aria-expanded={isOpen}
      aria-current={lit ? "page" : undefined}
      onClick={isOpen ? undefined : toggle}
    >
      <TabFace icon={<ChatMark look={look} />} />
      Chat
    </button>
  );
}

function NeedsYouTab({ lit }: { readonly lit: boolean }): ReactNode {
  const panel = useNeedsYouPanel();
  const count = useNeedsYou()?.shown.length ?? 0;
  return (
    <button
      type="button"
      className="shell-tab"
      aria-label={count > 0 ? `Needs you: ${count}` : "Needs you"}
      aria-expanded={panel.isOpen}
      aria-current={lit ? "page" : undefined}
      onClick={panel.isOpen ? undefined : panel.open}
    >
      <TabFace icon={<Icon name="hand" size={TAB_ICON_SIZE} />}>
        {count > 0 && (
          <span className="shell-tab-count" aria-hidden="true">
            {count}
          </span>
        )}
      </TabFace>
      Needs you
    </button>
  );
}
