import type { ShelfToolCallOutcome, ShelfToolRequestContent } from "@the-office/contracts";

interface RequestWords {
  /** "asks to create a Task", after the tool's name. */
  readonly asks: string;
  /** The answer that allows it: "Create the Task". */
  readonly allow: string;
  /** The answer that declines it. */
  readonly decline: string;
  /** How what the user allowed ended, as the toast says it. */
  readonly done: string;
  readonly notDone: string;
}

/** How The Office words what a tool asks first, on its card in Needs you and in its window. */
export function requestWords(content: ShelfToolRequestContent): RequestWords {
  switch (content.record) {
    case "task":
      return {
        asks: "asks to create a Task",
        allow: "Create the Task",
        decline: "Don't create it",
        done: "The Task was created in Backlog.",
        notDone: "The Task wasn't created.",
      };
    case "idea":
      return {
        asks: "asks to capture an Idea",
        allow: "Create the Idea",
        decline: "Don't create it",
        done: "The Idea was created.",
        notDone: "The Idea wasn't created.",
      };
    case "question":
      return {
        asks: `asks to put a question to ${content.person.name}`,
        allow: `Ask ${content.person.name}`,
        decline: "Don't ask",
        done: "The question was put.",
        notDone: "The question wasn't put.",
      };
    case "change": {
      const { name, aName } = WORK_NAMES[content.of];
      return {
        asks: `asks to change ${aName}`,
        allow: "Change it",
        decline: "Don't change it",
        done: `The ${name} was changed.`,
        notDone: `The ${name} wasn't changed.`,
      };
    }
    case "drop": {
      const { name, aName } = WORK_NAMES[content.of];
      return {
        asks: `asks to drop ${aName}`,
        allow: "Drop it",
        decline: "Don't drop it",
        done: `The ${name} was dropped.`,
        notDone: `The ${name} wasn't dropped.`,
      };
    }
    case "start":
      return {
        asks: "asks to start a Task",
        allow: "Start it",
        decline: "Don't start it",
        // The answer doesn't say which of the two it was.
        done: "The Task was started, or waits in the queue.",
        notDone: "The Task wasn't started.",
      };
  }
}

export const WORK_NAMES = {
  task: { name: "Task", aName: "a Task" },
  idea: { name: "Idea", aName: "an Idea" },
} as const;

/** How what the user allowed ended, as the toast says it, with why when nothing came of it. */
export function requestOutcomeWords(
  content: ShelfToolRequestContent,
  outcome: ShelfToolCallOutcome,
): string {
  const { done, notDone } = requestWords(content);
  return "refusal" in outcome ? `${notDone} ${outcome.refusal.message}` : done;
}
