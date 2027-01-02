/** One import, re-export or import type of a source file. */
export interface SourceImport {
  /** As written: a relative path or a package. */
  readonly specifier: string;
  /** What it imports, by the names the imported file exports; none when it imports the file alone. */
  readonly names: readonly string[];
}

/** Stands for the names when an import takes the whole file, as `import * as` and `export *` do. */
export const EVERYTHING = "everything";

const IDENTIFIER = String.raw`[A-Za-z_$][\w$]*`;
/** A line that is only a comment: what it says of an import imports nothing. */
const COMMENT_LINE = /^[ \t]*(?:\/\/|\/\*|\*(?=[\s/])).*$/gm;
const FROM = /^(?:import|export)\s+([\w$*\s{},]+?)\s*\bfrom\s*["']([^"']+)["']/gm;
const FILE_ALONE = /^import\s*["']([^"']+)["']/gm;
/** `import("…")`, loading the file or naming a type of it. */
const CALLED = /\bimport\(\s*["']([^"']+)["']\s*,?\s*\)/g;
const TAKEN_APART_BEFORE = /\{([^{}]*)\}\s*=\s*await\s+$/;
const TAKEN_APART_AFTER = /^\s*\.then\(\s*(?:async\s*)?\(\s*\{([^{}]*)\}/;
const MEMBER_AFTER = new RegExp(String.raw`^\s*\)?\s*\.\s*(?!then\b)(${IDENTIFIER})`);

/** Static and dynamic imports, re-exports and import types, type-only ones included. */
export function importsOf(source: string): SourceImport[] {
  const code = source.replace(COMMENT_LINE, "");
  return [
    ...[...code.matchAll(FROM)].map(([, clause, specifier]) => ({
      specifier: specifier!,
      names: namesInClause(clause!),
    })),
    ...[...code.matchAll(FILE_ALONE)].map(([, specifier]) => ({
      specifier: specifier!,
      names: [],
    })),
    ...[...code.matchAll(CALLED)].map((call) => ({
      specifier: call[1]!,
      names: namesAroundCall(code.slice(0, call.index), code.slice(call.index + call[0].length)),
    })),
  ];
}

/** The names between `import` or `export` and `from`. */
function namesInClause(clause: string): string[] {
  const listed = /\{([^}]*)\}/.exec(clause)?.[1] ?? "";
  const beside = clause
    .replace(/\{[^}]*\}/, "")
    .replace(/^type\s+/, "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && entry !== "type");
  return [
    ...beside.map((entry) => (entry.startsWith("*") ? EVERYTHING : entry)),
    ...listedNames(listed),
  ];
}

function namesAroundCall(before: string, after: string): string[] {
  const takenApart = TAKEN_APART_BEFORE.exec(before) ?? TAKEN_APART_AFTER.exec(after);
  if (takenApart) return listedNames(takenApart[1]!);
  return [MEMBER_AFTER.exec(after)?.[1] ?? EVERYTHING];
}

/** Each entry's name in the file it comes from: `A` for `type A`, `A as B` and `A: b`. */
function listedNames(list: string): string[] {
  return list
    .split(",")
    .map((entry) => entry.trim().replace(/^type\s+(?!as\b)/, ""))
    .filter((entry) => entry.length > 0)
    .map((entry) => entry.split(/\s+as\s+|\s*:\s*/)[0]!);
}
