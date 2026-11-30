import { useShellPanel, type ShellPanelControls } from "../side-panels.ts";

/** Whether the Activity panel is open over the page, and opening and closing it. */
export type ActivityPanelControls = ShellPanelControls;

/**
 * The panel lives in the address (`?activity=true`), so it opens over any page; opening it closes
 * the Needs you panel and the conversation's drawer, one side panel at a time (side-panels.ts); the
 * chat drawer stays open under it.
 */
export function useActivityPanel(): ActivityPanelControls {
  return useShellPanel("activity");
}
