import type { BriefRoutine } from "../domain/brief.js";

/** What gives an Agent Stage's Brief its Routine section; Routines, as The Office starts. */
export interface BriefRoutineSource {
  /** The Routine's run the Task is; undefined for a Task of no Routine. */
  forTask(taskId: string): Promise<BriefRoutine | undefined>;
}
