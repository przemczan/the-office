/**
 * The Office tools of the Authority group Read the page (spec 2.16), by name. The page bridge
 * registers them; Conversations only names them, so it never imports the page bridge. The contracts'
 * `READ_THE_PAGE_TOOLS` is the same list.
 */
export const READ_THE_PAGE_TOOL_NAMES = [
  "list_shared_tabs",
  "read_page",
  "read_console",
  "read_network",
  "page_performance",
  "read_app_state",
] as const;
