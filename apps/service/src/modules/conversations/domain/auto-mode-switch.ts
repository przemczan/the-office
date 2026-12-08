import type { InitiativeThreadKind } from "./thread-changes.js";
import { isPersonsThread, type Thread } from "./thread.js";

/**
 * The Auto mode switch a form asked in a Thread follows (spec §2.1.5 "Decisions in Auto mode"): the
 * Task's, for one in a Stage Thread or in the Task's own planning Thread, or for one an Initiative's
 * planning Thread asks on one of its Tasks; the Initiative's, for one that Thread asks on the
 * Initiative as a whole.
 */
export type AutoModeSwitch =
  | { readonly kind: "task"; readonly taskId: string }
  | { readonly kind: "initiative"; readonly initiativeId: string };

/** Where a Decision is asked, as the rule of `autoModeSwitchOf` reads it. */
export interface AskedIn {
  readonly thread: Thread;
  /** The Task an Initiative's planning Thread names; undefined for one on the Initiative. */
  readonly taskId: string | undefined;
  /** Which of its Initiative's Threads the Thread is; undefined off one. */
  readonly initiativeThread: InitiativeThreadKind | undefined;
  /** Whether the Thread is a person's own Thread on its Task in which they plan it. */
  readonly plansTheTask: boolean;
}

/**
 * The switch whose Auto mode routes a form asked `in` there; undefined where none does: a shaping
 * Thread, a chat, a Consultation, or a person's Thread on a Task they don't plan.
 */
export function autoModeSwitchOf({
  thread,
  taskId,
  initiativeThread,
  plansTheTask,
}: AskedIn): AutoModeSwitch | undefined {
  const { home } = thread;
  if (home.kind === "task") {
    const planning = isPersonsThread(thread) && plansTheTask;
    return thread.stageThread || planning ? { kind: "task", taskId: home.taskId } : undefined;
  }
  if (home.kind !== "initiative" || initiativeThread !== "planning") return undefined;
  return taskId === undefined
    ? { kind: "initiative", initiativeId: home.initiativeId }
    : { kind: "task", taskId };
}
