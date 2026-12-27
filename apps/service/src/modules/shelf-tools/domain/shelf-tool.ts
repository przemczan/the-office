import type { AccessGivers, SiteGivers } from "./access-given.js";
import type { Declaration } from "./declaration.js";
import type { AllowedSites } from "./named-sites.js";
import type { ToolInstalledApps } from "./row-installed-apps.js";
import type { ToolPeople } from "./row-people.js";
import type { ToolProjects } from "./row-projects.js";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import { BACKGROUND_ACCESS, SCHEDULE_ACCESS, type ToolAccess } from "./tool-access.js";
import { isSameSchedule, nextDueAfter, type ToolSchedule } from "./tool-schedule.js";
import type { WaitReason } from "./version-review.js";

/** A user as a tool's records name them: their id, and their name as it was then. */
export interface UserMention {
  readonly userId: string;
  readonly name: string;
}

/** Who made a version, or switched off or removed a tool. */
export type ShelfToolAuthor =
  | { readonly kind: "user"; readonly user: UserMention }
  | {
      readonly kind: "person";
      readonly roleKey: string;
      /** The user who asked them, and the one whose Allow once let the call run. */
      readonly askedBy?: UserMention;
      readonly allowedBy?: UserMention;
    };

/** What the shelf shows a tool by; no version holds it. The contract closes the icons and colours. */
export interface ShelfToolDetails {
  readonly name: string;
  readonly whatItDoes: string;
  readonly icon: string;
  readonly colour: string;
}

/** Why The Office stopped a background part: too many failed runs in a row, or runs within an hour. */
export type BackgroundStopReason = "failing" | "too-often";

export interface BackgroundStop {
  readonly why: BackgroundStopReason;
  readonly at: Date;
}

export interface DoneBy {
  readonly by: ShelfToolAuthor;
  readonly at: Date;
}

/** A tool on the Tool shelf, or under Removed tools while `removed` is set (spec §2.19). */
export interface ShelfTool extends ShelfToolDetails {
  readonly id: string;
  /** The key of the example it was made from; null for any other tool. */
  readonly example: string | null;
  /** Null while the first version still waits for the user. */
  readonly versionInUse: number | null;
  /** The version that waits for the user's review, one at most. */
  readonly waitingVersion: number | null;
  /** The highest number a version of it ever had, kept or not. */
  readonly lastVersion: number;
  /** What the users allowed it. */
  readonly access: ToolAccess;
  /** The Projects picked for each row allowed. */
  readonly projects: ToolProjects;
  readonly installedApps: ToolInstalledApps;
  readonly people: ToolPeople;
  readonly accessGivers: AccessGivers;
  readonly siteGivers: SiteGivers;
  /** The tokens it may use on an office day; null while no user set any. */
  readonly tokenLimit: number | null;
  /** The internet sites it may reach. */
  readonly sites: AllowedSites;
  readonly switchedOff: DoneBy | null;
  readonly removed: DoneBy | null;
  /** Set until a user starts the background part again (spec §2.19, "When it is stopped"). */
  readonly backgroundStopped: BackgroundStop | null;
  /** When a user last did; the runs before it count toward no later stop. */
  readonly backgroundResumedAt: Date | null;
  /** The times it runs at, the users' own from when they first allowed it; null until then. */
  readonly schedule: ToolSchedule | null;
  /** Null while it doesn't run on a schedule. */
  readonly scheduleNextDueAt: Date | null;
}

/** One saved change of a tool, which never changes. Its files are kept apart. */
export interface ToolVersion {
  readonly number: number;
  /** The line saying what changed. */
  readonly changed: string;
  readonly filesChanged: number;
  readonly author: ShelfToolAuthor;
  /** The Thread it was made in; null for a session no Thread has. */
  readonly threadId: string | null;
  readonly madeAt: Date;
  /** The version it was made from; null for the first. */
  readonly madeFrom: number | null;
  readonly declaration: Declaration;
  /** Why a user reviews it before it is used; empty once one did. */
  readonly waitsFor: readonly WaitReason[];
}

/** Spec §2.19, "File limits". */
export const KEPT_VERSIONS = 100;
/** Spec §2.19, "Removing a tool". */
export const REMOVED_KEPT_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function deletedForGoodAt(removedAt: Date): Date {
  return new Date(removedAt.getTime() + REMOVED_KEPT_DAYS * DAY_MS);
}

/** The lowest version still kept beside the one in use and the one that waits, once `lastVersion` was made. */
export function oldestKeptVersion(lastVersion: number): number {
  return Math.max(1, lastVersion - KEPT_VERSIONS + 1);
}

export interface LineLimits {
  readonly name: number;
  readonly whatItDoes: number;
  readonly changed: number;
}

/** How long each line may be, as the contract tells the web and the Agents. */
export const LINE_LIMITS: LineLimits = { name: 60, whatItDoes: 160, changed: 200 };

/** The details trimmed, and every problem with them. */
export function checkedDetails(details: ShelfToolDetails): {
  readonly details: ShelfToolDetails;
  readonly problems: readonly string[];
} {
  const name = details.name.trim();
  const whatItDoes = details.whatItDoes.trim();
  return {
    details: { ...details, name, whatItDoes },
    problems: [
      ...lineProblems("The name", name, LINE_LIMITS.name),
      ...lineProblems("What it does", whatItDoes, LINE_LIMITS.whatItDoes),
    ],
  };
}

export function lineProblems(what: string, line: string, limit: number): string[] {
  if (line === "") return [`${what} is empty.`];
  if (/[\r\n]/.test(line)) return [`${what} must be one line.`];
  return line.length > limit ? [`${what} is over ${limit} characters.`] : [];
}

/** Whether its background part runs when an event it declared happens. */
export function runsInBackground(tool: ShelfTool): boolean {
  return mayRun(tool) && tool.access[BACKGROUND_ACCESS] === "allowed";
}

/** Whether its background part runs at the times of its schedule. */
export function runsOnSchedule(tool: ShelfTool): boolean {
  return mayRun(tool) && tool.access[SCHEDULE_ACCESS] === "allowed";
}

/** Whether anything starts its background part. */
export function runsWhileClosed(tool: ShelfTool): boolean {
  return runsInBackground(tool) || runsOnSchedule(tool);
}

function mayRun({ removed, switchedOff, versionInUse, backgroundStopped }: ShelfTool): boolean {
  return !removed && !switchedOff && versionInUse !== null && !backgroundStopped;
}

/**
 * The tool after a change, with its next due time: the one it had while its times stay, counted from
 * `now` as it starts to run on a schedule or its times change, and none while it doesn't.
 */
export function withNextDue(before: ShelfTool, after: ShelfTool, now: Date): ShelfTool {
  const { schedule } = after;
  if (!schedule || !runsOnSchedule(after)) return { ...after, scheduleNextDueAt: null };
  const goesOn =
    before.scheduleNextDueAt !== null &&
    before.schedule !== null &&
    isSameSchedule(before.schedule, schedule);
  return {
    ...after,
    scheduleNextDueAt: goesOn ? before.scheduleNextDueAt : nextDueAfter(schedule, now),
  };
}

/** The version the next change is made from: the one that waits, else the one in use. */
export function versionToChange({ waitingVersion, versionInUse }: ShelfTool): number {
  const version = waitingVersion ?? versionInUse;
  if (version === null) throw new Error("A tool has a version in use or one that waits.");
  return version;
}

/**
 * Refuses a change made from another version than `versionToChange`, so two Agents never overwrite
 * each other, and after going back the next change is made from the version gone back to.
 */
export function refuseUnlessNewest(tool: ShelfTool, madeFrom: number): void {
  const version = versionToChange(tool);
  if (madeFrom === version) return;
  const state = version === tool.waitingVersion ? "waits for the user" : "is in use";
  throw new ShelfToolRefused([
    `Version ${version} ${state}, and this change was made from version ${madeFrom}. Read the tool again and make the change from version ${version}.`,
  ]);
}
