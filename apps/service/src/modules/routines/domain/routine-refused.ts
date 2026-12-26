/** A Routine's save, confirmation or switch that breaks its rules, with every reason. */
export class RoutineRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "RoutineRefused";
  }
}
