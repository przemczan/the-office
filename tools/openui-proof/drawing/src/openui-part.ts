import type { ElementNode, ParseResult } from "@openuidev/react-lang";
import { partSchema, type Part, type PartKind } from "../../src/parts.ts";

const PART_OF: Readonly<Record<string, PartKind>> = {
  Chart: "chart",
  StatCards: "stat-cards",
  Comparison: "comparison",
  TaskList: "task-list",
};

/** Which part a parsed element is; undefined for anything that isn't one. */
export function kindOf(value: unknown): PartKind | undefined {
  return isElement(value) ? PART_OF[value.typeName] : undefined;
}

const isElement = (value: unknown): value is ElementNode =>
  typeof value === "object" && value !== null && "type" in value && value.type === "element";

/** OpenUI's props with each nested element (a Series, a Row) as plain data, for partSchema to check. */
function plain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain);
  if (isElement(value)) return plain(value.props);
  if (typeof value !== "object" || value === null) return value;
  const fields = Object.entries(value).filter(([, field]) => field !== undefined && field !== null);
  return Object.fromEntries(fields.map(([name, field]) => [name, plain(field)]));
}

export function settledPart(part: PartKind, props: object): unknown {
  return { ...(plain(props) as object), part };
}

/** What a part still arriving can already show: the rows and points that came whole. */
export function streamingPart(part: PartKind, props: object): unknown {
  const read = settledPart(part, props) as Record<string, unknown>;
  if (part === "chart") return chartSoFar(read);
  const items = { "stat-cards": "cards", comparison: "rows", "task-list": "tasks" }[part];
  const all = read[items];
  if (!Array.isArray(all)) return read;
  const whole = all.filter((item) => partSchema.safeParse({ ...read, [items]: [item] }).success);
  return { ...read, [items]: whole };
}

/** A series still arriving is drawn up to its last number, the rest of its labels at zero. */
function chartSoFar(chart: Record<string, unknown>): unknown {
  const { labels, series } = chart;
  if (!Array.isArray(labels) || !Array.isArray(series)) return chart;
  const padded = series
    .filter((one) => typeof one?.name === "string" && Array.isArray(one.values))
    .map(({ name, values }) => ({ name, values: labels.map((_, at) => values[at] ?? 0) }));
  return { ...chart, series: padded };
}

export type OpenUiBlock =
  | { readonly state: "drawn"; readonly parts: readonly Part[] }
  | { readonly state: "wrong"; readonly why: string };

/** A finished fence against the same bar as our own block: OpenUI's errors, then partSchema. */
export function readOpenUi({ root, meta }: ParseResult): OpenUiBlock {
  const why = meta.errors.map(({ message }) => message);
  why.push(...meta.unresolved.map((name) => `${name} is used but never defined`));
  why.push(...meta.orphaned.map((name) => `${name} is defined but never drawn`));
  const elements = root === null || !Array.isArray(root.props["parts"]) ? [] : root.props["parts"];
  if (elements.length === 0) why.push("nothing to draw");
  const parts: Part[] = [];
  for (const element of elements.filter(isElement)) {
    const kind = kindOf(element);
    if (kind === undefined) {
      why.push(`${element.typeName} isn't a part`);
      continue;
    }
    const read = partSchema.safeParse(settledPart(kind, element.props));
    if (read.success) parts.push(read.data);
    else why.push(...read.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
  }
  return why.length === 0 ? { state: "drawn", parts } : { state: "wrong", why: why.join("; ") };
}
