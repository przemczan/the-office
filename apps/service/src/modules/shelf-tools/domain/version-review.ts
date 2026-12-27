import {
  SHELF_TOOL_MAKER_LACK_KEYS,
  shelfToolAccessEntry,
  type ShelfToolMakerLackKey,
} from "@the-office/contracts/shelf-tool-access-list";
import type { AppReading } from "./installed-app-read.js";
import { APP_READINGS, ROW_OF_READING, type ToolInstalledApps } from "./row-installed-apps.js";
import type { ShelfToolAuthor } from "./shelf-tool.js";
import { settingAsked, type AskedAccess } from "./tool-access.js";

/** What a person may do themselves, by their Role card and in the Thread they work in. */
export interface MakerRights extends Readonly<
  Record<Exclude<NeededRight, "nothing-is-enough">, boolean>
> {
  readonly web: boolean;
  /** Write files at Allowed, elsewhere than in the work's places too. */
  readonly writeFiles: boolean;
  /** The Installed apps whose status, and whose logs, they may not read with nobody asked first. */
  readonly closedApps: Readonly<Record<AppReading, readonly string[]>>;
}

/** What the access list asks of a maker: any command in that Thread too, the creates with nobody asked first. */
type NeededRight = NonNullable<ReturnType<typeof shelfToolAccessEntry>["maker"]>["needs"];

/** What a version could do that its maker may not do themselves. */
export type MakerLack = "web" | "secrets" | ShelfToolMakerLackKey;

/**
 * Why a version isn't used before a user reviewed it (spec §2.19, "A version that waits for you").
 * Asking for more than is allowed isn't kept here, as what is allowed changes.
 */
export type WaitReason =
  | { readonly kind: "maker-lacks"; readonly lacks: readonly MakerLack[] }
  /** `by` made the version, or went back to it. */
  | { readonly kind: "older-data"; readonly by: ShelfToolAuthor }
  | { readonly kind: "made-from-waiting"; readonly version: number };

/**
 * Spec §2.19, "Authority and tools": what each access needs of the version's maker, for the
 * Installed apps `picked` for the tool now.
 */
export function makerLacks(
  asked: AskedAccess,
  rights: MakerRights,
  picked: ToolInstalledApps,
): WaitReason[] {
  const lacks: MakerLack[] = [
    ...(rights.web ? [] : (["web"] as const)),
    ...SHELF_TOOL_MAKER_LACK_KEYS.filter((key) => {
      const maker = shelfToolAccessEntry(key).maker;
      if (asked[key] === undefined || maker === null) return false;
      const { needs, needsToo } = maker;
      if (needs === "nothing-is-enough" || !rights[needs]) return true;
      const reading = APP_READINGS.find((each) => ROW_OF_READING[each] === key);
      if (reading && picked[key]?.some((id) => rights.closedApps[reading].includes(id))) {
        return true;
      }
      return (
        needsToo !== undefined &&
        needsToo.setting === settingAsked(asked, key) &&
        !rights[needsToo.right]
      );
    }),
  ];
  return lacks.length === 0 ? [] : [{ kind: "maker-lacks", lacks }];
}

/** The reasons for a tool with a secret set, which no person's version uses before a user reviewed it. */
export function withSecretsLack(reasons: readonly WaitReason[]): readonly WaitReason[] {
  const lacks = reasons.flatMap((reason) => (reason.kind === "maker-lacks" ? reason.lacks : []));
  return [
    { kind: "maker-lacks", lacks: [...new Set<MakerLack>([...lacks, "secrets"])] },
    ...reasons.filter(({ kind }) => kind !== "maker-lacks"),
  ];
}

/** The reasons once the tool has no secret set. */
export function withoutSecretsLack(reasons: readonly WaitReason[]): readonly WaitReason[] {
  return reasons.flatMap((reason): readonly WaitReason[] => {
    if (reason.kind !== "maker-lacks") return [reason];
    const lacks = reason.lacks.filter((lack) => lack !== "secrets");
    return lacks.length === 0 ? [] : [{ ...reason, lacks }];
  });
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
