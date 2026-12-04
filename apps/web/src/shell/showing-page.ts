import { useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { useChat } from "./chat/use-chat.tsx";
import { closePagePanels, SHELL_PANELS_CLOSED } from "./side-panels.ts";

/**
 * On a phone a chosen page is shown whole: the chat drawer and the side panels that cover it
 * close first, as a navigation's close and never a Back over the page. A panel's own history
 * entry is replaced by the address shown, so Back returns to the page under it and never reopens
 * the panel.
 */
export function useShowingPage(): (to: string) => (event?: MouseEvent) => void {
  const router = useRouter();
  const chat = useChat();
  return (to) => (event) => {
    chat.closeToShowPage();
    closePagePanels();
    const { needsYou, activity } = router.state.location.search;
    if (needsYou === undefined && activity === undefined) return;
    event?.preventDefault();
    void router.navigate({
      to,
      search: (current) => ({ ...current, ...SHELL_PANELS_CLOSED }),
      replace: true,
    });
  };
}
