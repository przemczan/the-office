/** A fenced block of a Markdown text, with the place it stands in. */
export interface Fence {
  readonly language: string;
  /** Its lines without the quote marks of the place it is in; a list item's indentation stays. */
  readonly code: string;
  /** Where its opening line starts, and where the text after its closing line goes on. */
  readonly start: number;
  readonly end: number;
  readonly endsWithNewline: boolean;
  /** False while the text stops, or its quote ends, before the closing line. */
  readonly closed: boolean;
  /** What stands before it on its opening line, and what lines after that need to stay beside it. */
  readonly prefix: string;
  readonly nextPrefix: string;
}

/** Quote marks, list markers and indentation, then the fence and its info string. */
const OPENING =
  /^(?<prefix>(?:[ \t]*(?:>|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))*[ \t]*)(?<fence>`{3,}(?!.*`)|~{3,})[ \t]*(?<language>[^\s`]*)/;

interface OpenFence {
  readonly language: string;
  readonly start: number;
  readonly prefix: string;
  readonly nextPrefix: string;
  readonly quotes: number;
  readonly closing: RegExp;
  readonly lines: string[];
}

export function fencesOf(markdown: string): Fence[] {
  const fences: Fence[] = [];
  let open: OpenFence | undefined;
  let position = 0;
  const close = (fence: OpenFence, end: number, closed: boolean): void => {
    const { language, start, prefix, nextPrefix, lines } = fence;
    fences.push({
      language,
      code: lines.join("\n"),
      start,
      end,
      endsWithNewline: end > start && markdown[end - 1] === "\n",
      closed,
      prefix,
      nextPrefix,
    });
    open = undefined;
  };
  for (const line of markdown.split("\n")) {
    const lineEnd = Math.min(position + line.length + 1, markdown.length);
    if (open !== undefined) {
      const content = withoutQuotes(line, open.quotes);
      if (content === undefined) close(open, position, false);
      else if (open.closing.test(content)) close(open, lineEnd, true);
      else open.lines.push(content);
      if (content !== undefined) {
        position = lineEnd;
        continue;
      }
    }
    open = openingOf(line, position);
    position = lineEnd;
  }
  if (open !== undefined) close(open, markdown.length, false);
  return fences;
}

function openingOf(line: string, start: number): OpenFence | undefined {
  const { prefix = "", fence = "", language = "" } = OPENING.exec(line)?.groups ?? {};
  if (fence === "") return undefined;
  return {
    language,
    start,
    prefix,
    nextPrefix: prefix.replace(/[^>\s]/g, " "),
    quotes: prefix.split(">").length - 1,
    closing: new RegExp(`^\\s*${fence[0]}{${fence.length},}\\s*$`),
    lines: [],
  };
}

/** The line without the quote marks its fence stands in, or undefined when its quote has ended. */
function withoutQuotes(line: string, quotes: number): string | undefined {
  let content = line;
  for (let quote = 0; quote < quotes; quote += 1) {
    const inside = /^[ \t]*> ?(?<rest>.*)$/s.exec(content)?.groups?.["rest"];
    if (inside === undefined) return undefined;
    content = inside;
  }
  return content;
}
