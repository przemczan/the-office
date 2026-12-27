import type { BackgroundPart, Declaration } from "../../domain/declaration.js";
import type { ToolEventKind } from "../../domain/tool-event.js";
import type { MakerLack, WaitReason } from "../../domain/version-review.js";

/**
 * Keeps what the release before reads of a version within what it knows, as its contract refuses the
 * whole tool over one word it doesn't, so an update's rollback leaves every tool's page opening. What
 * it doesn't know stands beside, in fields it passes over: when it changes the reasons of a version,
 * the whole ones go with them. It goes once no release that reads it can be rolled back to.
 */

type LacksReason = Extract<WaitReason, { readonly kind: "maker-lacks" }>;

export type StoredWaitReason =
  | Exclude<WaitReason, LacksReason>
  /** `everyLack` is there when `lacks` leaves some out. */
  | (LacksReason & { readonly everyLack?: LacksReason["lacks"] });

/** A schedule is missing in a version saved before there were any. */
export type StoredBackground = Omit<BackgroundPart, "schedule"> &
  Partial<Pick<BackgroundPart, "schedule">> & {
    /** There when `events` leaves some out. */
    readonly everyEvent?: BackgroundPart["events"];
  };

const KNOWN_LACKS: ReadonlySet<MakerLack> = new Set([
  "web",
  "reach-home-network",
  "read-stats",
  "create-ideas",
  "create-tasks",
]);
/** Stands for lacks it knows none of: with no reason left, that release would use the version. */
const LACK_INSTEAD: MakerLack = "web";

const KNOWN_EVENTS: ReadonlySet<ToolEventKind> = new Set([
  "task.created",
  "task.state-changed",
  "task.done",
  "task.dropped",
  "initiative.state-changed",
  "idea.captured",
  "idea.shaped",
  "idea.dropped",
  "request.answered",
]);

export function storedReasons(reasons: readonly WaitReason[]): readonly StoredWaitReason[] {
  return reasons.map((reason) => {
    if (reason.kind !== "maker-lacks") return reason;
    const known = reason.lacks.filter((lack) => KNOWN_LACKS.has(lack));
    if (known.length === reason.lacks.length) return reason;
    const lacks = known.length === 0 ? [LACK_INSTEAD] : known;
    return { ...reason, lacks, everyLack: reason.lacks };
  });
}

export function reasonsOf(stored: readonly StoredWaitReason[]): readonly WaitReason[] {
  return stored.map((reason) => {
    if (reason.kind !== "maker-lacks") return reason;
    const { everyLack, ...kept } = reason;
    return { ...kept, lacks: everyLack ?? kept.lacks };
  });
}

export function storedBackground(background: Declaration["background"]): StoredBackground | null {
  if (!background) return null;
  const events = background.events.filter((kind) => KNOWN_EVENTS.has(kind));
  return events.length === background.events.length
    ? background
    : { ...background, events, everyEvent: background.events };
}

export function backgroundOf(stored: StoredBackground | null | undefined): BackgroundPart | null {
  if (!stored) return null;
  const { everyEvent, ...background } = stored;
  return {
    ...background,
    events: everyEvent ?? background.events,
    schedule: background.schedule ?? null,
  };
}
