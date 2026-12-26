import { ACCESS_KEYS, isAccessKey, type AccessKey } from "./tool-access.js";
import { textOf, type ToolFile } from "./tool-files.js";

export const DECLARATION_FILE = "tool.json";

/** The newest version of the declaration, `office.js` and `office.css` together. */
export const NEWEST_FORMAT = 1;

/** A Tool version's declaration, its file `tool.json` (spec §2.19, "The declaration"). */
export interface Declaration {
  readonly format: number;
  /** The path of the HTML file that opens. */
  readonly page: string;
  /** The shape its saved data has. */
  readonly dataFormat: number;
  /** What it asks for, each with the tool's reason. */
  readonly access: Readonly<Partial<Record<AccessKey, string>>>;
}

/** What a `tool.json` that leaves a field out declares. */
export const DECLARATION_DEFAULTS = {
  dataFormat: 1,
  access: {},
} as const satisfies Partial<Declaration>;

export type DeclarationRead =
  | { readonly declaration: Declaration }
  | { readonly declaration?: undefined; readonly problems: readonly string[] };

const REASON_LENGTH = 200;
/** The most a whole number of the database holds. */
const HIGHEST_DATA_FORMAT = 2 ** 31 - 1;

const FIELDS: readonly string[] = ["format", "page", "dataFormat", "access"];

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

  const {
    format,
    page,
    dataFormat = DECLARATION_DEFAULTS.dataFormat,
    access = DECLARATION_DEFAULTS.access,
  } = given;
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
  if (!isDataFormat(dataFormat)) {
    problems.push(`"dataFormat" in ${DECLARATION_FILE} is a whole number from 1.`);
  }
  problems.push(...accessProblems(access));
  return problems.length > 0
    ? { problems }
    : { declaration: { format, page, dataFormat, access } as Declaration };
}

function isDataFormat(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= HIGHEST_DATA_FORMAT;
}

function accessProblems(access: unknown): string[] {
  if (!isObject(access)) {
    return [`"access" in ${DECLARATION_FILE} is an object of what the tool asks for.`];
  }
  return Object.entries(access).flatMap(([key, reason]) => {
    if (!isAccessKey(key)) {
      return [
        `${DECLARATION_FILE} asks for "${key}", which this Office doesn't know. A tool may ask for: ${ACCESS_KEYS.join(", ")}.`,
      ];
    }
    const isReason =
      typeof reason === "string" &&
      reason.trim() !== "" &&
      reason.length <= REASON_LENGTH &&
      !/[\r\n]/.test(reason);
    return isReason
      ? []
      : [
          `${DECLARATION_FILE} needs a reason for "${key}", one line of at most ${REASON_LENGTH} characters.`,
        ];
  });
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsedObject(text: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
