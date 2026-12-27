import {
  shelfToolAccessEntry,
  type ShelfTool,
  type ShelfToolAccessKey,
  type ShelfToolNamedSite,
  type ShelfToolVersion,
} from "@the-office/contracts";
import { SITES_IN_A_SENTENCE } from "../../shell/shelf-tool-words.ts";

const LIST_WORDS = new Intl.ListFormat("en", { type: "conjunction" });

/** Whether an access lets the tool read something, which it could send on. */
export function isReading({ key }: { readonly key: ShelfToolAccessKey }): boolean {
  return shelfToolAccessEntry(key).isReading;
}

/** The sites a tool may reach on the internet now; any at all with null. */
export function allowedSites({ sites }: Pick<ShelfTool, "sites">): readonly string[] | null {
  return sites && sites.filter(({ allowed }) => allowed).map(({ site }) => site);
}

/** The sites allowed that count for the version; null for the whole internet. */
export function sitesAllowedFor(
  tool: ShelfTool,
  { givenByItsMakers }: ShelfToolVersion,
): readonly string[] | null {
  return allowedSites(tool)?.filter((site) => !givenByItsMakers.sites.includes(site)) ?? null;
}

/** "2 sites" for a held tool. */
export function siteCountWords(tool: Pick<ShelfTool, "sites">): string | undefined {
  const count = allowedSites(tool)?.length;
  return count === undefined ? undefined : count === 1 ? "1 site" : `${count} sites`;
}

/** The sites once a version is in use with those of `added` allowed that it names anew. */
export function sitesWithVersion(
  tool: ShelfTool,
  version: ShelfToolVersion,
  added: readonly string[],
): readonly ShelfToolNamedSite[] | null {
  if (version.sites === null) return null;
  const allowed = sitesAllowedFor(tool, version);
  return version.sites.filter(
    ({ site }) => allowed === null || allowed.includes(site) || added.includes(site),
  );
}

/** "these 2 sites, and to no other", with their names unless there are many. */
export function sentToWords(sites: readonly string[]): {
  readonly where: string;
  readonly names: string;
} {
  if (sites.length === 0) return { where: "no site on the internet", names: "" };
  const these = sites.length === 1 ? "this site" : `these ${sites.length} sites`;
  return {
    where: `${these}, and to no other`,
    names: sites.length > SITES_IN_A_SENTENCE ? "" : LIST_WORDS.format(sites),
  };
}

/**
 * What stays open to a tool held to its sites while it may read anything (spec 2.19.1, "The ways
 * round it"); empty for one that reads nothing.
 */
export function openLimits(
  rows: readonly { readonly key: ShelfToolAccessKey }[],
  sites: readonly string[],
): readonly string[] {
  if (!rows.some(isReading)) return [];
  return [
    ...(sites.length > 0
      ? ["A site it names sees whatever the tool sends it, and may let others read it."]
      : []),
    ...(rows.some(({ key }) => key === "ask-people")
      ? ["Whoever it asks can search the web, so what it tells them can leave that way."]
      : []),
    "In a browser other than Chrome or Edge, its open page could pass on a few words at a time.",
    "What it reads is no secret from Agents, as they can read its log.",
  ];
}

export function waysOpenWords(count: number): string {
  return count === 1 ? "1 way stays open" : `${count} ways stay open`;
}
