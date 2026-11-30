/** The input fields that say what a tool call is about, in the order they are looked for. */
const SUBJECT_FIELDS = [
  "file_path",
  "filePath",
  "pattern",
  "command",
  "commandLine",
  "url",
  "query",
  "path",
  "description",
];

/** The longest a field's value reads when a call's input is written as its fields. */
const FIELD_VALUE_LIMIT = 200;

/** Hides the Project's Secret values in a piece of text. */
type Mask = (text: string) => string;

/**
 * What a tool call read, ran or looked up, whole and with its line breaks, for the Thread's log; a
 * path inside the session's folder reads from there. A call with none of the known subject fields
 * reads as its input's fields, one `name: value` per line, each value cut at 200 characters.
 * Each string is masked before it is cut or written as JSON, where the whole Secret value could no
 * longer be matched.
 */
export function toolActivitySummary(input: unknown, folder: string, mask: Mask): string {
  if (typeof input !== "object" || input === null) return "";
  const fields = new Map<string, unknown>(Object.entries(input));
  const subject = SUBJECT_FIELDS.map((field) => fields.get(field)).find(
    (value): value is string => typeof value === "string" && value.trim() !== "",
  );
  if (subject !== undefined) return mask(withinFolder(subject.trim(), folder));
  return describeFields(fields, folder, mask);
}

function describeFields(fields: Map<string, unknown>, folder: string, mask: Mask): string {
  const lines: string[] = [];
  for (const [name, value] of fields) {
    const text = fieldValueText(value, folder, mask);
    if (text !== "") lines.push(`${name}: ${cut(text)}`);
  }
  return lines.join("\n");
}

/** A value as the log shows it; empty for one with nothing to show. */
function fieldValueText(value: unknown, folder: string, mask: Mask): string {
  if (typeof value === "string") return mask(withinFolder(value.trim(), folder));
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.length === 0 ? "" : maskedJson(value, mask);
  if (typeof value === "object" && value !== null) {
    return Object.keys(value).length === 0 ? "" : maskedJson(value, mask);
  }
  return "";
}

function maskedJson(value: object, mask: Mask): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    typeof nested === "string" ? mask(nested) : nested,
  );
}

function cut(text: string): string {
  return text.length > FIELD_VALUE_LIMIT ? `${text.slice(0, FIELD_VALUE_LIMIT)}…` : text;
}

function withinFolder(subject: string, folder: string): string {
  if (!subject.startsWith(folder)) return subject;
  const inside = subject.slice(folder.length).replace(/^[\\/]+/, "");
  return inside === "" ? subject : inside;
}
