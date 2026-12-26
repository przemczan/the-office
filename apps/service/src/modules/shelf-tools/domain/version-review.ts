import type { ShelfToolAuthor } from "./shelf-tool.js";
import type { AskedAccess } from "./tool-access.js";

/** What a person may do themselves, by their Role card and in the Thread they work in. */
export interface MakerRights {
  readonly web: boolean;
  /** Whether they run any command, in that Thread too. */
  readonly anyCommand: boolean;
  /** Whether they capture an Idea, and create a Task, with nobody asked first. */
  readonly captureIdeas: boolean;
  readonly createTasks: boolean;
}

/** What a version could do that its maker may not do themselves. */
export type MakerLack =
  "web" | "reach-home-network" | "read-stats" | "create-ideas" | "create-tasks";

/**
 * Why a version isn't used before a user reviewed it (spec §2.19, "A version that waits for you").
 * Asking for more than is allowed isn't kept here, as what is allowed changes.
 */
export type WaitReason =
  | { readonly kind: "maker-lacks"; readonly lacks: readonly MakerLack[] }
  /** `by` made the version, or went back to it. */
  | { readonly kind: "older-data"; readonly by: ShelfToolAuthor }
  | { readonly kind: "made-from-waiting"; readonly version: number };

/** Spec §2.19, "Authority and tools": what each access needs of the version's maker. */
export function makerLacks(asked: AskedAccess, rights: MakerRights): WaitReason[] {
  const lacks: MakerLack[] = [
    ...(rights.web ? [] : (["web"] as const)),
    ...(asked["reach-home-network"] === undefined || rights.anyCommand
      ? []
      : (["reach-home-network"] as const)),
    // No Office tool reads the Stats page, so nobody may do this themselves.
    ...(asked["read-stats"] === undefined ? [] : (["read-stats"] as const)),
    ...(asked["create-ideas"] === undefined || rights.captureIdeas
      ? []
      : (["create-ideas"] as const)),
    ...(asked["create-tasks"] === undefined || rights.createTasks
      ? []
      : (["create-tasks"] as const)),
  ];
  return lacks.length === 0 ? [] : [{ kind: "maker-lacks", lacks }];
}

/** The reasons with `by` as who left the version waiting for its data. */
export function withOlderData(
  reasons: readonly WaitReason[],
  by: ShelfToolAuthor,
): readonly WaitReason[] {
  return [...withoutOlderData(reasons), { kind: "older-data", by }];
}

/** The reasons once the version reads the data as it is, such as after a user cleared it. */
export function withoutOlderData(reasons: readonly WaitReason[]): readonly WaitReason[] {
  return reasons.filter(({ kind }) => kind !== "older-data");
}
