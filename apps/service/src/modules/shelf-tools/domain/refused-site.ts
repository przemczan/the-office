import type { UserMention } from "./shelf-tool.js";

/** What stands for the sites past the most a record lists by name; no host name has a space. */
export const OTHER_SITES = "other sites";

/** How many sites one run's record lists by name, and how many a tool's refused sites an hour. */
export const SITES_A_RUN = 100;
export const REFUSED_SITES_AN_HOUR = 50;
const RECORDED_SITE_LENGTH = 300;

/** A request of an open tool to a site it didn't name, refused before it was sent. */
export interface RefusedSite {
  readonly toolId: string;
  readonly site: string;
  readonly version: number;
  readonly openedBy: UserMention;
  readonly at: Date;
}

/** The refusals of one site in a tool's record, joined while each came within an hour of the last. */
export interface RefusedSiteEntry extends Omit<RefusedSite, "toolId"> {
  readonly id: string;
  readonly firstAt: Date;
  readonly times: number;
}

/** How often a tool was refused a site, by its page and in the background together. */
export interface SiteRefusals {
  readonly site: string;
  readonly times: number;
}

/** The site as a record names it: a tool may ask for a name of any length. */
export function recordedSite(site: string): string {
  return site.length > RECORDED_SITE_LENGTH ? OTHER_SITES : site;
}
