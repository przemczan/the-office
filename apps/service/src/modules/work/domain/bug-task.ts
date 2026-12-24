import type { NewTask } from "./task.js";

/** A Bug Task as The Office words it, from a Decision or a statement: a Bug of normal priority. */
export function newBugTask({
  title,
  description,
  projectId,
}: Pick<NewTask, "title" | "description" | "projectId">): NewTask {
  return { title, description, projectId, priority: "normal", kind: "bug" };
}
