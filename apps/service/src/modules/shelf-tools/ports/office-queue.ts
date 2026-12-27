/** Why the Tasks a tool queued wait, as the queue shows it, and until when at most. */
export interface HoldOfStarts {
  readonly reason: string;
  /** The same in a few words, for where room is short. */
  readonly short: string;
  readonly until: Date;
}

/** The queue of Tasks waiting to start, as far as a tool's daily token limit holds them. */
export abstract class OfficeQueue {
  /** Has the queue ask, for each tool that queued a Task, what holds its Tasks; undefined for nothing. */
  abstract holdStartsBy(hold: (toolId: string) => Promise<HoldOfStarts | undefined>): void;
  /** Starts every Task that can start now. */
  abstract release(): Promise<void>;
}
