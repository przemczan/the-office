// Finds the errors in what an app logged, and what tells one problem from another.

const LINES_KEPT = 20;
const SIGNATURE_LENGTH = 140;

const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const CONTROLS = /\p{Cc}+/gu;

const ERROR_LEVELS = new Set(["error", "err", "severe", "fatal", "critical", "crit", "panic"]);
const LEVEL_NAMES =
  "trace|debug|verbose|info|notice|warn|warning|error|err|severe|fatal|critical|crit|panic";
// A level is written in capitals, in brackets, after "level=", before a colon or first on the line.
// A word of a sentence or of a path, as in "GET /error", is none.
const LEVEL = new RegExp(
  [
    `(?<![\\w/.-])(${LEVEL_NAMES.toUpperCase()})(?![\\w/.-])`,
    `\\[\\s*(${LEVEL_NAMES})\\s*\\]`,
    `\\b(?:level|lvl|severity)=["']?(${LEVEL_NAMES})\\b`,
    `(?<![\\w/.-])(${LEVEL_NAMES}):`,
    `^\\s*(${LEVEL_NAMES})\\b`,
  ].join("|"),
);
/** An exception's own line, as in "TypeError: x is not a function". */
const EXCEPTION = /^\s*(?:Uncaught |Unhandled )?(?:[\w$]+[.:]+)*[\w$]*(?:Error|Exception)\b(?::|$)/;
const LEADING_TIME = /^\[?\d{4}-\d\d-\d\d[T ][\d:.,]+(?:Z|[+-]\d\d:?\d\d)?\]?\s*/;
/** From here up, pino and bunyan mean an error. */
const ERROR_NUMBER = 50;

/** The text on one line, without what a name in office.data can't hold. */
const asLine = (text) => text.replace(COLOURS, "").replace(CONTROLS, " ").trimEnd();

function jsonOf(line) {
  const start = line.indexOf("{");
  if (start === -1) return null;
  try {
    return JSON.parse(line.slice(start));
  } catch {
    return null;
  }
}

/** What the line says and how loud: `isError` is null when it names no level. */
function readLine(line) {
  const json = jsonOf(line);
  const level = json?.level ?? json?.severity ?? json?.lvl;
  if (level !== undefined) {
    const isError =
      typeof level === "number"
        ? level >= ERROR_NUMBER
        : ERROR_LEVELS.has(String(level).toLowerCase());
    const words = json.msg ?? json.message ?? json.err?.message ?? json.error;
    // JSON writes a colour or a control character as \u001b, so they only appear once it is read.
    return { isError, words: (typeof words === "string" && asLine(words).trim()) || line };
  }
  const named = LEVEL.exec(line)?.slice(1).find(Boolean);
  return { isError: named ? ERROR_LEVELS.has(named.toLowerCase()) : null, words: line };
}

/** The words without what differs each time, such as when, which id and how many. */
function signatureOf(words) {
  return words
    .replace(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b,?/g, "")
    .replace(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\b/g, "#")
    .replace(/\b\d{1,2}[\s/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, "#")
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "#")
    .replace(/\b(?:0x)?(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/gi, "#")
    .replace(/\d+(?:[.:,T-]*\d+)*Z?/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SIGNATURE_LENGTH)
    .toWellFormed();
}

/**
 * Each problem in the log once, the first seen first: { signature, words, lines }, its lines being
 * the error's own and what follows it, such as its stack.
 */
export function errorsIn(output) {
  const found = new Map();
  let current = null;
  const lines = output
    .split(/\r?\n/)
    .map(asLine)
    .filter((line) => line !== "")
    .map((line) => ({ line, ...readLine(line) }));
  // The log may begin just after an error's own line, whose exception is no problem of its own.
  const firstWithLevel = lines.findIndex(({ isError }) => isError !== null);
  for (const { line, isError, words } of lines.slice(Math.max(firstWithLevel, 0))) {
    // A line of no level, an exception's too, goes with the error before it.
    if (isError === null && (current !== null || !EXCEPTION.test(line))) {
      if (current && current.lines.length < LINES_KEPT) current.lines.push(line);
      continue;
    }
    if (isError === false) {
      current = null;
      continue;
    }
    current = {
      signature: signatureOf(words),
      words: words.trim().replace(LEADING_TIME, ""),
      lines: [line],
    };
    if (!found.has(current.signature)) found.set(current.signature, current);
  }
  return [...found.values()];
}
