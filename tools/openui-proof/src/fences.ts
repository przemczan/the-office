export interface Fence {
  readonly language: string;
  readonly code: string;
  /** Where its opening line starts in the answer. */
  readonly start: number;
  /** Where its code starts and, once closed, where the text after it goes on. */
  readonly codeStart: number;
  readonly end: number;
  readonly closed: boolean;
}

/** The fenced blocks of a Markdown answer, the last one open while the answer still streams. */
export function fencesOf(answer: string): Fence[] {
  const fences: Fence[] = [];
  let open: { language: string; start: number; codeStart: number } | undefined;
  let position = 0;
  for (const line of answer.split("\n")) {
    const lineEnd = Math.min(position + line.length + 1, answer.length);
    if (open === undefined) {
      const language = /^\s*```([\w-]*)\s*$/.exec(line)?.[1];
      if (language !== undefined) open = { language, start: position, codeStart: lineEnd };
    } else if (/^\s*```\s*$/.test(line)) {
      const code = answer.slice(open.codeStart, position);
      fences.push({ ...open, code, end: lineEnd, closed: true });
      open = undefined;
    }
    position = lineEnd;
  }
  if (open !== undefined) {
    const code = answer.slice(open.codeStart);
    fences.push({ ...open, code, end: answer.length, closed: false });
  }
  return fences;
}
