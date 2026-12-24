import type { OfficeAction } from "@the-office/contracts";
import type { z } from "zod";
import type { ActedBy } from "../../domain/acted-by.js";
import type { PersonCard } from "../../ports/session-people-source.js";

/**
 * Where a person's call comes from, for the actions whose record keeps it: the Thread (a Stage
 * Thread's too), and the Consultant, by their Role's key, whose Allow once let a held call run.
 */
export interface CallFrom {
  readonly threadId?: string;
  readonly allowedByConsultant?: string;
}

/**
 * Who asks an action of Projects: the signed-in user's own request, or an Agent's call (a Proposal
 * the user applied included). `actedBy` is who the actions that record it name: the user, the one
 * who applied the Proposal, or the person with the users behind their call; `from`, for a person's
 * call only, where it comes from.
 */
export interface Caller {
  readonly asker: "user" | "agent";
  actedBy(): Promise<ActedBy>;
  from?(): Promise<CallFrom>;
  /** The person's name and title now, for a person's call only. */
  card?(): Promise<PersonCard | undefined>;
}

/**
 * One of Projects' Office actions as Projects carries it out: `handle` for the user's request and
 * the Agent's call alike, by `caller`, its result answered to the web by `response` and worded to
 * the Agent by `words`.
 */
export interface ProjectActionHandler<Action extends OfficeAction, Result> {
  readonly action: Action;
  handle(input: z.output<Action["input"]>, caller: Caller): Promise<Result>;
  response(result: Result): z.input<Action["answer"]> | Promise<z.input<Action["answer"]>>;
  words(result: Result, input: z.output<Action["input"]>): string;
  /** The action's own refusal of an Agent's call, asked before the call runs or is held. */
  check?(input: z.output<Action["input"]>): Promise<string | undefined>;
  /** What the call does, one plain line each, as the approval card lists them. */
  approvalLines?(input: z.output<Action["input"]>): Promise<readonly string[]>;
}

/** A handler with its action's types left behind, as the routes and tools look it up by name. */
export type AnyProjectActionHandler = ProjectActionHandler<OfficeAction, unknown>;

export function handler<Action extends OfficeAction, Result>(
  each: ProjectActionHandler<Action, Result>,
): AnyProjectActionHandler {
  return each as unknown as AnyProjectActionHandler;
}
