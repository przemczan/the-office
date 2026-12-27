import { CARETAKER } from "../../people/index.js";
import type { Thread } from "../domain/thread.js";

/**
 * Only the Caretaker's chat has Allow changes (spec §2.4.1): Threads on Tasks keep the Office rules,
 * and so does one a Shelf tool started, or a Consultation called from it (spec §2.19.1).
 */
export function hasAllowChanges({
  home,
  roleKey,
  startedByTool,
}: Pick<Thread, "home" | "roleKey" | "startedByTool">): boolean {
  return home.kind === "chat" && roleKey === CARETAKER && !startedByTool;
}
