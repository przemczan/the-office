import { Injectable } from "@nestjs/common";
import type { BriefRoutine } from "../domain/brief.js";
import type { BriefRoutineSource } from "../ports/brief-routine.js";

/**
 * The Routine section of an Agent Stage's Brief, given by Routines as The Office starts: Routines
 * calls Conversations, so Conversations can't ask it directly (the module template's registry).
 */
@Injectable()
export class BriefRoutineRegistry {
  private registered: BriefRoutineSource | undefined;

  register(source: BriefRoutineSource): void {
    this.registered = source;
  }

  /** Undefined for a Task of no Routine, or when nothing is registered. */
  async forTask(taskId: string): Promise<BriefRoutine | undefined> {
    return this.registered?.forTask(taskId);
  }
}
