import type { AuthorityValue } from "./authority.js";
import {
  runKindSchema,
  type AgentPermission,
  type InstalledAppPermissions,
  type RunKind,
} from "./installed-apps.js";

export const AGENT_PERMISSION_LABELS: Readonly<Record<AgentPermission, string>> = {
  off: "Off",
  "asked-first": "Asked first",
  allowed: "Allowed",
};

/** What a level gives one operation, or any command: the setting picking it writes, and those it may take. */
interface LevelSetting {
  readonly first: AgentPermission;
  readonly mayBe: readonly AgentPermission[];
}

/** A named set of settings the user picks in one go (spec §2.18, "Levels"). */
export interface InstalledAppLevel {
  readonly key: string;
  readonly name: string;
  readonly explanation: string;
  readonly settings: Readonly<Record<RunKind, LevelSetting>>;
}

const OFF: LevelSetting = { first: "off", mayBe: ["off"] };
const ALLOWED: LevelSetting = { first: "allowed", mayBe: ["allowed"] };
const APPROVED: LevelSetting = { first: "asked-first", mayBe: ["asked-first", "allowed"] };
const TRUSTED: LevelSetting = { first: "allowed", mayBe: ["allowed", "asked-first"] };

/**
 * Every level, in the page's order. Nothing stores or checks one, so renaming, adding or dropping a
 * level changes this list alone. No two may fit the same settings.
 */
export const INSTALLED_APP_LEVELS: readonly InstalledAppLevel[] = [
  {
    key: "nothing",
    name: "Nothing",
    explanation: "Agents don't see it.",
    settings: {
      status: OFF,
      logs: OFF,
      restart: OFF,
      "back-up": OFF,
      update: OFF,
      "any-command": OFF,
    },
  },
  {
    key: "look-only",
    name: "Look only",
    explanation: "Agents read its Notes, status and logs, and change nothing.",
    settings: {
      status: ALLOWED,
      logs: ALLOWED,
      restart: OFF,
      "back-up": OFF,
      update: OFF,
      "any-command": OFF,
    },
  },
  {
    key: "look-and-approved-operations",
    name: "Look and approved operations",
    explanation:
      "Agents also restart, back up and update it. Each waits for your approval, unless you allow it.",
    settings: {
      status: ALLOWED,
      logs: ALLOWED,
      restart: APPROVED,
      "back-up": APPROVED,
      update: APPROVED,
      "any-command": OFF,
    },
  },
  {
    key: "full-access",
    name: "Full access",
    explanation:
      "Agents also run any command on the whole Server, as root, its other apps included. Meant for Test apps.",
    settings: {
      status: ALLOWED,
      logs: ALLOWED,
      restart: TRUSTED,
      "back-up": TRUSTED,
      update: TRUSTED,
      "any-command": APPROVED,
    },
  },
];

/** The settings picking the level writes. */
export function permissionsOfLevel({ settings }: InstalledAppLevel): InstalledAppPermissions {
  return Object.fromEntries(
    runKindSchema.options.map((kind) => [kind, settings[kind].first]),
  ) as InstalledAppPermissions;
}

/** The level the settings fit; undefined for Custom. */
export function levelOf(
  permissions: InstalledAppPermissions,
  levels: readonly InstalledAppLevel[] = INSTALLED_APP_LEVELS,
): InstalledAppLevel | undefined {
  return levels.find(({ settings }) =>
    runKindSchema.options.every((kind) => settings[kind].mayBe.includes(permissions[kind])),
  );
}

/** What becomes of a person's call of one operation, or of any command. */
export type AgentCallOutcome =
  | { readonly kind: "runs" }
  | { readonly kind: "asks-the-user" }
  /** By the key of the Role the card says to consult. */
  | { readonly kind: "asks-a-person"; readonly role: string }
  | { readonly kind: "refused" };

/**
 * The stricter of the app's setting and the person's Authority (spec §2.18, "With Authority"). The
 * rows of these tools take no Proposal, so one a card holds all the same reads as Ask me.
 */
export function agentCallOutcome(
  permission: AgentPermission,
  authority: AuthorityValue,
): AgentCallOutcome {
  if (permission === "off" || authority.kind === "never") return { kind: "refused" };
  if (permission === "asked-first") return { kind: "asks-the-user" };
  switch (authority.kind) {
    case "allowed":
      return { kind: "runs" };
    case "consult":
      return { kind: "asks-a-person", role: authority.role };
    case "ask-me":
    case "proposal":
      return { kind: "asks-the-user" };
  }
}
