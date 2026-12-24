/** A Thread's work, as the Brief's parts other modules give read it: its Task or its Initiative. */
export interface BriefWork {
  readonly kind: "task" | "initiative";
  readonly id: string;
}
