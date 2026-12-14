import { CARETAKER } from "../../people/index.js";
import type { Thread } from "../domain/thread.js";

/** Only the Caretaker's chat has Allow changes (spec §2.4.1): Threads on Tasks keep the Office rules. */
export function hasAllowChanges({ home, roleKey }: Pick<Thread, "home" | "roleKey">): boolean {
  return home.kind === "chat" && roleKey === CARETAKER;
}
