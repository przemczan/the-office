/** No Routine has this id: it may have been removed. */
export class RoutineNotFound extends Error {
  constructor(readonly routineId: string) {
    super(`There is no Routine "${routineId}": it may have been removed.`);
    this.name = "RoutineNotFound";
  }
}
