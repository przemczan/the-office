import { HttpException } from "@nestjs/common";
import type { OfficeAction } from "@the-office/contracts";
import type { z } from "zod";
import { EngineSettingsRefused } from "../../domain/engine-settings-refused.js";
import type { OfficeToolDraft, OfficeToolResult } from "../../ports/office-tool.js";

/** Who calls an action: the signed-in user, or a person (an Agent). */
export type EngineCaller = "user" | "person";

/**
 * One of Engine's Office actions as Engine carries it out: `handle` for the user's request and a
 * person's call alike (`by` tells them apart), its result answered to the web by `response` and
 * worded to the Agent by `words`; `draft` says what a call changes now, and `check` refuses a call
 * up front.
 */
export interface EngineActionHandler<Action extends OfficeAction, Result> {
  readonly action: Action;
  handle(input: z.output<Action["input"]>, by: EngineCaller): Promise<Result>;
  response(result: Result): Promise<z.input<Action["answer"]>>;
  words(result: Result, input: z.output<Action["input"]>): string;
  draft(input: z.output<Action["input"]>): Promise<OfficeToolDraft>;
  check?(input: z.output<Action["input"]>): string | undefined;
}

export type AnyEngineActionHandler = EngineActionHandler<OfficeAction, unknown>;

export function handler<Action extends OfficeAction, Result>(
  each: EngineActionHandler<Action, Result>,
): AnyEngineActionHandler {
  return each as unknown as AnyEngineActionHandler;
}

/** A refusal answers the Agent in its words; anything else fails the call. */
export async function answered(read: () => Promise<string>): Promise<OfficeToolResult> {
  try {
    return { text: await read(), isError: false };
  } catch (error) {
    if (error instanceof HttpException || error instanceof EngineSettingsRefused) {
      return { text: error.message, isError: true };
    }
    throw error;
  }
}
