import { textOf, type ToolFile } from "./tool-files.js";

/** A tag as an HTML file opens it, its names in small letters. */
interface StartTag {
  readonly name: string;
  readonly attributes: ReadonlyMap<string, string>;
}

/** The elements whose content is text to a browser, never tags. */
const TEXT_ELEMENTS = new Set(["script", "style", "textarea", "title", "noscript", "iframe"]);
/** The kinds of `<script>` a page's policy counts as one; any other is data to the browser. */
const SCRIPT_TYPE = /^$|^(?:module|importmap|speculationrules)$|(?:java|ecma)script/;
const EVENT_ATTRIBUTE = /^on[a-z]+$/;
const SCRIPT_ADDRESS = /^\s*javascript:/i;

/**
 * Each HTML file with a script of its own beside the tool's script files, which the page of a tool
 * held to its named sites doesn't run (spec §2.19.1, "The ways round it"). It finds what is written
 * plainly, so the author hears of it; the page's policy refuses the rest.
 */
export function scriptInHtmlProblems(files: readonly ToolFile[]): string[] {
  return files
    .filter(({ path }) => /\.html$/i.test(path))
    .flatMap((file) => [
      ...new Set([...startTags(textOf(file))].flatMap((tag) => problemsOf(file.path, tag))),
    ]);
}

function problemsOf(path: string, { name, attributes }: StartTag): string[] {
  const problem = (what: string, instead: string): string =>
    `${path} has ${what}, and a tool that names its sites runs only its script files. ${instead}`;
  const isInline = !["src", "href", "xlink:href"].some((source) => attributes.has(source));
  const type = attributes.get("type")?.trim().toLowerCase() ?? "";
  return [
    ...(name === "script" && isInline && SCRIPT_TYPE.test(type)
      ? [problem("a script written inside it", "Move it to a .js file and load that.")]
      : []),
    ...[...attributes].flatMap(([attribute, value]) => {
      if (EVENT_ATTRIBUTE.test(attribute)) {
        return [problem(`the attribute ${attribute}`, "Use addEventListener in a .js file.")];
      }
      return SCRIPT_ADDRESS.test(value)
        ? [problem("a javascript: address", "Use addEventListener in a .js file.")]
        : [];
    }),
  ];
}

/** Reads forward alone, so a file fetched from an address can't hold The Office up. */
function* startTags(html: string): Generator<StartTag> {
  const opening = /<!--|<([a-z][^\s/>]*)/gi;
  for (let found = opening.exec(html); found !== null; found = opening.exec(html)) {
    const name = found[1]?.toLowerCase();
    if (name === undefined) {
      const end = html.indexOf("-->", found.index + 2);
      if (end < 0) return;
      opening.lastIndex = end;
      continue;
    }
    const { attributes, end } = attributesFrom(html, opening.lastIndex);
    yield { name, attributes };
    opening.lastIndex = end;
    if (!TEXT_ELEMENTS.has(name)) continue;
    const closing = new RegExp(`</${name}`, "gi");
    closing.lastIndex = end;
    if (!closing.test(html)) return;
    opening.lastIndex = closing.lastIndex;
  }
}

function attributesFrom(
  html: string,
  start: number,
): { readonly attributes: ReadonlyMap<string, string>; readonly end: number } {
  const attribute = /[\s/]*([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/y;
  const attributes = new Map<string, string>();
  let end = start;
  attribute.lastIndex = start;
  for (let found = attribute.exec(html); found !== null; found = attribute.exec(html)) {
    const [, name = "", double, single, bare] = found;
    // A browser takes the first of two with one name.
    if (!attributes.has(name.toLowerCase())) {
      attributes.set(name.toLowerCase(), double ?? single ?? bare ?? "");
    }
    end = attribute.lastIndex;
  }
  return { attributes, end };
}
