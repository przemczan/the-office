/** What a share allows the Thread's person to do with the tab; read, or read and write (operate access). */
export type SharedTabAccess = "read" | "read-and-write";

/** How long a share waits for its tab's socket after it closed, so a reload or a network blip keeps it. */
export const SHARED_TAB_RECONNECT_MS = 30_000;

/** The Thread a tab is shared with, as the record keeps it. */
export interface SharedThread {
  readonly id: string;
  readonly kind: "chat" | "task";
  readonly title: string;
  /** The page that opens the Thread. */
  readonly path: string;
}

/** Whether the tab's socket is open, or the share waits for it within the reconnect window. */
export type SharedTabState = "open" | "reconnecting";

/** Why a share ended, for the Thread's line and the user's page. */
export type SharedTabEndedWhy = "stopped" | "tab-closed" | "signed-out" | "service-stopped";

/** One tab of the web app shared with one Thread (spec 2.16); kept in memory only. */
export interface SharedTab {
  readonly id: string;
  readonly userId: string;
  readonly userName: string;
  /** The signed-in device the tab is on: only its socket may attach. */
  readonly signedInDeviceId: string;
  readonly thread: SharedThread;
  readonly access: SharedTabAccess;
  readonly startedAt: Date;
  readonly route: string | null;
  readonly pageTitle: string | null;
  readonly state: SharedTabState;
}

/** The words of the line a Thread shows when its tab was shared. */
export function sharedLine(
  userName: string,
  route: string | null,
  access: SharedTabAccess,
): string {
  const shared =
    access === "read-and-write"
      ? `${userName} shared a tab with operate access`
      : `${userName} shared a tab with this Thread`;
  return route === null || route === "" ? `${shared}.` : `${shared}: ${route}`;
}

/** The words of the line a Thread shows when its share ended. */
export function endedLine(why: SharedTabEndedWhy): string {
  switch (why) {
    case "stopped":
      return "The user stopped sharing the tab.";
    case "tab-closed":
      return "The shared tab was closed.";
    case "signed-out":
      return "The shared tab was signed out.";
    case "service-stopped":
      return "The Office stopped, which ended the tab's share.";
  }
}

/** What the user reads on their page when a share ended. */
export function endedReason(why: SharedTabEndedWhy): string {
  return why === "stopped" ? "Sharing stopped." : endedLine(why);
}
