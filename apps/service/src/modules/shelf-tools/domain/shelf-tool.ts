import type { Declaration } from "./declaration.js";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import type { ToolAccess } from "./tool-access.js";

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

export interface DoneBy {
  readonly by: ShelfToolAuthor;
  readonly at: Date;
}

/** A tool on the Tool shelf, or under Removed tools while `removed` is set (spec §2.19). */
export interface ShelfTool extends ShelfToolDetails {
  readonly id: string;
  readonly versionInUse: number;
  /** The highest number a version of it ever had, kept or not. */
  readonly lastVersion: number;
  /** What the users allowed it. */
  readonly access: ToolAccess;
  readonly switchedOff: DoneBy | null;
  readonly removed: DoneBy | null;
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
}

/** Spec §2.19, "File limits". */
export const KEPT_VERSIONS = 100;
/** Spec §2.19, "Removing a tool". */
export const REMOVED_KEPT_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function deletedForGoodAt(removedAt: Date): Date {
  return new Date(removedAt.getTime() + REMOVED_KEPT_DAYS * DAY_MS);
}

/** The lowest version still kept beside the one in use, once `lastVersion` was made. */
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

/**
 * Refuses a change made from another version than the one in use, so two Agents never overwrite
 * each other, and after going back the next change is made from the version gone back to.
 */
export function refuseUnlessInUse(tool: ShelfTool, madeFrom: number): void {
  if (madeFrom === tool.versionInUse) return;
  throw new ShelfToolRefused([
    `Version ${tool.versionInUse} is in use, and this change was made from version ${madeFrom}. Read the tool again and make the change from version ${tool.versionInUse}.`,
  ]);
}
