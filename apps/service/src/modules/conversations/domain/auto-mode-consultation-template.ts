import {
  promptTemplate,
  renderedPart,
  type PromptTexts,
} from "../../prompt-templates/index.domain.js";
import { criticalCategoriesList } from "../../people/index.domain.js";
import type { AutoModeRouting } from "./decision.js";

/**
 * What a person is told when a Decision is put to them in Auto mode, in the user's place (spec
 * §2.1.5): they answer it themselves, and pass it on to the user only as critical.
 */
export const AUTO_MODE_CONSULTATION = promptTemplate({
  key: "conversations.auto-mode-consultation",
  domain: "conversations",
  name: "Consultation in Auto mode",
  description:
    "What is added to a Consultation's opening when a Decision is put to the person in Auto mode: they answer in the user's place, and pass it on to the user only when it is critical.",
  variables: {
    topic: { kind: "text", description: "What the Decision is about, in words." },
    fellBack: {
      kind: "flag",
      description: "It reached them because the holder of the topic's duty couldn't answer.",
    },
    criticalCategories: {
      kind: "text",
      description:
        "The critical categories, one per line with its key, from The Office's definition.",
    },
  },
  text: `Auto mode is on where this was asked, so this Decision, about {{topic}}, is put to you in the user's place{{#fellBack}}, as whoever holds that topic couldn't answer it{{/fellBack}}. Answer it yourself, as the user would, with your own judgement and tools; the user is not waiting on it.

Pass it on to the user, with the \`critical\` field of answer_consultation's passOn naming one of these categories and \`why\` saying why it applies, only when it is critical:

{{criticalCategories}}

The user sees your category and reason on the card and judges them. Anything else, answer. You may instead pass it on to another person, with no category.`,
});

/** The Consultation's Auto mode part, for a Decision routed in Auto mode. */
export function autoModeConsultationPart(
  prompts: PromptTexts,
  { topicWords, routing }: { readonly topicWords: string; readonly routing: AutoModeRouting },
): string {
  return renderedPart(prompts, AUTO_MODE_CONSULTATION, {
    topic: topicWords,
    fellBack: routing.fellBack,
    criticalCategories: criticalCategoriesList(),
  });
}
