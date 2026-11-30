import { Link, useRouterState } from "@tanstack/react-router";
import { Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ChatMark, useChatToggle } from "./chat/chat-button.tsx";
import { MoreSheet } from "./more-sheet.tsx";
import { useNeedsYou } from "./notifications/use-needs-you.ts";
import { useNeedsYouPanel } from "./notifications/use-needs-you-panel.ts";
import { ACCOUNT_PATH, isOnSurface, SETTINGS, SURFACES, type Surface } from "./surfaces.ts";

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
 * five equal tabs. Chat and Needs you open their drawer and panel; More opens a sheet.
 */
export function TabBar(): ReactNode {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <nav className="shell-tabs" aria-label="Tab bar">
      {SURFACES.filter(({ phone }) => phone === "tab").map((surface) => (
        <SurfaceTab key={surface.to} surface={surface} pathname={pathname} />
      ))}
      <ChatTab />
      <NeedsYouTab />
      <button
        type="button"
        className="shell-tab"
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        aria-current={!moreOpen && isOnMore(pathname) ? "page" : undefined}
        onClick={() => setMoreOpen(true)}
      >
        <TabFace icon={<Icon name="ellipsis" size={TAB_ICON_SIZE} />} />
        More
      </button>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
    </nav>
  );
}

function SurfaceTab({
  surface,
  pathname,
}: {
  readonly surface: Surface;
  readonly pathname: string;
}): ReactNode {
  return (
    <Link
      to={surface.to}
      className="shell-tab"
      aria-current={isOnSurface(surface, pathname) ? "page" : undefined}
    >
      <TabFace icon={<Icon name={surface.icon} size={TAB_ICON_SIZE} />} />
      {surface.label}
    </Link>
  );
}

function ChatTab(): ReactNode {
  const { look, words, isOpen, toggle, openerProps } = useChatToggle();
  return (
    <button
      {...openerProps}
      type="button"
      className="shell-tab"
      aria-label={words}
      aria-expanded={isOpen}
      onClick={toggle}
    >
      <TabFace icon={<ChatMark look={look} />} />
      Chat
    </button>
  );
}

function NeedsYouTab(): ReactNode {
  const panel = useNeedsYouPanel();
  const count = useNeedsYou()?.shown.length ?? 0;
  return (
    <button
      type="button"
      className="shell-tab"
      aria-label={count > 0 ? `Needs you: ${count}` : "Needs you"}
      aria-expanded={panel.isOpen}
      onClick={panel.isOpen ? panel.close : panel.open}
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
