/** What version and health are read by from the status output (spec §2.18, "Version and health"). */
export interface StatusFields {
  readonly versionFollows: string;
  readonly healthyTexts: readonly string[];
  readonly unhealthyTexts: readonly string[];
}

export const FIRST_STATUS_FIELDS: StatusFields = {
  versionFollows: "Version:",
  healthyTexts: [],
  unhealthyTexts: [],
};

export type Health = "healthy" | "unhealthy" | "not-known";

/** Version and health, with the lines they were read from, counted from 0. */
export interface StatusReading {
  readonly version: string | null;
  readonly versionLine: number | null;
  readonly health: Health;
  readonly healthLine: number | null;
  readonly healthReason: string;
}

/** Digits with at least one dot, a `v` before and a suffix after allowed. */
const VERSION = /(?<![\p{L}\p{N}_.])v?\d+(?:\.\d+)+(?:[-+.\p{L}\p{N}_]*[\p{L}\p{N}_])?/u;
const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

/** Reads a status that ran: its masked output and its exit code. */
export function readStatus(output: string, exitCode: number, fields: StatusFields): StatusReading {
  const lines = output.split("\n");
  return { ...versionIn(lines, fields.versionFollows), ...healthIn(lines, exitCode, fields) };
}

function versionIn(
  lines: readonly string[],
  versionFollows: string,
): Pick<StatusReading, "version" | "versionLine"> {
  if (versionFollows !== "") {
    for (const [index, line] of lines.entries()) {
      const at = positionOf(line, versionFollows);
      const version = at === undefined ? undefined : VERSION.exec(line.slice(at.end))?.[0];
      if (version !== undefined) return { version, versionLine: index };
    }
  }
  return { version: null, versionLine: null };
}

function healthIn(
  lines: readonly string[],
  exitCode: number,
  { healthyTexts, unhealthyTexts }: StatusFields,
): Pick<StatusReading, "health" | "healthLine" | "healthReason"> {
  if (exitCode !== 0) {
    return {
      health: "unhealthy",
      healthLine: null,
      healthReason: `The Status command failed with exit code ${exitCode}.`,
    };
  }
  for (const text of unhealthyTexts) {
    const line = lineShowing(lines, text);
    if (line !== undefined) {
      return { health: "unhealthy", healthLine: line, healthReason: `It shows "${text}".` };
    }
  }
  const [first] = healthyTexts;
  if (first === undefined) {
    return {
      health: "not-known",
      healthLine: null,
      healthReason:
        unhealthyTexts.length === 0
          ? "No text says what healthy looks like yet."
          : "It shows no Unhealthy text, and no text says what healthy looks like.",
    };
  }
  const missing = healthyTexts.find((text) => lineShowing(lines, text) === undefined);
  if (missing !== undefined) {
    return { health: "unhealthy", healthLine: null, healthReason: `"${missing}" is missing.` };
  }
  return {
    health: "healthy",
    healthLine: lineShowing(lines, first) ?? null,
    healthReason: `It shows ${healthyTexts.map((text) => `"${text}"`).join(" and ")}.`,
  };
}

function lineShowing(lines: readonly string[], text: string): number | undefined {
  const index = lines.findIndex((line) => positionOf(line, text) !== undefined);
  return index === -1 ? undefined : index;
}

/** Where a line shows the text, whatever the case, as whole words: `healthy:` isn't in `unhealthy:`. */
function positionOf(line: string, text: string): { readonly end: number } | undefined {
  const pattern = new RegExp(
    `${startsWithWord(text) ? "(?<![\\p{L}\\p{N}_])" : ""}${escaped(text)}${
      endsWithWord(text) ? "(?![\\p{L}\\p{N}_])" : ""
    }`,
    "iu",
  );
  const match = pattern.exec(line);
  return match ? { end: match.index + match[0].length } : undefined;
}

function startsWithWord(text: string): boolean {
  return WORD_CHARACTER.test([...text].at(0) ?? "");
}

function endsWithWord(text: string): boolean {
  return WORD_CHARACTER.test([...text].at(-1) ?? "");
}

function escaped(text: string): string {
  return text.replaceAll(/[$()*+./?[\\\]^{|}]/g, String.raw`\$&`);
}
