/**
 * What the walk asks before each Agent Stage of a Routine's Task (spec §2.20, "Parked by the cap");
 * the composition root binds it to Work's `RoutineCapParks`.
 */
export abstract class RoutineCaps {
  /**
   * Parks the Task when `engineId`, which its next Agent Stage runs on, is past its Routine's cap.
   * Whether it parked it; false for a Task no Routine made.
   */
  abstract holdForRoutineCap(taskId: string, engineId: string): Promise<boolean>;
}
