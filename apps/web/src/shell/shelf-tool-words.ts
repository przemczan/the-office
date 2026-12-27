import {
  SHELF_TOOL_ACCESS_LIST,
  shelfToolAccessEntry,
  type ShelfToolAccessKey,
  type ShelfToolMakerLack,
} from "@the-office/contracts";

/** "1 file changed", "3 files changed", as a Tool version's row and its chat card say it. */
export function filesChangedWords(count: number): string {
  return `${count === 1 ? "1 file" : `${count} files`} changed`;
}

/** "200,000". */
export function tokenCountWords(tokens: number): string {
  return tokens.toLocaleString("en-US");
}

/** One access as it fits after "It asks for": "your Tasks". */
export function shelfToolAccessLabel(key: ShelfToolAccessKey): string {
  return shelfToolAccessEntry(key).label;
}

/** What a version could do that its maker may not, as it fits after "may not": "reach the internet". */
export function shelfToolLackWords(lack: ShelfToolMakerLack): string {
  switch (lack) {
    case "web":
      return "reach the internet";
    case "secrets":
      return "use your secrets";
    default:
      return SHELF_TOOL_ACCESS_LIST[lack].maker.lacks;
  }
}

/** The most sites a sentence names one by one. */
export const SITES_IN_A_SENTENCE = 3;
const LIST_WORDS = new Intl.ListFormat("en", { type: "conjunction" });

/** What a version asks for beyond what is allowed, in a sentence or two; empty when it asks for no more. */
export function shelfToolAsksWords(
  asksFor: readonly ShelfToolAccessKey[],
  asksForSites: readonly string[] | "whole-internet",
): string {
  const access = LIST_WORDS.format(asksFor.map(shelfToolAccessLabel));
  if (asksForSites === "whole-internet") {
    const internet = "asks for the whole internet, as it names no sites any more.";
    return asksFor.length > 0 ? `It asks for ${access}. It also ${internet}` : `It ${internet}`;
  }
  if (asksForSites.length === 0) return asksFor.length > 0 ? `It asks for ${access}.` : "";
  const sites =
    asksForSites.length > SITES_IN_A_SENTENCE
      ? `${asksForSites.length} new sites`
      : LIST_WORDS.format(asksForSites);
  const send = `to send things to ${sites}.`;
  return asksFor.length > 0 ? `It asks for ${access}, and ${send}` : `It asks ${send}`;
}
