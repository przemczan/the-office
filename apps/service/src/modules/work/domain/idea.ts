import type { Creator } from "./author.js";
import { titleProblem } from "./title.js";

/** Shaped is an Idea that became a Task or an Initiative, which names it as its origin. */
export type IdeaState = "new" | "shaped" | "dropped";

/** A thought captured quickly and not yet shaped into work (spec §2.1). */
export interface Idea {
  readonly id: string;
  readonly title: string;
  readonly notes: string;
  /** Undefined for an Idea captured Office-wide. */
  readonly projectId: string | undefined;
  readonly state: IdeaState;
  /** The Task it was shaped into; undefined unless shaped into one. */
  readonly taskId: string | undefined;
  /** The Initiative it was shaped into; undefined unless shaped into one. */
  readonly initiativeId: string | undefined;
  /**
   * The Task it was found while working on, set as it is captured in a person's Thread on that
   * Task and never changed; undefined for none.
   */
  readonly foundWhileWorkingOn: string | undefined;
  readonly capturedBy: Creator;
  readonly capturedAt: Date;
  /** When it was dropped, kept so a dropped Idea reads as one; undefined unless dropped. */
  readonly droppedAt: Date | undefined;
}

/** What capturing an Idea takes; the rest is set by The Office. */
export type NewIdea = Pick<Idea, "title" | "notes" | "projectId">;

/** What editing an Idea changes: the same as capturing one takes. */
export type IdeaEdit = NewIdea;

export function trimmedNewIdea(idea: NewIdea): NewIdea {
  return { title: idea.title.trim(), notes: idea.notes.trim(), projectId: idea.projectId };
}

/** Why a new Idea can't be captured; that its Project exists is checked by the caller. */
export function newIdeaProblems(idea: NewIdea): string[] {
  const problem = titleProblem(idea.title, "Idea");
  return problem ? [problem] : [];
}
