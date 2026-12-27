import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
} from "@the-office/contracts/shelf-tool-access-list";
import type { AllowedSites } from "./named-sites.js";
import type { RowProjects } from "./row-projects.js";
import type { DoneBy, ShelfTool } from "./shelf-tool.js";
import type { AccessKey, AccessSetting, ToolAccess } from "./tool-access.js";

/** Who last gave or widened each row that is allowed; one given before The Office kept it has none. */
export type AccessGivers = Readonly<Partial<Record<AccessKey, DoneBy>>>;

/** Who gave each site it may reach; one that came with a version in use has none. */
export type SiteGivers = Readonly<Partial<Record<string, DoneBy>>>;

/** A row as it was given. */
export interface GivenRow {
  readonly key: AccessKey;
  readonly setting: Exclude<AccessSetting, "off">;
  /** Null for a row that takes none, or has none picked; the same for the two below. */
  readonly projects: RowProjects | null;
  readonly installedApps: readonly string[] | null;
  readonly people: readonly string[] | null;
}

/** An entry of the record: what someone gave a tool at once (spec §2.19, "The record"). */
export interface AccessGiven extends DoneBy {
  /** The version it was given to. */
  readonly version: number;
  /** Whether they allowed a version that waited, which this put in use. */
  readonly allowedVersion: boolean;
  readonly rows: readonly GivenRow[];
  readonly sites: readonly string[] | "whole-internet";
}

/** The givers of the rows still allowed. */
export function giversOfAllowed(givers: AccessGivers, access: ToolAccess): AccessGivers {
  return Object.fromEntries(
    SHELF_TOOL_ACCESS_KEYS.flatMap((key) =>
      givers[key] === undefined || access[key] === undefined ? [] : [[key, givers[key]]],
    ),
  );
}

/** The givers of the sites it may still reach. */
export function giversOfSites(givers: SiteGivers, sites: AllowedSites): SiteGivers {
  return Object.fromEntries(Object.entries(givers).filter(([site]) => sites?.includes(site)));
}

/** What `after` lets the tool do beyond `before`, given by `giver`; a row only narrowed isn't there. */
export function accessGiven(
  before: ShelfTool,
  after: ShelfTool,
  giver: DoneBy,
  allowedVersion: boolean,
): AccessGiven | undefined {
  if (after.versionInUse === null) return undefined;
  const rows = SHELF_TOOL_ACCESS_KEYS.flatMap((key) => {
    const [was, is] = [rowOf(before, key), rowOf(after, key)];
    return is !== undefined && isWider(is, was) ? [is] : [];
  });
  // A tool that never ran reached no site, though none was kept from it yet.
  const sites = sitesGiven(before.versionInUse === null ? [] : before.sites, after.sites);
  return rows.length > 0 || sites.length > 0 || allowedVersion
    ? { ...giver, version: after.versionInUse, allowedVersion, rows, sites }
    : undefined;
}

/** The tool with who gave these rows and sites. */
export function withGiver(tool: ShelfTool, { rows, sites, by, at }: AccessGiven): ShelfTool {
  return {
    ...tool,
    accessGivers: {
      ...tool.accessGivers,
      ...Object.fromEntries(rows.map(({ key }) => [key, { by, at }])),
    },
    siteGivers:
      sites === "whole-internet"
        ? {}
        : { ...tool.siteGivers, ...Object.fromEntries(sites.map((site) => [site, { by, at }])) },
  };
}

function rowOf(tool: ShelfTool, key: AccessKey): GivenRow | undefined {
  const setting = tool.access[key];
  return (
    setting && {
      key,
      setting,
      projects: tool.projects[key] ?? null,
      installedApps: tool.installedApps[key] ?? null,
      people: tool.people[key] ?? null,
    }
  );
}

function isWider(is: GivenRow, was: GivenRow | undefined): boolean {
  if (was === undefined) return true;
  // An entry's settings run from the least to the most.
  const { settings } = shelfToolAccessEntry(is.key);
  return (
    settings.indexOf(is.setting) > settings.indexOf(was.setting) ||
    hasMoreProjects(is.projects, was.projects) ||
    hasMore(is.installedApps, was.installedApps) ||
    hasMore(is.people, was.people)
  );
}

function hasMoreProjects(is: RowProjects | null, was: RowProjects | null): boolean {
  if (is === null) return false;
  if (is.officeWide && !was?.officeWide) return true;
  if (was?.projects === null) return false;
  return is.projects === null || hasMore(is.projects, was?.projects ?? null);
}

function hasMore(is: readonly string[] | null, was: readonly string[] | null): boolean {
  return is?.some((id) => !was?.includes(id)) ?? false;
}

function sitesGiven(before: AllowedSites, after: AllowedSites): AccessGiven["sites"] {
  if (before === null) return [];
  return after === null ? "whole-internet" : after.filter((site) => !before.includes(site));
}
