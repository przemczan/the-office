import { RUN_KINDS, type RunKind } from "./operations.js";

/** What Agents may do with one operation, or with any command (spec §2.18, "Permissions"). */
export type AgentPermission = "off" | "asked-first" | "allowed";

export const AGENT_PERMISSION_LABELS: Readonly<Record<AgentPermission, string>> = {
  off: "Off",
  "asked-first": "Asked first",
  allowed: "Allowed",
};

/** An app's settings as they are kept: one missing reads as Off (`permissionFor`). */
export type Permissions = Readonly<Partial<Record<RunKind, AgentPermission>>>;

export function permissionFor(permissions: Permissions, kind: RunKind): AgentPermission {
  return permissions[kind] ?? "off";
}

/** Whether Agents see the app at all: one with every setting Off isn't shown to them. */
export function isSeenByAgents(permissions: Permissions): boolean {
  return RUN_KINDS.some((kind) => permissionFor(permissions, kind) !== "off");
}
