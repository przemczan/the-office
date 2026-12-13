import type { OfficeAction, OfficeActionSubject } from "@the-office/contracts";
import type { z } from "zod";
import type { Author } from "../../domain/author.js";

/**
 * Where a person's call of an Office tool comes from, for the actions whose record keeps it: the
 * Thread (a Stage Thread's too), the Task that Thread is on, and the Consultant, by their Role's key,
 * whose Allow once let a held call run.
 */
export interface WorkCallFrom {
  readonly threadId?: string;
  readonly taskId?: string;
  readonly allowedByConsultant?: string;
}

/**
 * One of Work's Office actions as Work carries it out: `handle` for the user's request and the
 * Agent's call alike, by `by`, its result answered to the web by `response` and worded to the Agent
 * by `words`. `from` is given for a person's call only.
 */
export interface WorkActionHandler<Action extends OfficeAction, Result> {
  readonly action: Action;
  handle(
    input: z.output<Action["input"]>,
    by: Author,
    from?: () => Promise<WorkCallFrom>,
  ): Promise<Result>;
  response(result: Result): Promise<z.input<Action["answer"]>>;
  words(result: Result, input: z.output<Action["input"]>): Promise<string>;
  /** The action's own refusal of an Agent's call, asked before the call runs or is held. */
  check?(input: z.output<Action["input"]>): Promise<string | undefined>;
  /** What the call does, one plain line each, as the approval card lists them. */
  approvalLines?(input: z.output<Action["input"]>): Promise<readonly string[]>;
  /**
   * For an action ruled by the group of the record it acts on (a wait, by the record that waits):
   * the group and subject this call is ruled by, one of `alsoRuledBy` or the declaration's own.
   */
  ruledAs?(
    input: z.output<Action["input"]>,
  ): Promise<{ readonly group: string; readonly subject: OfficeActionSubject } | undefined>;
  readonly alsoRuledBy?: readonly string[];
}

/** A handler with its action's types left behind, as the routes and tools look it up by name. */
export type AnyWorkActionHandler = WorkActionHandler<OfficeAction, unknown>;

export function handler<Action extends OfficeAction, Result>(
  each: WorkActionHandler<Action, Result>,
): AnyWorkActionHandler {
  return each as unknown as AnyWorkActionHandler;
}
