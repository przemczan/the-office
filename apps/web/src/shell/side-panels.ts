import { useRouter, useSearch } from "@tanstack/react-router";
import { layerDepthOf } from "@the-office/ui";
import { useCallback, useEffect } from "react";

/**
 * One side panel over the page at a time (spec §4): the Needs you panel, Activity and the
 * conversation's drawer each close the others as they open, and the chat drawer, which they cover,
 * closes all three as it opens. The shell's two panels live in the address; the page's own, the
 * conversation's drawer, says here how it closes while it is open.
 */

/** The address's part that closes the shell's panels over the page. */
export const SHELL_PANELS_CLOSED = { needsYou: undefined, activity: undefined } as const;

const pagePanelClosers = new Set<() => void>();

/** Closes the page's own side panel, if one is open. */
export function closePagePanels(): void {
  for (const close of pagePanelClosers) close();
}

/** While `open`, the page's own side panel closes as another side panel or the chat opens. */
export function usePagePanel(open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return;
    pagePanelClosers.add(close);
    return () => {
      pagePanelClosers.delete(close);
    };
  }, [open, close]);
}

/**
 * Closes the Needs you panel and Activity, in one move of the address and only when one is open,
 * so Back doesn't step through an address that changed nothing.
 */
export function useClosingShellPanels(): () => void {
  const router = useRouter();
  return useCallback(() => {
    const { needsYou, activity } = router.state.location.search;
    if (needsYou === undefined && activity === undefined) return;
    void router.navigate({
      to: ".",
      search: (current) => ({ ...current, ...SHELL_PANELS_CLOSED }),
      hash: true,
      resetScroll: false,
    });
  }, [router]);
}

/** The shell's two panels that live in the address. */
export type ShellPanel = "needsYou" | "activity";

/** What marks the history entry a panel opened in, so its × can go back to the page it covered. */
const PANEL_ENTRY_KEY = "shellPanelEntry";

const OTHER_PANEL: Record<ShellPanel, ShellPanel> = { needsYou: "activity", activity: "needsYou" };

export interface ShellPanelControls {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
}

/**
 * Opening the panel closes its sibling and the page's panel, and adds one history entry, marked as
 * the panel's. Closing goes back when the current entry is that one, or a layer's over it, so Back
 * after × doesn't open the panel again; when it isn't (the address was opened with the panel), it
 * closes with a replace.
 */
export function useShellPanel(panel: ShellPanel): ShellPanelControls {
  const router = useRouter();
  const isOpen = useSearch({ strict: false, select: (search) => search[panel] === true });
  const open = useCallback(() => {
    closePagePanels();
    const otherIsOpen = router.state.location.search[OTHER_PANEL[panel]] === true;
    void router.navigate({
      to: ".",
      search: (current) => ({ ...current, [panel]: true, [OTHER_PANEL[panel]]: undefined }),
      state: (current) => ({ ...current, [PANEL_ENTRY_KEY]: panel }),
      // The sibling's entry is the panel's to take over, so Back leaves both at once.
      replace: otherIsOpen,
    });
  }, [router, panel]);
  const close = useCallback(() => {
    // The history's own, which a layer's entry updates at once.
    const { state } = router.history.location;
    if (PANEL_ENTRY_KEY in state && state[PANEL_ENTRY_KEY] === panel) {
      // Past the entries a window opened from the panel left when its own action closed it.
      router.history.go(-(layerDepthOf(state) + 1));
      return;
    }
    void router.navigate({
      to: ".",
      search: (current) => ({ ...current, [panel]: undefined }),
      replace: true,
      resetScroll: false,
    });
  }, [router, panel]);
  return { isOpen, open, close };
}
