import type { Task, TaskSummary } from "@the-office/contracts";
import { canHoldBack } from "../../shell/work/initiative-progress.ts";

/** The toast after Park: a started Task is held once its turn ends, a Paused one is parked now. */
export function parkedToastWords(state: Task["state"]): string {
  return state === "parked"
    ? "Parked: its slot is free."
    : "Parking once the Agent's current turn ends.";
}

/** The toast after Unpark, when nothing queued it. */
export const UNPARKED_TOAST = "Resumed.";

/** The Park window's line on what the Task will wait for. */
export function waitSummary(count: number): string {
  if (count === 0) return "It waits for no Task: it stays parked until you unpark it.";
  if (count === 1) return "It waits for 1 Task. Once it's Done, it resumes by itself.";
  return `It waits for ${count} Tasks. Once each is Done, it resumes by itself.`;
}

/** The Tasks a Parked Task still waits for: its blockers that aren't Done or Dropped. */
export function parkedWaits(
  task: Pick<TaskSummary, "blockedBy">,
  tasks: readonly TaskSummary[],
): TaskSummary[] {
  return task.blockedBy
    .flatMap((id) => tasks.find((each) => each.id === id) ?? [])
    .filter(canHoldBack);
}

/** How a Parked Task's control bar names what it waits for. */
export function parkedUntilWords(waits: readonly Pick<TaskSummary, "title">[]): string {
  const [only] = waits;
  if (waits.length === 1 && only) return `“${only.title}” is Done`;
  return `${waits.length} Tasks are Done`;
}
