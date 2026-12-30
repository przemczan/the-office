import { fencesOf } from "./fences.ts";
import { partSchema, type Part } from "./parts.ts";

/** The language of a fenced block that holds one drawn part as JSON: the simpler alternative. */
export const OWN_BLOCK = "drawn";

export const OWN_BLOCK_INSTRUCTIONS = `## Drawn parts

Your answer is Markdown. Where figures or a list of Tasks read better drawn, add a fenced block with the language \`${OWN_BLOCK}\` holding one JSON object. An answer can hold several blocks, with Markdown around them. Answer in Markdown alone when nothing is worth drawing.

One of these, by its "part"; a field marked ? can be left out:

- Chart: {"part":"chart","kind":"bar"|"stacked-bar"|"line"|"donut","title":string,"labels":string[],"series":[{"name":string,"values":number[]}]}. Each series has one number per label; a donut has one series. At most 31 labels and 6 series.
- Stat cards, up to 6 headline figures: {"part":"stat-cards","cards":[{"label":string,"value":string,"note"?:string}]}
- Comparison of 2 to 4 things side by side: {"part":"comparison","title":string,"sides":string[],"rows":[{"label":string,"values":string[]}]}. Each row has one value per side.
- List of Tasks: {"part":"task-list","title":string,"tasks":[{"id":string,"title":string,"state":string,"note"?:string}]}. "id" is the Task's full id.

Rules:
- Strict JSON: double quotes, no comments, no trailing commas.
- Use only figures you were given or worked out from them.
- Don't repeat in words everything a block shows; add a sentence with what it means.

Example:

Most Tasks were done on Tuesday.

\`\`\`${OWN_BLOCK}
{"part":"chart","kind":"bar","title":"Tasks done","labels":["Mon","Tue"],"series":[{"name":"Done","values":[2,5]}]}
\`\`\`
`;

export type OwnBlock =
  | { readonly state: "drawn"; readonly part: Part }
  | { readonly state: "streaming" }
  | { readonly state: "wrong"; readonly why: string };

export function readOwnBlock(code: string): OwnBlock {
  let json: unknown;
  try {
    json = JSON.parse(code);
  } catch (error) {
    return { state: "wrong", why: `not JSON: ${String(error)}` };
  }
  const read = partSchema.safeParse(json);
  if (read.success) return { state: "drawn", part: read.data };
  const issues = read.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`);
  return { state: "wrong", why: issues.join("; ") };
}

/** Every block of an answer in our own format. */
export function ownBlocksOf(answer: string): OwnBlock[] {
  return fencesOf(answer)
    .filter(({ language }) => language === OWN_BLOCK)
    .map(({ code, closed }) => (closed ? readOwnBlock(code) : { state: "streaming" }));
}
