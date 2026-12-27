import {
  SHELF_TOOL_TOKEN_LIMIT_START,
  shelfToolAccessEntry,
  shelfToolTokenLimitSchema,
  type ShelfTool,
  type ShelfToolAccessKey,
  type ShelfToolAccessSetting,
} from "@the-office/contracts";
import { dayLineWords } from "../../shell/time.ts";

/** "200,000". */
export function tokenCountWords(tokens: number): string {
  return tokens.toLocaleString("en-US");
}

/** The limit a field starts at: the tool's own, or the usual one before it has any. */
export function startingLimit({ tokenLimit }: Pick<ShelfTool, "tokenLimit">): number {
  return tokenLimit ?? SHELF_TOOL_TOKEN_LIMIT_START;
}

/** Whether one of the rows not Off uses tokens, so the tool needs a daily token limit. */
export function needTokenLimit(
  rows: readonly {
    readonly key: ShelfToolAccessKey;
    readonly setting: ShelfToolAccessSetting;
  }[],
): boolean {
  return rows.some(
    ({ key, setting }) => setting !== "off" && shelfToolAccessEntry(key).needsTokenLimit,
  );
}

/** What was typed, as a limit, or why it is none. */
export function limitTyped(
  text: string,
): { readonly limit: number; readonly problem?: never } | { readonly problem: string } {
  const digits = text.replace(/[\s,]/g, "");
  if (digits === "") return { problem: "Set a daily token limit." };
  if (!/^\d+$/.test(digits)) {
    return { problem: "A daily token limit is a whole number of tokens." };
  }
  const { data, error } = shelfToolTokenLimitSchema.safeParse(Number(digits));
  return data === undefined
    ? { problem: error?.issues[0]?.message ?? "This limit can't be set." }
    : { limit: data };
}

/** "Started yesterday", of what started on an earlier office day than today's. */
export function startedEarlierWords(startedAt: string): string {
  const day = dayLineWords(startedAt);
  // The office's day may have turned while the browser's hasn't.
  if (day === "Today") return "Started before the day turned";
  return day === "Yesterday" ? "Started yesterday" : `Started on ${day}`;
}
