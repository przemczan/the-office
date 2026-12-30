import { library } from "./library.tsx";

/**
 * The instructions, with every part of OpenUI that calls data, keeps state or acts left out. Its own
 * `inlineMode` is off too: it is written for editing a dashboard, and tells the model to draw nothing
 * when the user asks a question. The preamble and the first rule say where the fence goes instead.
 */
export const OPENUI_INSTRUCTIONS = library.prompt({
  toolCalls: false,
  bindings: false,
  builtinFunctions: false,
  preamble: `## Drawn parts

Your answer is Markdown. Where figures or a list of Tasks read better drawn, add a fenced block with the language \`openui-lang\` holding one openui-lang program. An answer can hold several blocks, each with a root of its own, with Markdown around them. Answer in Markdown alone when nothing is worth drawing.`,
  additionalRules: [
    "These rules are for what is inside a fenced block; everything outside it is Markdown.",
    "Use only figures you were given or worked out from them.",
    "Don't repeat in words everything a block shows; add a sentence with what it means.",
  ],
  examples: [
    `Most Tasks were done on Tuesday.

\`\`\`openui-lang
root = Drawn([done])
done = Chart("bar", "Tasks done", ["Mon", "Tue"], [Series("Done", [2, 5])])
\`\`\``,
  ],
});
