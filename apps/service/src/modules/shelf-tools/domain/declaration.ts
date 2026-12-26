import { textOf, type ToolFile } from "./tool-files.js";

export const DECLARATION_FILE = "tool.json";

/** The newest version of the declaration, `office.js` and `office.css` together. */
export const NEWEST_FORMAT = 1;

/** A Tool version's declaration, its file `tool.json` (spec §2.19, "The declaration"). */
export interface Declaration {
  readonly format: number;
  /** The path of the HTML file that opens. */
  readonly page: string;
}

export type DeclarationRead =
  | { readonly declaration: Declaration }
  | { readonly declaration?: undefined; readonly problems: readonly string[] };

const FIELDS: readonly string[] = ["format", "page"];

/**
 * The declaration among `files`, or every problem with it. A field this release doesn't know is
 * refused by its name, so no version holds one that a later release gives a meaning.
 */
export function readDeclaration(files: readonly ToolFile[]): DeclarationRead {
  const file = files.find(({ path }) => path === DECLARATION_FILE);
  if (file === undefined) {
    return { problems: [`The tool has no ${DECLARATION_FILE}, its declaration.`] };
  }
  const given = parsedObject(textOf(file));
  if (given === undefined) return { problems: [`${DECLARATION_FILE} isn't a JSON object.`] };

  const { format, page } = given;
  const problems = Object.keys(given)
    .filter((field) => !FIELDS.includes(field))
    .map((field) => `${DECLARATION_FILE} has "${field}", which this Office doesn't know.`);
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) {
    problems.push(`${DECLARATION_FILE} needs "format", a whole number such as ${NEWEST_FORMAT}.`);
  } else if (format > NEWEST_FORMAT) {
    problems.push(
      `This Office knows no format newer than ${NEWEST_FORMAT}, and "format" is ${format}.`,
    );
  }
  if (typeof page !== "string" || !page.toLowerCase().endsWith(".html")) {
    problems.push(`${DECLARATION_FILE} needs "page", the path of the .html file that opens.`);
  } else if (!files.some(({ path }) => path === page)) {
    problems.push(`${DECLARATION_FILE} names the page ${page}, which isn't in the tool.`);
  }
  return problems.length > 0
    ? { problems }
    : { declaration: { format: format as number, page: page as string } };
}

function parsedObject(text: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}
