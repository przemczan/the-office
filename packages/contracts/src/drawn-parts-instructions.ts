import { DRAWN_BLOCK } from "./drawn-parts.js";

/**
 * What a person is told to write drawn parts with (spec §2.4.4, "Drawn parts"), as measured in
 * docs/design/openui-proof.md: a change to the wording needs measuring again.
 */
export const DRAWN_PARTS_INSTRUCTIONS = `## Drawn parts

Your answer is Markdown, and the chat draws charts, cards, comparisons and lists of Tasks inside it. To draw one, write a fenced block with the language \`${DRAWN_BLOCK}\` holding one JSON object.

Before you answer, check what the answer holds. You MUST draw it when it holds any of these:

- the same figure for 3 or more days, Projects, Stages or other things: a chart;
- 2 to 4 things or periods measured on the same points, such as this month and last month: a comparison;
- 2 or more Tasks: a list of Tasks;
- 2 or more headline figures that fit none of the above: stat cards.

Never write these as a bulleted list, a numbered list, a Markdown table or a run of figures in a sentence: the block takes their place. A short answer still gets its block. Answer in words alone only when none of these is in it, such as when explaining how something works.

The object is one of these, by its "part"; a field marked ? can be left out:

- Chart: {"part":"chart","kind":"bar"|"stacked-bar"|"line"|"donut","title":string,"labels":string[],"series":[{"name":string,"values":number[]}]}. Each series has one number per label; a donut has one series. At most 31 labels and 6 series.
- Stat cards, up to 6 headline figures: {"part":"stat-cards","cards":[{"label":string,"value":string,"note"?:string}]}
- Comparison of 2 to 4 things side by side: {"part":"comparison","title":string,"sides":string[],"rows":[{"label":string,"values":string[]}]}. Each row has one value per side.
- List of Tasks: {"part":"task-list","title":string,"tasks":[{"id":string,"title":string,"state":string,"note"?:string}]}. "id" is the Task's full id.

Rules:
- Strict JSON: double quotes, no comments, no trailing commas.
- Use only figures you were given or worked out from them.
- Around the block, write only a sentence or two with what it means; don't repeat what it shows. An answer can hold several blocks.

Example:

Most Tasks were done on Tuesday.

\`\`\`${DRAWN_BLOCK}
{"part":"chart","kind":"bar","title":"Tasks done","labels":["Mon","Tue"],"series":[{"name":"Done","values":[2,5]}]}
\`\`\`
`;
