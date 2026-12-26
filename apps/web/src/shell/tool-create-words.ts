import type { ShelfToolCallOutcome, ShelfToolCreateContent } from "@the-office/contracts";

/** How The Office words what a tool asks to create, on its card in Needs you and in its window. */
const WORDS = {
  task: {
    asks: "asks to create a Task",
    create: "Create the Task",
    created: "The Task was created in Backlog.",
    notCreated: "The Task wasn't created.",
    noText: "It has no Description.",
  },
  idea: {
    asks: "asks to capture an Idea",
    create: "Create the Idea",
    created: "The Idea was created.",
    notCreated: "The Idea wasn't created.",
    noText: "It has no notes.",
  },
} as const;

export const DONT_CREATE_IT = "Don't create it";

/** "asks to create a Task", after the tool's name. */
export function asksWords({ record }: ShelfToolCreateContent): string {
  return WORDS[record].asks;
}

/** "Create the Task". */
export function createWords({ record }: ShelfToolCreateContent): string {
  return WORDS[record].create;
}

/** What stands for a text the tool left empty. */
export function noTextWords({ record }: ShelfToolCreateContent): string {
  return WORDS[record].noText;
}

/** How a create the user allowed ended, as the toast says it, with why when nothing was made. */
export function createOutcomeWords(
  { record }: ShelfToolCreateContent,
  outcome: ShelfToolCallOutcome,
): string {
  const { created, notCreated } = WORDS[record];
  return "refusal" in outcome ? `${notCreated} ${outcome.refusal.message}` : created;
}
