/** How a run came by a finding's Task (spec 2.20, "Findings"). */
export type FindingHow = "new" | "found-again" | "came-back" | "dropped-before";

/** How many findings' Tasks one run opens at most (spec 2.20, "Findings"). */
export const MOST_OPENED_BY_A_RUN = 10;

/**
 * A finding as one run came by it. It is recorded before its Task is made, so one whose Task isn't
 * there was cut short and counts for nothing.
 */
export interface RoutineFinding {
  readonly routineId: string;
  readonly runNumber: number;
  /** What names it from run to run, as `findingKeyOf` words it. */
  readonly key: string;
  readonly how: FindingHow;
  /** Its Task: the one opened now, or an earlier run's. */
  readonly taskId: string;
  /** The Done Task it had before; undefined unless it came back. */
  readonly cameBackFromTaskId: string | undefined;
  readonly foundAt: Date;
}

/** A finding's Task as it stands now; `open` until it is Done or Dropped. */
export interface FindingTask {
  readonly id: string;
  readonly title: string;
  readonly state: "open" | "done" | "dropped";
}

/** A run's finding with its Task. */
export interface RunFinding {
  readonly key: string;
  readonly how: FindingHow;
  readonly task: FindingTask;
}

/** The key without the differences of case and spacing an Agent may write it with. */
export function findingKeyOf(written: string): string {
  return written.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Whether the run opened the finding's Task itself. */
export function openedATask({ how }: Pick<RoutineFinding, "how">): boolean {
  return how === "new" || how === "came-back";
}

/** What finding the same thing again comes to, by the Task it had last; undefined when it had none. */
export function howFound(last: FindingTask | undefined): FindingHow {
  switch (last?.state) {
    case undefined:
      return "new";
    case "open":
      return "found-again";
    case "done":
      return "came-back";
    case "dropped":
      return "dropped-before";
  }
}
