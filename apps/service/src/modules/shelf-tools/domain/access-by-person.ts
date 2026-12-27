import { shelfToolAccessEntry } from "@the-office/contracts/shelf-tool-access-list";
import type { Declaration } from "./declaration.js";
import { sitesBeyond, sitesInUse, type AllowedSites } from "./named-sites.js";
import { needsOlderData, type SavedData } from "./saved-data.js";
import { ROWS_WITH_INSTALLED_APPS, withRowInstalledApps } from "./row-installed-apps.js";
import type { ToolInstalledApps } from "./row-installed-apps.js";
import {
  isNothingPicked,
  NOTHING_PICKED,
  ROWS_WITH_PROJECTS,
  type RowProjects,
  type ToolProjects,
} from "./row-projects.js";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import type { DoneBy, ShelfTool, ToolVersion } from "./shelf-tool.js";
import {
  askedKeys,
  FILES_ACCESS,
  narrowedTo,
  withAccess,
  type AccessKey,
  type AccessSetting,
  type AskedAccess,
  type ToolAccess,
} from "./tool-access.js";
import type { SetSecret } from "./tool-secret.js";
import { makerLacks, type MakerRights, type WaitReason } from "./version-review.js";

/** A row a person gives: the Projects and Installed apps are added to those picked already. */
export interface RowToGive {
  readonly key: AccessKey;
  readonly setting: Exclude<AccessSetting, "off">;
  readonly projects: readonly string[];
  readonly installedApps: readonly string[];
}

export interface AccessToGive {
  readonly rows: readonly RowToGive[];
  /** Added to the sites it may reach. */
  readonly sites: readonly string[];
}

/** The person who gives it, with what they may do themselves. */
export interface GivingPerson {
  readonly roleKey: string;
  readonly rights: MakerRights;
}

/** What tells whose work a version is: who made it, from which one, and who allowed it. */
export interface VersionWork extends Pick<ToolVersion, "author" | "madeFrom"> {
  readonly allowed: DoneBy | null;
}

/** A version as the rules read it. */
interface VersionToGive extends VersionWork {
  readonly declaration: Declaration;
  readonly waitsFor: readonly WaitReason[];
}

interface ToolToGive {
  readonly tool: ShelfTool;
  readonly versions: ReadonlyMap<number, VersionToGive>;
  readonly data: SavedData;
  readonly secrets: readonly SetSecret[];
}

/** What the rows given come to, whole, for the version it is given to. */
export interface GivenByPerson {
  readonly access: Readonly<Partial<Record<AccessKey, Exclude<AccessSetting, "off">>>>;
  readonly projects: Readonly<Partial<Record<AccessKey, RowProjects>>>;
  readonly installedApps: Readonly<Partial<Record<AccessKey, readonly string[]>>>;
  /** Undefined when they gave no site to a tool that ran before, or whose version names none. */
  readonly sites: AllowedSites | undefined;
}

/** The access no person gives, whatever their card says (spec §2.19, "A person who gives access"). */
const USERS_ALONE: ReadonlySet<AccessKey> = new Set([
  "read-stats",
  "ask-people",
  "start-tasks",
  "reach-home-network",
]);

/**
 * What a person gives the version in use or the one that waits, refused when it isn't theirs to give:
 * their own work, more than their card has, or what only a user gives. Nothing is ever narrowed.
 */
export function givenByPerson(
  now: ToolToGive,
  version: number,
  { rows, sites }: AccessToGive,
  person: GivingPerson,
): GivenByPerson {
  const { tool } = now;
  const waits = version === tool.waitingVersion;
  if (!waits && version !== tool.versionInUse) {
    throw new ShelfToolRefused([
      `Version ${version} is neither in use nor waiting. Read the tool again.`,
    ]);
  }
  if (!waits && rows.length === 0 && sites.length === 0) {
    throw new ShelfToolRefused([`Say what to give: version ${version} is in use already.`]);
  }
  const target = keptVersion(now, version);
  refuseOwnWork(now, version, person.roleKey);
  if (waits) refuseWhatWaitsForUser(now, target, version);
  const { access: asked, sites: named } = target.declaration;
  const before = narrowedTo(asked, tool.access);
  let access: ToolAccess = before;
  let projects: ToolProjects = tool.projects;
  let installedApps: ToolInstalledApps = tool.installedApps;
  for (const row of rows) {
    const { key } = row;
    if (USERS_ALONE.has(key)) throw onlyUserGives(shelfToolAccessEntry(key).title);
    if (asked[key] === undefined) {
      throw new ShelfToolRefused([`Version ${version} doesn't ask for ${key}.`]);
    }
    access = widened(access, asked, row);
    projects = withMoreProjects(projects, row);
    installedApps = withMoreInstalledApps(installedApps, access, row);
  }
  // A version that waits runs with all it holds; on the one in use only what is given now is new.
  const held = waits ? access : pick(access, rows);
  const apps = waits ? installedApps : appsAdded(installedApps, tool.installedApps);
  refuseMoreThanTheirCard(held, person.rights, apps);
  // A tool that never ran reaches no site yet, so its first version starts with those named here.
  const startsWithNoSite = tool.versionInUse === null && named !== null;
  const base = waits && !startsWithNoSite ? sitesInUse(named, tool.sites) : tool.sites;
  return {
    access: pick(access, rows),
    projects: pick(projects, rows),
    installedApps: pick(installedApps, rows),
    sites:
      sites.length === 0 && !startsWithNoSite
        ? undefined
        : [...new Set([...(base ?? []), ...sites])],
  };
}

/**
 * The tool with the access and the sites that count for a version: without those a person gave whose
 * work it is, and no user since, as nobody passes their own work (spec §2.19, "A person who gives
 * access").
 */
export function countedFor(
  tool: ShelfTool,
  versions: ReadonlyMap<number, VersionWork>,
  number: number,
  version: VersionWork,
): ShelfTool {
  const work = [...builtWithNoUser(versions, number, version)];
  const counts = (giver: DoneBy | undefined): boolean => {
    if (giver?.by.kind !== "person") return true;
    const { roleKey } = giver.by;
    // With one not kept any more, nobody can tell that it wasn't theirs.
    return work.every(({ kept }) => kept !== undefined && !isMadeBy(kept, roleKey));
  };
  return {
    ...tool,
    access: Object.fromEntries(
      Object.entries(tool.access).filter(([key]) => counts(tool.accessGivers[key as AccessKey])),
    ),
    sites: tool.sites && tool.sites.filter((site) => counts(tool.siteGivers[site])),
  };
}

/** Nobody passes their own work: neither a version they made, nor one built on it with no user between. */
function refuseOwnWork(now: ToolToGive, version: number, roleKey: string): void {
  const work = builtWithNoUser(now.versions, version, keptVersion(now, version));
  for (const { number, kept } of work) {
    if (!kept) {
      throw new ShelfToolRefused([
        `Version ${version} is built on version ${number}, which isn't kept any more, so The Office can't tell who made it. Only the user gives it access, on the tool's page.`,
      ]);
    }
    if (!isMadeBy(kept, roleKey)) continue;
    throw new ShelfToolRefused([
      number === version
        ? `You made version ${version}, so only the user gives it access. Ask them to on the tool's page.`
        : `Version ${version} is built on version ${number}, which you made and no user has allowed since. Only the user gives it access, on the tool's page.`,
    ]);
  }
}

/** The version, then those it is built on back to one a user allowed; `kept` is undefined for one that isn't. */
function* builtWithNoUser(
  versions: ReadonlyMap<number, VersionWork>,
  number: number,
  version: VersionWork,
): Generator<{ readonly number: number; readonly kept: VersionWork | undefined }> {
  yield { number, kept: version };
  let each = version;
  while (each.allowed?.by.kind !== "user" && each.madeFrom !== null) {
    const from = each.madeFrom;
    const kept = versions.get(from);
    if (kept?.allowed?.by.kind === "user") return;
    yield { number: from, kept };
    if (!kept) return;
    each = kept;
  }
}

function isMadeBy({ author }: VersionWork, roleKey: string): boolean {
  return author.kind === "person" && author.roleKey === roleKey;
}

/** A version that needs what only a user gives waits for them whole. */
function refuseWhatWaitsForUser(
  { tool, data, secrets }: ToolToGive,
  { declaration, waitsFor }: VersionToGive,
  version: number,
): void {
  const needs = [
    ...askedKeys(declaration.access)
      .filter((key) => USERS_ALONE.has(key))
      .map((key) => shelfToolAccessEntry(key).title),
    ...(Object.keys(declaration.secrets).length > 0 || secrets.length > 0 ? ["a secret"] : []),
    ...(sitesBeyond(declaration.sites, tool.sites) === "whole-internet"
      ? ["the whole internet, though the tool is held to named sites"]
      : []),
    ...(needsOlderData(data, declaration.dataFormat) ||
    waitsFor.some(({ kind }) => kind === "older-data")
      ? ["a choice of which saved data it starts with"]
      : []),
  ];
  if (needs.length === 0) return;
  throw new ShelfToolRefused([
    `Version ${version} needs what only the user gives, so it waits for them whole, on the tool's page: ${needs.join("; ")}.`,
  ]);
}

function refuseMoreThanTheirCard(
  held: ToolAccess,
  rights: MakerRights,
  apps: ToolInstalledApps,
): void {
  const lacks = makerLacks(asIfAsked(held), rights, apps).flatMap((reason) =>
    reason.kind === "maker-lacks" ? reason.lacks : [],
  );
  if (lacks.length === 0) return;
  throw new ShelfToolRefused(
    lacks.map((lack) => {
      const words =
        lack === "web"
          ? "reach the internet, as every tool can"
          : lack === "secrets"
            ? "use the user's secrets"
            : (shelfToolAccessEntry(lack).maker?.lacks ?? lack);
      return `You may not ${words} yourself, by your Role card, so only the user gives this.`;
    }),
  );
}

/** The access as a version asking for just that would, so own-folder goes by the setting given. */
function asIfAsked({ [FILES_ACCESS]: files, ...others }: ToolAccess): AskedAccess {
  return {
    ...Object.fromEntries(Object.keys(others).map((key) => [key, ""])),
    ...((files === "read-only" || files === "read-and-write") && {
      [FILES_ACCESS]: { setting: files, why: "" },
    }),
  };
}

/** The access with the row given, or as it is when the row has more already. */
function widened(access: ToolAccess, asked: AskedAccess, { key, setting }: RowToGive): ToolAccess {
  const given = withAccess(access, asked, key, setting);
  const { settings } = shelfToolAccessEntry(key);
  const now = access[key];
  return now !== undefined && settings.indexOf(now) > settings.indexOf(setting) ? access : given;
}

function withMoreProjects(
  projects: ToolProjects,
  { key, projects: more }: RowToGive,
): ToolProjects {
  if (!ROWS_WITH_PROJECTS.includes(key)) {
    if (more.length === 0) return projects;
    throw new ShelfToolRefused([`Projects aren't picked for "${key}".`]);
  }
  const picked = projects[key] ?? NOTHING_PICKED;
  const now: RowProjects = {
    ...picked,
    projects: picked.projects && [...new Set([...picked.projects, ...more])],
  };
  if (isNothingPicked(now)) throw new ShelfToolRefused([`Name the Projects of "${key}".`]);
  return { ...projects, [key]: now };
}

function withMoreInstalledApps(
  installedApps: ToolInstalledApps,
  access: ToolAccess,
  { key, installedApps: more }: RowToGive,
): ToolInstalledApps {
  if (!ROWS_WITH_INSTALLED_APPS.includes(key) && more.length === 0) return installedApps;
  const now = [...(installedApps[key] ?? []), ...more];
  if (now.length === 0) throw new ShelfToolRefused([`Name the Installed apps of "${key}".`]);
  return withRowInstalledApps(installedApps, access, key, now);
}

/** The Installed apps picked beyond those there before, whichever row given named them. */
function appsAdded(now: ToolInstalledApps, before: ToolInstalledApps): ToolInstalledApps {
  return Object.fromEntries(
    ROWS_WITH_INSTALLED_APPS.map((key) => [
      key,
      (now[key] ?? []).filter((id) => !before[key]?.includes(id)),
    ]),
  );
}

function pick<Value>(
  all: Readonly<Partial<Record<AccessKey, Value>>>,
  rows: readonly RowToGive[],
): Partial<Record<AccessKey, Value>> {
  return Object.fromEntries(
    rows.flatMap(({ key }) => (all[key] === undefined ? [] : [[key, all[key]]])),
  );
}

function keptVersion({ versions }: ToolToGive, version: number): VersionToGive {
  const kept = versions.get(version);
  if (!kept) throw new ShelfToolRefused([`Version ${version} isn't kept any more.`]);
  return kept;
}

function onlyUserGives(what: string): ShelfToolRefused {
  return new ShelfToolRefused([`${what}: only the user gives this, on the tool's Access tab.`]);
}
