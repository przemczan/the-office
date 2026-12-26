import { OFFICE_FILES, textOf, type ToolFile } from "./tool-files.js";

// Each pattern looks only so far from where it starts, and a comment never closed runs to the end, so
// a file fetched from an address can't hold The Office up.

/** What an HTML file loads: a script's, picture's or other source, and a stylesheet or icon link. */
const HTML_REFERENCE =
  /<(?:script|img|audio|video|source|track)\b[^>]{0,1000}?\ssrc\s*=\s*["']([^"']+)["']|<link\b[^>]{0,1000}?\shref\s*=\s*["']([^"']+)["']/gi;
/** A module's static imports and re-exports, each at the start of its line. */
const MODULE_REFERENCE =
  /^[ \t]*(?:import|export)\b(?:[^"'`;()]{0,4000}?\bfrom)?\s*["']([^"']+)["']/gm;
const STYLESHEET_REFERENCE =
  /@import\s+["']([^"']+)["']|url\(\s*["']?([^"')\s]{1,500})["']?\s*\)/gi;
const COMMENTS = { html: /<!--[\s\S]*?(?:-->|$)/g, code: /\/\*[\s\S]*?(?:\*\/|$)/g };

/** An address with a scheme (`https:`), or one that only leaves the scheme out (`//`). */
const ELSEWHERE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const INLINE = /^(?:data|blob):/i;
const SCRIPT = /\.m?js$/i;

/**
 * Every file the tool's own files load that isn't in the tool, and every one they would load from
 * elsewhere, which its page is never let do (spec §2.19, "The page"). Only what is written plainly
 * is found: an address put together as the page runs isn't.
 */
export function referenceProblems(files: readonly ToolFile[]): string[] {
  const paths = new Set([...files.map(({ path }) => path), ...OFFICE_FILES]);
  return files.flatMap((file) =>
    [...new Set(referencesIn(file))].flatMap((reference) => {
      if (INLINE.test(reference) || reference.startsWith("#")) return [];
      if (ELSEWHERE.test(reference)) {
        return [`${file.path} loads ${reference}, and a tool loads only its own files.`];
      }
      // A browser looks a module up by an address alone, never by a bare name.
      if (SCRIPT.test(file.path) && !/^\.{0,2}\//.test(reference)) {
        return [`${file.path} imports "${reference}". Start its path with "./" or "../".`];
      }
      const path = resolvedPath(file.path, reference);
      if (path !== undefined && paths.has(path)) return [];
      return [`${file.path} loads ${reference}, which isn't in the tool.`];
    }),
  );
}

function referencesIn(file: ToolFile): string[] {
  const extension = /\.([a-z0-9]+)$/i.exec(file.path)?.[1]?.toLowerCase();
  switch (extension) {
    case "html":
      return matches(textOf(file).replaceAll(COMMENTS.html, ""), HTML_REFERENCE);
    case "js":
    case "mjs":
      return matches(textOf(file).replaceAll(COMMENTS.code, ""), MODULE_REFERENCE);
    case "css":
      return matches(textOf(file).replaceAll(COMMENTS.code, ""), STYLESHEET_REFERENCE);
    default:
      return [];
  }
}

function matches(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].flatMap(([, one, other]) => one ?? other ?? []);
}

/** The tool's path `reference` leads to from the file at `from`; undefined when it leaves the tool. */
function resolvedPath(from: string, reference: string): string | undefined {
  const path = reference.split(/[?#]/, 1)[0] ?? "";
  if (path.startsWith("/")) return undefined;
  const parts = from.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return undefined;
  }
  return parts.join("/");
}
