import { OPERATIONS, type Operation } from "./operations.js";

/** What Agents may do with one operation (spec §2.18, "Permissions"). */
export type AgentPermission = "off" | "asked-first" | "allowed";

export const AGENT_PERMISSION_LABELS: Readonly<Record<AgentPermission, string>> = {
  off: "Off",
  "asked-first": "Asked first",
  allowed: "Allowed",
};

/** An app's settings as they are kept: one missing reads as Off (`permissionFor`). */
export type Permissions = Readonly<Partial<Record<Operation, AgentPermission>>>;

export function permissionFor(permissions: Permissions, operation: Operation): AgentPermission {
  return permissions[operation] ?? "off";
}

/** Whether Agents see the app at all: one with every setting Off isn't shown to them. */
export function isSeenByAgents(permissions: Permissions): boolean {
  return OPERATIONS.some((operation) => permissionFor(permissions, operation) !== "off");
}
