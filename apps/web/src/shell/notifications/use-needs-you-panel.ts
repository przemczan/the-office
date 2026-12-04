import { useShellPanel, type ShellPanelControls } from "../side-panels.ts";

/** Whether the Needs you panel is open over the page, and opening and closing it. */
export type NeedsYouPanelControls = ShellPanelControls;

/**
 * The panel lives in the address (`?needsYou=true`), so it opens over any page; opening it closes
 * the Activity panel and the conversation's drawer, one side panel at a time (side-panels.ts); the
 * chat drawer stays open under it on a wide screen and closes on a phone.
 */
export function useNeedsYouPanel(): NeedsYouPanelControls {
  return useShellPanel("needsYou");
}
