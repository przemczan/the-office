import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
} from "@the-office/contracts/shelf-tool-access-list";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import type { ShelfTool } from "./shelf-tool.js";

const ROWS_USING_TOKENS = SHELF_TOOL_ACCESS_KEYS.filter(
  (key) => shelfToolAccessEntry(key).needsTokenLimit,
);

/**
 * Refuses a tool that may do something that uses tokens, at Asked first too, with no daily token
 * limit set (spec §2.19.1, "The daily token limit").
 */
export function refuseWithoutTokenLimit({
  access,
  tokenLimit,
}: Pick<ShelfTool, "access" | "tokenLimit">): void {
  if (tokenLimit !== null) return;
  if (ROWS_USING_TOKENS.some((key) => access[key] !== undefined)) {
    throw new ShelfToolRefused(["Set a daily token limit first."]);
  }
}
