import { z } from "zod";
import { fencesOf, type Fence } from "./markdown-fences.js";
import { recordPath } from "./record-links.js";

/**
 * A drawn part of an answer (spec §2.4.4, "Drawn parts"): a fenced block in the language `drawn`,
 * holding one part as JSON. A model writes it, so everything in it is checked and limited here.
 */
export const DRAWN_BLOCK = "drawn";

const MOST_CHARACTERS = 20_000;
const MOST_POINTS = 31;
const MOST_SERIES = 6;
const MOST_CARDS = 6;
const MOST_SIDES = 4;
const MOST_ROWS = 20;
const LONGEST_WORDS = 200;

/** Words on one line: a line break in them would break the text a part is copied as. */
const words = z.string().transform(onOneLine).pipe(z.string().min(1).max(LONGEST_WORDS));

const chartSchema = z
  .object({
    part: z.literal("chart"),
    kind: z.enum(["bar", "stacked-bar", "line", "donut"]),
    title: words,
    labels: z.array(words).min(1).max(MOST_POINTS),
    series: z
      .array(z.object({ name: words, values: z.array(z.number()).min(1).max(MOST_POINTS) }))
      .min(1)
      .max(MOST_SERIES),
  })
  .refine(({ labels, series }) => series.every(({ values }) => values.length === labels.length), {
    message: "a series doesn't have one value per label",
  })
  .refine(({ kind, series }) => kind !== "donut" || series.length === 1, {
    message: "a donut has more than one series",
  })
  .refine(
    ({ kind, series }) =>
      kind !== "donut" || series.every(({ values }) => values.every((value) => value >= 0)),
    { message: "a donut has a value below zero" },
  );

const statCardsSchema = z.object({
  part: z.literal("stat-cards"),
  cards: z
    .array(z.object({ label: words, value: words, note: words.optional() }))
    .min(1)
    .max(MOST_CARDS),
});

const comparisonSchema = z
  .object({
    part: z.literal("comparison"),
    title: words,
    sides: z.array(words).min(2).max(MOST_SIDES),
    rows: z
      .array(z.object({ label: words, values: z.array(words) }))
      .min(1)
      .max(MOST_ROWS),
  })
  .refine(({ sides, rows }) => rows.every(({ values }) => values.length === sides.length), {
    message: "a row doesn't have one value per side",
  });

const taskListSchema = z.object({
  part: z.literal("task-list"),
  title: words,
  tasks: z
    .array(z.object({ id: z.uuid(), title: words, state: words, note: words.optional() }))
    .min(1)
    .max(MOST_ROWS),
});

export const drawnPartSchema = z.discriminatedUnion("part", [
  chartSchema,
  statCardsSchema,
  comparisonSchema,
  taskListSchema,
]);

export type DrawnPart = z.infer<typeof drawnPartSchema>;
export type DrawnChart = z.infer<typeof chartSchema>;
export type DrawnStatCards = z.infer<typeof statCardsSchema>;
export type DrawnComparison = z.infer<typeof comparisonSchema>;
export type DrawnTaskList = z.infer<typeof taskListSchema>;

/** What a drawn block holds. One that can't be drawn has its text when it is JSON that says anything. */
export type DrawnBlock =
  | { readonly state: "drawn"; readonly part: DrawnPart }
  | { readonly state: "wrong"; readonly why: string; readonly text: string | undefined };

export function readDrawnBlock(code: string): DrawnBlock {
  if (code.length > MOST_CHARACTERS) {
    return { state: "wrong", why: `over ${MOST_CHARACTERS} characters`, text: undefined };
  }
  let json: unknown;
  try {
    json = JSON.parse(code);
  } catch (error) {
    return { state: "wrong", why: `not JSON: ${String(error)}`, text: undefined };
  }
  const read = drawnPartSchema.safeParse(json);
  if (read.success) return { state: "drawn", part: read.data };
  const issues = read.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`);
  return { state: "wrong", why: issues.join("; "), text: jsonAsText(json) };
}

/** Every drawn block of a Markdown text, in its order. */
export function drawnBlocksOf(markdown: string): DrawnBlock[] {
  return fencesOf(markdown)
    .filter(({ language }) => language === DRAWN_BLOCK)
    .map(({ code }) => readDrawnBlock(code));
}

/** Whether the text stops inside a drawn block, as it does while its answer is still arriving. */
export function endsInsideDrawnBlock(markdown: string): boolean {
  const last = fencesOf(markdown).at(-1);
  return last?.language === DRAWN_BLOCK && !last.closed;
}

/** One line of a drawn part's text: its words, after a link to the Task it is about when it has one. */
export interface DrawnPartLine {
  readonly link?: { readonly words: string; readonly path: string };
  readonly words: string;
}

/** A drawn part in words: its title, then a line for each thing it shows. */
export interface DrawnPartWords {
  readonly title?: string;
  readonly lines: readonly DrawnPartLine[];
}

export function drawnPartWords(part: DrawnPart): DrawnPartWords {
  switch (part.part) {
    case "chart":
      return {
        title: part.title,
        lines: part.labels.map((label, index) => {
          const values = part.series.map(({ name, values: all }) =>
            part.kind === "donut" ? `${all[index]}` : `${name} ${all[index]}`,
          );
          return { words: `${label}: ${values.join("; ")}` };
        }),
      };
    case "stat-cards":
      return {
        lines: part.cards.map(({ label, value, note }) => ({
          words: `${label}: ${value}${note === undefined ? "" : ` (${note})`}`,
        })),
      };
    case "comparison":
      return {
        title: part.title,
        lines: part.rows.map(({ label, values }) => {
          const sides = values.map((value, index) => `${part.sides[index]} ${value}`);
          return { words: `${label}: ${sides.join("; ")}` };
        }),
      };
    case "task-list":
      return {
        title: part.title,
        lines: part.tasks.map(({ id, title, state, note }) => ({
          link: { words: title, path: recordPath({ kind: "task", taskId: id }) },
          words: `: ${state}${note === undefined ? "" : `; ${note}`}`,
        })),
      };
  }
}

/** A drawn part as Markdown that reads well as plain text. */
export function drawnPartAsText(part: DrawnPart): string {
  const { title, lines } = drawnPartWords(part);
  const list = lines.map(({ link, words: rest }) => {
    if (link === undefined) return `- ${rest}`;
    return `- [${link.words.replace(/[[\]\\]/g, "\\$&")}](${link.path})${rest}`;
  });
  return [...(title === undefined ? [] : [`${title}:`, ""]), ...list].join("\n");
}

/**
 * A Markdown text with its drawn blocks written as plain text, for every place that reads the text
 * rather than shows it. A block that has no text of its own stays as it was written.
 */
export function drawnPartsAsText(markdown: string): string {
  let text = "";
  let copied = 0;
  for (const fence of fencesOf(markdown)) {
    if (fence.language !== DRAWN_BLOCK) continue;
    const block = readDrawnBlock(fence.code);
    const written = block.state === "drawn" ? drawnPartAsText(block.part) : block.text;
    if (written === undefined) continue;
    text += markdown.slice(copied, fence.start) + inPlaceOf(fence, written);
    copied = fence.end;
  }
  return text + markdown.slice(copied);
}

/** The words with the fence's own place kept: inside its quote or list item. */
function inPlaceOf({ prefix, nextPrefix, endsWithNewline }: Fence, written: string): string {
  const lines = written
    .split("\n")
    .map((line, index) => (index === 0 ? prefix : nextPrefix) + line);
  return lines.join("\n") + (endsWithNewline ? "\n" : "");
}

/** How far into JSON that isn't a part its text goes: a model could nest it past any stack. */
const DEEPEST_LEVEL = 12;

/** JSON that isn't a part, as a nested list: a line for each of its names and values. */
function jsonAsText(json: unknown): string | undefined {
  const lines = isRecord(json) ? fieldLines(json, 0, 0) : listOf(json, 0, 0);
  const saying = lines.filter((line) => line.trim() !== "-");
  return saying.length === 0 ? undefined : saying.join("\n");
}

function isRecord(json: unknown): json is object {
  return json !== null && typeof json === "object" && !Array.isArray(json);
}

/** `depth` is the list's own indentation; `level` also counts lists in lists, which share one. */
function listOf(json: unknown, depth: number, level: number): string[] {
  const indent = "  ".repeat(depth);
  const short = shortTextOf(json);
  if (short !== undefined) return [`${indent}- ${short}`];
  if (level === DEEPEST_LEVEL) return [`${indent}- …`];
  if (Array.isArray(json)) return json.flatMap((item) => listOf(item, depth, level + 1));
  return fieldLines(json as object, depth, level);
}

function fieldLines(json: object, depth: number, level: number): string[] {
  const indent = "  ".repeat(depth);
  return Object.entries(json).flatMap(([name, value]) => {
    const short = shortTextOf(value);
    if (short !== undefined) return [`${indent}- ${onOneLine(name)}: ${short}`];
    return [`${indent}- ${onOneLine(name)}:`, ...listOf(value, depth + 1, level + 1)];
  });
}

/** A value that fits one line: a plain one, a list of plain ones, or an object of those. */
function shortTextOf(json: unknown): string | undefined {
  const plain = plainTextOf(json);
  if (plain !== undefined) return plain;
  if (Array.isArray(json)) return undefined;
  const fields = Object.entries(json as object).map(([name, value]) => {
    const plainValue = plainTextOf(value);
    return plainValue === undefined ? undefined : `${onOneLine(name)}: ${plainValue}`;
  });
  return fields.includes(undefined) ? undefined : fields.join("; ");
}

function plainTextOf(json: unknown): string | undefined {
  if (json === null || typeof json !== "object") return onOneLine(String(json));
  if (!Array.isArray(json)) return undefined;
  const items: unknown[] = json;
  if (items.some((item) => item !== null && typeof item === "object")) return undefined;
  return items.map(plainTextOf).join(", ");
}

function onOneLine(written: string): string {
  return written.replace(/\s+/g, " ").trim();
}
