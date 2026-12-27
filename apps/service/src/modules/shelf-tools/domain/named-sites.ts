import { isIP } from "node:net";
import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
} from "@the-office/contracts/shelf-tool-access-list";
import { ShelfToolRefused } from "./shelf-tool-refused.js";

/** The internet sites a version names, each with the tool's reason; null for one that names none. */
export type NamedSites = Readonly<Record<string, string>> | null;

/** The sites a tool may reach: these alone, or any on the internet with null (spec §2.19.1, "Named sites"). */
export type AllowedSites = readonly string[] | null;

export const NAMED_SITES = 20;
const SITE_NAME_LENGTH = 253;
/** Names only a home network answers to. */
const HOME_NAME = /^[^.]+$|\.(?:local|lan|internal|home\.arpa)$/;

/** Whether an access lets a tool read private things, so a version asking for it names its sites. */
export type IsPrivateReading = (key: string) => boolean;

export const isPrivateReading: IsPrivateReading = (key) =>
  SHELF_TOOL_ACCESS_KEYS.some((each) => each === key && shelfToolAccessEntry(each).isPrivate);

/** Every problem with the names of `sites`; their reasons are checked with the declaration's others. */
export function siteNameProblems(sites: readonly string[]): string[] {
  return [
    ...(sites.length > NAMED_SITES
      ? [`A tool names at most ${NAMED_SITES} sites, and this one names ${sites.length}.`]
      : []),
    ...sites.flatMap((site) => {
      const problem = siteNameProblem(site);
      return problem === undefined ? [] : [`"sites" names "${site}". ${problem}`];
    }),
  ];
}

function siteNameProblem(site: string): string | undefined {
  if (!URL.canParse(`https://${site}`) || /[/?#@\\\s*]/.test(site)) {
    return "A site is one exact host name, such as api.example.com: no https://, path or pattern.";
  }
  const address = new URL(`https://${site}`);
  if (isIpAddress(address.hostname)) return "A site is a host name, never an IP address.";
  if (!address.hostname.includes(".")) return "A site's name has a dot, as in api.example.com.";
  if (address.hostname.length > SITE_NAME_LENGTH) return "The name is too long for a site's.";
  // Written as it is sent, so the user reads the name a request goes to, and each site once.
  return siteOf(address) === site ? undefined : `Write it as it is sent: "${siteOf(address)}".`;
}

/** The site of an address, as a declaration names it: its host, with a port that isn't the scheme's own. */
export function siteOf({ host }: URL): string {
  return host.replace(/\.+(?=:\d+$|$)/, "");
}

/** Whether a tool held to `allowed` may reach the address, by `https` alone. */
export function isAllowedSite(allowed: AllowedSites, address: URL): boolean {
  return allowed === null || (address.protocol === "https:" && allowed.includes(siteOf(address)));
}

/** Whether the address is written as a device of the home network's: only a lookup tells whether it is one. */
export function isWrittenAsHome({ hostname }: URL): boolean {
  return isIpAddress(hostname) || HOME_NAME.test(hostname.replace(/\.+$/, ""));
}

export function isIpAddress(hostname: string): boolean {
  return isIP(hostname.replace(/^\[(.*)\]$/, "$1")) !== 0;
}

/** What a version asks for beyond the sites allowed: some more, or the whole internet. */
export type SitesBeyond = readonly string[] | "whole-internet";

export function sitesBeyond(named: NamedSites, allowed: AllowedSites): SitesBeyond {
  if (allowed === null) return [];
  if (named === null) return "whole-internet";
  return Object.keys(named).filter((site) => !allowed.includes(site));
}

/**
 * The sites a tool may reach once a version is in use and the user chose none: never one more than
 * before. The first version to name any holds the tool to them; one that names none leaves it held.
 */
export function sitesInUse(named: NamedSites, allowed: AllowedSites): AllowedSites {
  if (named === null) return allowed;
  if (allowed === null) return Object.keys(named);
  return allowed.filter((site) => named[site] !== undefined);
}

/** What a user sets on the Access tab: one site, allowed or not, or the whole internet. */
export type SitesChange = { readonly site: string; readonly allowed: boolean } | "whole-internet";

/** The sites a tool may reach once the user set one of them, the others as they are now. */
export function changedSites(
  named: NamedSites,
  allowed: AllowedSites,
  change: SitesChange,
  version: number,
): AllowedSites {
  if (change === "whole-internet") return chosenSites(named, allowed, null, version);
  if (allowed === null) {
    throw new ShelfToolRefused(["It may reach any address on the internet now, not sites alone."]);
  }
  const others = allowed.filter((site) => site !== change.site);
  return chosenSites(named, allowed, change.allowed ? [...others, change.site] : others, version);
}

/** The sites the user chose, each one that `version` names or the tool may reach now. */
export function chosenSites(
  named: NamedSites,
  allowed: AllowedSites,
  chosen: AllowedSites,
  version: number,
): AllowedSites {
  if (chosen === null) {
    if (named === null) return null;
    throw new ShelfToolRefused([`Version ${version} names its sites, so it reaches no others.`]);
  }
  const known = new Set([...Object.keys(named ?? {}), ...(allowed ?? [])]);
  const unknown = chosen.filter((site) => !known.has(site));
  if (unknown.length > 0) {
    throw new ShelfToolRefused(unknown.map((site) => `Version ${version} doesn't name ${site}.`));
  }
  return [...new Set(chosen)];
}
