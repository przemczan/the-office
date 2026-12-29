import type { UsageEstimate } from "./usage-estimate.js";

/** A done Task with the Usage estimate its latest Start kept. */
export interface DoneTaskEstimate {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  readonly pipelineId: string | undefined;
  /** Undefined for a Task last started before The Office kept estimates. */
  readonly estimate: (UsageEstimate & { readonly startedAt: Date }) | undefined;
}
