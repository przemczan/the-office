import { lineProblems, type UserMention } from "./shelf-tool.js";
import { ToolCallRefused } from "./tool-call.js";

/** The longest line a tool's Notification has (spec §2.19.1, "Notifications"). */
export const NOTIFICATION_LENGTH = 200;
/** How many a tool sends in an office day. */
export const NOTIFICATIONS_A_DAY = 20;
/** The longest address a tool may have The Office open. */
export const ADDRESS_LENGTH = 2_000;

/** A record a tool opens in The Office, by its id. */
export interface OpenedRecord {
  readonly kind: "task" | "idea" | "initiative";
  readonly id: string;
}

/** What pressing a tool's Notification opens; a file by its path in the tool's own folder. */
export type NotificationOpens =
  | { readonly kind: "tool" }
  | { readonly kind: "file"; readonly path: string }
  | OpenedRecord
  | { readonly kind: "address"; readonly address: string };

/** The calls that tell the users something or open something for one (spec §2.19.1). */
export type ToolTellingCall =
  | { readonly call: "notify"; readonly text: string; readonly opens: NotificationOpens }
  | { readonly call: "open-record"; readonly record: OpenedRecord };

/** One Notification in the tool's record. */
export interface ToolNotificationEntry {
  readonly id: string;
  readonly toolId: string;
  readonly version: number;
  /** Null for one sent in the background. */
  readonly openedBy: UserMention | null;
  readonly text: string;
  readonly opens: NotificationOpens;
  readonly at: Date;
}

/** The text trimmed, refused when it isn't one line that fits. */
export function notificationText(given: string): string {
  const text = given.trim();
  const problems = lineProblems("The Notification's text", text, NOTIFICATION_LENGTH);
  if (problems.length > 0) throw new ToolCallRefused("wrong-call", problems.join(" "));
  return text;
}

export function refuseBadAddress(address: string): void {
  if (address.length > ADDRESS_LENGTH) {
    throw new ToolCallRefused("limit", `An address is at most ${ADDRESS_LENGTH} characters.`);
  }
  if (!URL.canParse(address) || new URL(address).protocol !== "https:") {
    throw new ToolCallRefused(
      "wrong-call",
      "A Notification opens an address that starts https://.",
    );
  }
}
