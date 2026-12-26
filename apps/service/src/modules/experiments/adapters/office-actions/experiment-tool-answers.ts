import type { OfficeToolResult } from "../../../engine/index.js";
import { ProjectNotFound } from "../../../projects/index.js";
import { ExperimentNotFound } from "../../domain/experiment-not-found.js";
import { ExperimentRefused } from "../../domain/experiment-refused.js";
import { TryNotFound } from "../../domain/try-not-found.js";

/** Whether the error is one of Experiments' own refusals, whose words an Agent can act on. */
export function isExperimentsRefusal(error: unknown): error is Error {
  return (
    error instanceof ExperimentRefused ||
    error instanceof ExperimentNotFound ||
    error instanceof ProjectNotFound ||
    error instanceof TryNotFound
  );
}

/** Experiments' refusals answer the Agent in words; anything else fails the call. */
export async function answered(read: () => Promise<string>): Promise<OfficeToolResult> {
  try {
    return { text: await read(), isError: false };
  } catch (error) {
    if (isExperimentsRefusal(error)) return { text: error.message, isError: true };
    throw error;
  }
}
