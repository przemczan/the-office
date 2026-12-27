import { useNavigate } from "@tanstack/react-router";
import {
  shelfToolAccessEntry,
  type ShelfTool,
  type ShelfToolAccessSetting,
  type ShelfToolAskedAccess,
  type ShelfToolBackground,
  type ShelfToolNamedSite,
  type ShelfToolSchedule,
  type ShelfToolVersion,
} from "@the-office/contracts";
import { shelfToolAsksWords } from "../../shell/shelf-tool-words.ts";
import { sitesAllowedFor } from "./named-sites.ts";
import { isSameSchedule } from "./schedule-words.ts";

/** The setting an access starts at on a review: a create at Asked first, Files at what is asked. */
export function startingSetting({ key, asks }: ShelfToolAskedAccess): ShelfToolAccessSetting {
  return asks ?? shelfToolAccessEntry(key).startsAt;
}

/**
 * The times a review starts with, null for a version without: the users' own where they set others
 * than were suggested, else what this version suggests.
 */
export function startingTimes(
  { schedule }: ShelfTool,
  { suggestedSchedule }: ShelfToolVersion,
): ShelfToolSchedule | null {
  if (suggestedSchedule === null || schedule === null) return suggestedSchedule;
  return isSameSchedule(schedule.times, schedule.suggested) ? suggestedSchedule : schedule.times;
}

/** What of the version's access the tool is allowed now. */
export function allowedAlready(
  tool: ShelfTool,
  version: ShelfToolVersion,
): readonly ShelfToolAskedAccess[] {
  return version.asksFor.filter((asked) => isAllowed(tool, version, asked));
}

/** What the version asks for beyond what the tool is allowed now. */
export function askedBeyond(
  tool: ShelfTool,
  version: ShelfToolVersion,
): readonly ShelfToolAskedAccess[] {
  return version.asksFor.filter((asked) => !isAllowed(tool, version, asked));
}

/** The sites a version names that a held tool may not reach, or the whole internet when it names none. */
export function sitesBeyond(
  tool: ShelfTool,
  version: ShelfToolVersion,
): readonly ShelfToolNamedSite[] | "whole-internet" {
  const allowed = sitesAllowedFor(tool, version);
  if (allowed === null) return [];
  if (version.sites === null) return "whole-internet";
  return version.sites.filter(({ site }) => !allowed.includes(site));
}

/**
 * Whether it is allowed now, by no maker of the version's own. Read only allowed isn't enough for a
 * version that asks for Read and write.
 */
function isAllowed(
  { access }: ShelfTool,
  { givenByItsMakers }: ShelfToolVersion,
  { key, asks }: ShelfToolAskedAccess,
): boolean {
  if (givenByItsMakers.access.includes(key)) return false;
  return access.some(
    ({ key: given, setting }) =>
      given === key && setting !== "off" && !(asks === "read-and-write" && setting === "read-only"),
  );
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
