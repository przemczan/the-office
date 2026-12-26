import type { Experiment } from "../domain/experiment.js";

/** An Agent beginning a try, or going on with one (spec 2.21, "Who runs the tries"). */
export interface AgentRequest {
  readonly experiment: Experiment;
  readonly roleKey: string;
  /** The Experiment's Thread; undefined before its first try. */
  readonly threadId: string | undefined;
  /** Starts a fresh session; otherwise the Context policy decides. */
  readonly fresh: boolean;
  /** What the person does in the Experiment, the same every try. */
  readonly instructions: string;
  /** What a new session's Brief starts with. */
  readonly record: string;
  /** What is asked now: after the Brief, or alone in a session that goes on. */
  readonly work: string;
  /** What is asked once the turn was stopped at the Hard limit, before `restart`. */
  readonly hardLimitMessage: string;
  /** Why the file at the path, from the repository's root, may not be edited; undefined when it may. */
  readonly editRefusal: (path: string) => string | undefined;
  /** Told as the running turn's tokens grow, cache reads left out. */
  readonly onTurnTokens: (soFar: number) => void;
}

/** How a turn of the Agent's ended. */
export interface AgentTurn {
  /** Cache reads left out. */
  readonly tokens: number;
  /** Why the engine ended it without finishing it. */
  readonly problem: string | undefined;
  /** Set when the engine refused it as a usage window is used up. */
  readonly usedUpWindow: { readonly window: string; readonly resetsAt: Date } | undefined;
}

/** The Agent's session at work, its first turn begun. */
export interface AgentAtWork {
  readonly threadId: string;
  /** The turn running now, as it ends. */
  nextTurn(): Promise<AgentTurn>;
  /** Logs `why`, sends the text and answers the turn that answers it. */
  send(text: string, why: string): Promise<AgentTurn>;
  /** Cuts the running turn; nothing between turns. */
  interrupt(): Promise<void>;
  isPastSoftLimit(): boolean;
  isPastHardLimit(): boolean;
  /** Goes on in a fresh session, whose turn `nextTurn` then reads. */
  restart(asked: { readonly record: string; readonly work: string }): Promise<void>;
  /** The Agent's last words since its work began here; undefined for none. */
  lastWords(): Promise<string | undefined>;
  end(): Promise<void>;
}

export abstract class ExperimentAgents {
  abstract open(request: AgentRequest): Promise<AgentAtWork>;
  /** Removes the Experiment's Thread; nothing when it has none. */
  abstract removeThread(experimentId: string): Promise<void>;
}
