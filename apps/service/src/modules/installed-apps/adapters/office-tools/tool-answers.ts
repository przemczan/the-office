import type { OfficeToolResult } from "../../../engine/index.js";
import { InstalledAppNotFound, InstalledAppRefused } from "../../domain/installed-app-refused.js";

export function answer(text: string): OfficeToolResult {
  return { text, isError: false };
}

export function refusal(text: string): OfficeToolResult {
  return { text, isError: true };
}

export function isRefusal(error: unknown): error is InstalledAppNotFound | InstalledAppRefused {
  return error instanceof InstalledAppNotFound || error instanceof InstalledAppRefused;
}

/** The words `work` is refused in; undefined when it isn't. */
export async function wordsOfRefusal(work: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await work();
    return undefined;
  } catch (error) {
    if (isRefusal(error)) return error.message;
    throw error;
  }
}
