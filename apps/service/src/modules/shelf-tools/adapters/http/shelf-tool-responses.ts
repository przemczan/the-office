import {
  shelfToolColourSchema,
  shelfToolIconSchema,
  type ExampleShelfTool,
  type RemovedShelfTool,
  type ShelfTool as ShelfToolResponse,
  type ShelfToolAccess,
  type ShelfToolData,
  type ShelfToolGiver,
  type ShelfToolNamedSecret,
  type ShelfToolRowProjects,
  type ShelfToolSchedule,
  type ShelfToolScheduleState,
  type ShelfToolSite,
  type ShelfToolSummary,
  type ShelfToolVersion,
  type ShelfToolVersionSecret,
  type ShelfToolWaitReason,
  type ShelfToolAskedAccess,
  type ShelfToolsReadingApp,
} from "@the-office/contracts";
import { countedFor } from "../../domain/access-by-person.js";
import { officeTimeZone } from "../../../routines/index.js";
import { authorWords } from "../../domain/author-words.js";
import {
  deletedForGoodAt,
  runsWhileClosed,
  type DoneBy,
  type ShelfTool,
  type ShelfToolAuthor,
  type ShelfToolDetails,
} from "../../domain/shelf-tool.js";
import type { AllowedSites, NamedSites } from "../../domain/named-sites.js";
import { ROWS_WITH_INSTALLED_APPS } from "../../domain/row-installed-apps.js";
import { ROWS_WITH_PEOPLE } from "../../domain/row-people.js";
import { NOTHING_PICKED, ROWS_WITH_PROJECTS, type RowProjects } from "../../domain/row-projects.js";
import { copyKeptUntil, type SavedData } from "../../domain/saved-data.js";
import {
  ACCESS_KEYS,
  BACKGROUND_ACCESS,
  SCHEDULE_ACCESS,
  reasonFor,
  settingAsked,
  type AccessKey,
  type AskedAccess,
} from "../../domain/tool-access.js";
import {
  isSentInTheOpen,
  unusableSecrets,
  type DeclaredSecrets,
  type SetSecret,
} from "../../domain/tool-secret.js";
import type { ToolSchedule } from "../../domain/tool-schedule.js";
import type { WaitReason } from "../../domain/version-review.js";
import type { ToolReadingApp } from "../../application/shelf-tools.js";
import type { ExampleTool } from "../../ports/example-tools.js";
import type { KeptVersion } from "../../ports/shelf-tool-repository.js";

function faceOf({ id, ...details }: ShelfTool) {
  return { id, ...detailsOf(details) };
}

function detailsOf({ name, whatItDoes, icon, colour }: ShelfToolDetails) {
  return {
    name,
    whatItDoes,
    icon: shelfToolIconSchema.parse(icon),
    colour: shelfToolColourSchema.parse(colour),
  };
}

export function toExampleResponse({ key, ...details }: ExampleTool): ExampleShelfTool {
  return { key, ...detailsOf(details) };
}

export function toSummaryResponse(tool: ShelfTool): ShelfToolSummary {
  return {
    ...faceOf(tool),
    state: tool.switchedOff ? "switched-off" : "on",
    versionInUse: tool.versionInUse,
    waitingVersion: tool.waitingVersion,
    backgroundState: backgroundStateOf(tool),
  };
}

export function toReadingAppResponse(tools: readonly ToolReadingApp[]): ShelfToolsReadingApp {
  return {
    tools: tools.map(({ tool, readings }) => ({
      ...faceOf(tool),
      state: tool.switchedOff ? "switched-off" : "on",
      ...readings,
    })),
  };
}

export function toGiver(by: ShelfToolAuthor): ShelfToolGiver {
  return by.kind === "user"
    ? { roleKey: null, user: by.user.name }
    : { roleKey: by.roleKey, user: by.askedBy?.name ?? null };
}

function toRowGiver({ accessGivers }: ShelfTool, key: AccessKey): ShelfToolAccess["givenBy"] {
  const giver = accessGivers[key];
  return giver ? { ...toGiver(giver.by), at: giver.at.toISOString() } : null;
}

function backgroundStateOf(tool: ShelfTool): ShelfToolSummary["backgroundState"] {
  const { [BACKGROUND_ACCESS]: onEvents, [SCHEDULE_ACCESS]: onSchedule } = tool.access;
  if (onEvents !== "allowed" && onSchedule !== "allowed") return "off";
  return tool.backgroundStopped ? "stopped" : "on";
}

/**
 * `chats` holds whose chat each Thread that is still there is in, by the Thread's id; `waitsWhy`
 * why its background runs wait, which says nothing of one that may not run.
 */
export function toToolResponse(
  tool: ShelfTool,
  versions: readonly KeptVersion[],
  secretsSet: readonly SetSecret[],
  chats: ReadonlyMap<string, string>,
  waitsWhy: string | null,
): ShelfToolResponse {
  const inUse = versions.find(({ number }) => number === tool.versionInUse)?.declaration;
  const byNumber = new Map(versions.map((version) => [version.number, version]));
  const stopped = tool.backgroundStopped;
  return {
    ...toSummaryResponse(tool),
    switchedOff: tool.switchedOff && {
      by: authorWords(tool.switchedOff.by),
      at: tool.switchedOff.at.toISOString(),
    },
    access: askedOf(inUse?.access ?? {}).map((each) => ({
      ...each,
      setting: tool.access[each.key] ?? "off",
      projects: ROWS_WITH_PROJECTS.includes(each.key)
        ? toRowProjects(tool.projects[each.key] ?? NOTHING_PICKED)
        : null,
      installedApps: ROWS_WITH_INSTALLED_APPS.includes(each.key)
        ? [...(tool.installedApps[each.key] ?? [])]
        : null,
      people: ROWS_WITH_PEOPLE.includes(each.key) ? [...(tool.people[each.key] ?? [])] : null,
      givenBy: toRowGiver(tool, each.key),
    })),
    sites: toSites(inUse?.sites ?? null, tool.sites),
    secrets: toNamedSecrets(inUse?.secrets ?? {}).map((secret) => {
      const set = secretsSet.find(({ name }) => name === secret.name);
      return { ...secret, set: set ? { by: set.setBy.name, at: set.setAt.toISOString() } : null };
    }),
    tokenLimit: tool.tokenLimit,
    background: inUse?.background
      ? {
          events: [...inUse.background.events],
          stopped: stopped && { why: stopped.why, at: stopped.at.toISOString() },
          waitsWhy: runsWhileClosed(tool) ? waitsWhy : null,
        }
      : null,
    schedule: toScheduleState(tool, inUse?.background?.schedule ?? null),
    versions: versions.map((version) => ({
      ...toVersionResponse(version, secretsSet, chats),
      givenByItsMakers: toGivenByItsMakers(tool, byNumber, version),
    })),
  };
}

function toScheduleState(
  { schedule, scheduleNextDueAt }: ShelfTool,
  suggested: ToolSchedule | null,
): ShelfToolScheduleState | null {
  return (
    suggested && {
      times: toSchedule(schedule ?? suggested),
      suggested: toSchedule(suggested),
      nextDueAt: scheduleNextDueAt?.toISOString() ?? null,
      timeZone: officeTimeZone(),
    }
  );
}

function toSchedule(schedule: ToolSchedule): ShelfToolSchedule {
  return schedule.kind === "every"
    ? schedule
    : { ...schedule, times: [...schedule.times], weekdays: [...schedule.weekdays] };
}

/** Those the version in use names, then those the tool goes on with from before it. */
function toSites(named: NamedSites, allowed: AllowedSites): ShelfToolSite[] | null {
  if (allowed === null) return null;
  return [...new Set([...Object.keys(named ?? {}), ...allowed])].map((site) => ({
    site,
    reason: named?.[site] ?? null,
    allowed: allowed.includes(site),
  }));
}

function toNamedSecrets(secrets: DeclaredSecrets): ShelfToolNamedSecret[] {
  return Object.entries(secrets).map(([name, secret]) => ({
    name,
    site: secret.site,
    reason: secret.why,
    sentInTheOpen: isSentInTheOpen(secret),
  }));
}

function toVersionSecrets(
  declared: DeclaredSecrets,
  secretsSet: readonly SetSecret[],
): ShelfToolVersionSecret[] {
  const unusable = unusableSecrets(declared, secretsSet);
  const usable = secretsSet.map(({ name }) => name).filter((name) => !unusable.includes(name));
  return toNamedSecrets(declared).map((secret) => ({
    ...secret,
    set: usable.includes(secret.name),
  }));
}

export function toRowProjects({ projects, officeWide }: RowProjects): ShelfToolRowProjects {
  return { projects: projects && [...projects], officeWide };
}

function toGivenByItsMakers(
  tool: ShelfTool,
  versions: ReadonlyMap<number, KeptVersion>,
  version: KeptVersion,
): ShelfToolVersion["givenByItsMakers"] {
  const counted = countedFor(tool, versions, version.number, version);
  return {
    access: ACCESS_KEYS.filter(
      (key) => tool.access[key] !== undefined && counted.access[key] === undefined,
    ),
    sites: (tool.sites ?? []).filter((site) => !counted.sites?.includes(site)),
  };
}

function toVersionResponse(
  version: KeptVersion,
  secretsSet: readonly SetSecret[],
  chats: ReadonlyMap<string, string>,
): Omit<ShelfToolVersion, "givenByItsMakers"> {
  const { number, changed, filesChanged, author, madeAt, madeFrom, threadId, files, bytes } =
    version;
  const suggested = version.declaration.background?.schedule;
  const roleKey = threadId === null ? undefined : chats.get(threadId);
  return {
    number,
    changed,
    filesChanged,
    madeBy: authorWords(author),
    madeAt: madeAt.toISOString(),
    madeFrom,
    thread: threadId === null || roleKey === undefined ? null : { roleKey, threadId },
    files,
    bytes,
    dataFormat: version.declaration.dataFormat,
    asksFor: askedOf(version.declaration.access),
    sites:
      version.declaration.sites &&
      Object.entries(version.declaration.sites).map(([site, reason]) => ({ site, reason })),
    secrets: toVersionSecrets(version.declaration.secrets, secretsSet),
    backgroundEvents: [...(version.declaration.background?.events ?? [])],
    suggestedSchedule: suggested ? toSchedule(suggested) : null,
    waitsFor: version.waitsFor.map(toWaitReasonResponse),
  };
}

function askedOf(asked: AskedAccess): ShelfToolAskedAccess[] {
  return ACCESS_KEYS.flatMap((key) => {
    const reason = reasonFor(asked, key);
    if (reason === undefined) return [];
    const asks = settingAsked(asked, key);
    return [{ key, reason, ...(asks && { asks }) }];
  });
}

function toWaitReasonResponse(reason: WaitReason): ShelfToolWaitReason {
  switch (reason.kind) {
    case "maker-lacks":
      return { kind: reason.kind, lacks: [...reason.lacks] };
    case "older-data":
      return { kind: reason.kind, by: authorWords(reason.by) };
    case "made-from-waiting":
      return reason;
  }
}

export function toRemovedResponse(
  tool: ShelfTool & { readonly removed: DoneBy },
): RemovedShelfTool {
  return {
    ...faceOf(tool),
    removedBy: authorWords(tool.removed.by),
    removedAt: tool.removed.at.toISOString(),
    deletedForGoodAt: deletedForGoodAt(tool.removed.at).toISOString(),
  };
}

export function toDataResponse({ copies, changedAt, ...data }: SavedData): ShelfToolData {
  return {
    ...data,
    changedAt: changedAt?.toISOString() ?? null,
    copies: copies.map(({ takenAt, ...copy }) => ({
      ...copy,
      takenAt: takenAt.toISOString(),
      keptUntil: copyKeptUntil(takenAt).toISOString(),
    })),
  };
}
