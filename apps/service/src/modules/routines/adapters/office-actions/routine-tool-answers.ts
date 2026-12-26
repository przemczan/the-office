import type { OfficeToolResult } from "../../../engine/index.js";
import { ProjectNotFound } from "../../../projects/index.js";
import { RoutineNotFound } from "../../domain/routine-not-found.js";
import { RoutineRefused } from "../../domain/routine-refused.js";

/** Whether the error is one of Routines' own refusals, whose words an Agent can act on. */
export function isRoutinesRefusal(error: unknown): error is Error {
  return (
    error instanceof RoutineRefused ||
    error instanceof RoutineNotFound ||
    error instanceof ProjectNotFound
  );
}

/** Routines' refusals answer the Agent in words; anything else fails the call. */
export async function answered(read: () => Promise<string>): Promise<OfficeToolResult> {
  try {
    return { text: await read(), isError: false };
  } catch (error) {
    if (isRoutinesRefusal(error)) return { text: error.message, isError: true };
    throw error;
  }
}
