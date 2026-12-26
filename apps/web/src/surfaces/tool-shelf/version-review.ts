import { useNavigate } from "@tanstack/react-router";
import {
  shelfToolAccessEntry,
  type ShelfTool,
  type ShelfToolAccessKey,
  type ShelfToolAccessSetting,
  type ShelfToolAskedAccess,
  type ShelfToolBackground,
  type ShelfToolNamedSite,
  type ShelfToolVersion,
} from "@the-office/contracts";
import { shelfToolAsksWords } from "../../shell/shelf-tool-words.ts";

/** Whether an access lets the tool read something, which it could send on. */
export function isReading({ key }: { readonly key: ShelfToolAccessKey }): boolean {
  return shelfToolAccessEntry(key).isReading;
}

/** The setting an access starts at on a review: a create at Asked first. */
export function startingSetting(key: ShelfToolAccessKey): ShelfToolAccessSetting {
  return shelfToolAccessEntry(key).startsAt;
}

/** What of the version's access the tool is allowed now. */
export function allowedAlready(
  tool: ShelfTool,
  { asksFor }: ShelfToolVersion,
): readonly ShelfToolAskedAccess[] {
  return asksFor.filter(({ key }) => isAllowed(tool, key));
}

/** What the version asks for beyond what the tool is allowed now. */
export function askedBeyond(
  tool: ShelfTool,
  { asksFor }: ShelfToolVersion,
): readonly ShelfToolAskedAccess[] {
  return asksFor.filter(({ key }) => !isAllowed(tool, key));
}

/** The sites a version names that a held tool may not reach, or the whole internet when it names none. */
export function sitesBeyond(
  { sites: now }: ShelfTool,
  { sites: named }: ShelfToolVersion,
): readonly ShelfToolNamedSite[] | "whole-internet" {
  if (now === null) return [];
  if (named === null) return "whole-internet";
  return named.filter((asked) => !now.some(({ site, allowed }) => allowed && site === asked.site));
}

function isAllowed({ access }: ShelfTool, key: ShelfToolAccessKey): boolean {
  return access.some((given) => given.key === key && given.setting !== "off");
}

/** Whether a user reviews the version before it is used (spec 2.19, "A version that waits for you"). */
export function needsReview(tool: ShelfTool, version: ShelfToolVersion): boolean {
  if (version.number === tool.versionInUse) return false;
  return (
    version.number === tool.waitingVersion ||
    version.waitsFor.length > 0 ||
    askedBeyond(tool, version).length > 0 ||
    sitesBeyond(tool, version).length > 0
  );
}

/** The version that waits for the user, while there is one. */
export function waitingVersionOf(tool: ShelfTool): ShelfToolVersion | undefined {
  return tool.versions.find(({ number }) => number === tool.waitingVersion);
}

/** When and why The Office stopped its background part, while it is stopped. */
export function stopOf({
  backgroundState,
  background,
}: ShelfTool): NonNullable<ShelfToolBackground["stopped"]> | undefined {
  // One turned off since isn't stopped any more, whatever stopped it before.
  return backgroundState === "stopped" ? (background?.stopped ?? undefined) : undefined;
}

/** "It asks for your Ideas and the Stats figures.", or nothing when it asks for no more. */
export function asksForWords(tool: ShelfTool, version: ShelfToolVersion): string {
  const sites = sitesBeyond(tool, version);
  return shelfToolAsksWords(
    askedBeyond(tool, version).map(({ key }) => key),
    sites === "whole-internet" ? sites : sites.map(({ site }) => site),
  );
}

/** Opens a version's review over the tab shown, by the address. */
export function useOpenReview(): (version: number) => void {
  const navigate = useNavigate();
  return (version) =>
    void navigate({
      to: ".",
      search: (shown) => ({ ...shown, review: version }),
      resetScroll: false,
    });
}
