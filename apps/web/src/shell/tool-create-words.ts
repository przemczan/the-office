import type { ShelfToolCallOutcome, ShelfToolRequestContent } from "@the-office/contracts";

/** How The Office words what a tool asks first, on its card in Needs you and in its window. */
const WORDS = {
  task: {
    done: "The Task was created in Backlog.",
    notDone: "The Task wasn't created.",
    noText: "It has no Description.",
  },
  idea: {
    done: "The Idea was created.",
    notDone: "The Idea wasn't created.",
    noText: "It has no notes.",
  },
  question: {
    done: "The question was put.",
    notDone: "The question wasn't put.",
    noText: "It has no material.",
  },
} as const;

/** "asks to create a Task", after the tool's name. */
export function asksWords(content: ShelfToolRequestContent): string {
  switch (content.record) {
    case "task":
      return "asks to create a Task";
    case "idea":
      return "asks to capture an Idea";
    case "question":
      return `asks to put a question to ${content.person.name}`;
  }
}

/** The answer that allows it: "Create the Task". */
export function allowWords(content: ShelfToolRequestContent): string {
  switch (content.record) {
    case "task":
      return "Create the Task";
    case "idea":
      return "Create the Idea";
    case "question":
      return `Ask ${content.person.name}`;
  }
}

/** The answer that declines it. */
export function declineWords({ record }: ShelfToolRequestContent): string {
  return record === "question" ? "Don't ask" : "Don't create it";
}

/** What stands for a text the tool left empty. */
export function noTextWords({ record }: ShelfToolRequestContent): string {
  return WORDS[record].noText;
}

/** How what the user allowed ended, as the toast says it, with why when nothing came of it. */
export function requestOutcomeWords(
  { record }: ShelfToolRequestContent,
  outcome: ShelfToolCallOutcome,
): string {
  const { done, notDone } = WORDS[record];
  return "refusal" in outcome ? `${notDone} ${outcome.refusal.message}` : done;
}
