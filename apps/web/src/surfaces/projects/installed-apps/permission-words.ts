import {
  agentCallOutcome,
  levelOf,
  type AgentPermission,
  type AuthorityValue,
  type InstalledAppPermissions,
  type InstalledAppSummary,
  type Role,
  type RunKind,
} from "@the-office/contracts";
import { roleFirstName } from "../../../shell/person-name.ts";
import { authorityInEffect, ownAndOthersOf } from "../../../shell/role-card-words.ts";
import { inWords, RUN_KINDS } from "./installed-app-words.ts";

// What Agents may do on an Installed app, in words (spec §2.18, "Permissions").

/** The level the settings fit, or "Custom". */
export function levelName(permissions: InstalledAppPermissions): string {
  return levelOf(permissions)?.name ?? "Custom";
}

export function samePermissions(
  one: InstalledAppPermissions,
  other: InstalledAppPermissions,
): boolean {
  return RUN_KINDS.every(({ key }) => one[key] === other[key]);
}

/** Whether Agents see the app at all: one with every setting Off isn't shown to them. */
export function isSeenByAgents(permissions: InstalledAppPermissions): boolean {
  return RUN_KINDS.some(({ key }) => permissions[key] !== "off");
}

function labelsWith(permissions: InstalledAppPermissions, setting: AgentPermission): string[] {
  return RUN_KINDS.filter(({ key }) => permissions[key] === setting).map(({ label }) => label);
}

/** What matters most of the settings, in a few words: what is asked first, before what runs. */
export function mattersMostWords(permissions: InstalledAppPermissions): string {
  const asked = labelsWith(permissions, "asked-first");
  if (asked.length > 0) return `${inWords(asked)} asked first`;
  const allowed = labelsWith(permissions, "allowed");
  return allowed.length > 0 ? `${inWords(allowed)} allowed` : "Agents don't see it";
}

/** What matters most of an app in the list; one with Full access reaches the whole Server. */
export function agentsReachWords({
  permissions,
  fullAccess,
}: Pick<InstalledAppSummary, "permissions" | "fullAccess">): string {
  return fullAccess === "on" ? "Reaches the whole Server" : mattersMostWords(permissions);
}

/** What the settings come to: "Status and Logs run. Update waits for your approval." */
export function comesToWords(permissions: InstalledAppPermissions): string {
  if (!isSeenByAgents(permissions)) {
    return "Agents don't see this app: not its name, its Server or its Notes.";
  }
  const allowed = labelsWith(permissions, "allowed");
  const asked = labelsWith(permissions, "asked-first");
  return [
    allowed.length > 0 && `${inWords(allowed)} ${allowed.length === 1 ? "runs" : "run"}.`,
    asked.length > 0 &&
      `${inWords(asked)} ${asked.length === 1 ? "waits" : "wait"} for your approval.`,
  ]
    .filter((sentence) => sentence !== false)
    .join(" ");
}

/** How a person's call of an operation ends, as the table shows it. */
export interface CallOutcomeShown {
  readonly kind: "runs" | "asks" | "refused";
  readonly label: string;
}

/** The stricter of the app's setting and the person's Authority on their Role card. */
export function callOutcomeOf(
  person: Role,
  operation: RunKind,
  permissions: InstalledAppPermissions,
  people: readonly Role[],
): CallOutcomeShown {
  const outcome = agentCallOutcome(permissions[operation], authorityOver(person, operation));
  switch (outcome.kind) {
    case "runs":
      return { kind: "runs", label: "Runs" };
    case "asks-the-user":
      return { kind: "asks", label: "Asks you" };
    case "asks-a-person":
      return { kind: "asks", label: `Asks ${roleFirstName(outcome.role, people)}` };
    case "refused":
      return { kind: "refused", label: "Refused" };
  }
}

function authorityGroupOf(operation: RunKind): "lookAtApps" | "operateApps" | "anyCommand" {
  if (operation === "any-command") return "anyCommand";
  return operation === "status" || operation === "logs" ? "lookAtApps" : "operateApps";
}

function authorityOver({ presetAuthority, card }: Role, operation: RunKind): AuthorityValue {
  const inEffect = authorityInEffect(presetAuthority, card.authority);
  // These rows hold one value, so both sides of the pair are it.
  const [value] = ownAndOthersOf(inEffect[authorityGroupOf(operation)]);
  return value;
}
