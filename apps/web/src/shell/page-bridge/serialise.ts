const MAX_DEPTH = 8;
const MAX_WIDTH = 200;
const OUTLINE_TEXT_CHARACTERS = 60;

function outline(element: Element): string {
  const classes = [...element.classList].slice(0, 3).map((name) => `.${name}`);
  const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  const shown =
    text.length > OUTLINE_TEXT_CHARACTERS ? `${text.slice(0, OUTLINE_TEXT_CHARACTERS)}…` : text;
  return `<${element.localName}${element.id ? `#${element.id}` : ""}${classes.join("")}>${shown === "" ? "" : ` "${shown}"`}`;
}

function plain(value: unknown, depth: number, ancestors: object[]): unknown {
  if (value === null) return null;
  switch (typeof value) {
    case "undefined":
      return "undefined";
    case "bigint":
      return value.toString();
    case "symbol":
      return value.toString();
    case "function":
      return `[Function ${value.name}]`.replace("[Function ]", "[Function anonymous]");
    case "number":
      return Number.isFinite(value) ? value : String(value);
    case "object":
      break;
    default:
      return value;
  }
  const object = value as object;
  if (typeof Element !== "undefined" && object instanceof Element) return outline(object);
  if (typeof Node !== "undefined" && object instanceof Node) return `[${object.nodeName}]`;
  if (ancestors.includes(object)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[Too deep]";
  const next = [...ancestors, object];
  if (object instanceof Error) return { name: object.name, message: object.message };
  if (object instanceof Date)
    return Number.isNaN(object.getTime()) ? "Invalid Date" : object.toISOString();
  if (Array.isArray(object))
    return limited(
      object.slice(0, MAX_WIDTH).map((each) => plain(each, depth + 1, next)),
      object.length,
    );
  if (object instanceof Set)
    return limited(
      [...object].slice(0, MAX_WIDTH).map((each) => plain(each, depth + 1, next)),
      object.size,
    );
  if (object instanceof Map)
    return limited(
      [...object]
        .slice(0, MAX_WIDTH)
        .map(([key, each]) => [plain(key, depth + 1, next), plain(each, depth + 1, next)]),
      object.size,
    );
  const keys = Object.keys(object);
  const result: Record<string, unknown> = {};
  for (const key of keys.slice(0, MAX_WIDTH))
    result[key] = plain((object as Record<string, unknown>)[key], depth + 1, next);
  if (keys.length > MAX_WIDTH) result["…"] = `${keys.length - MAX_WIDTH} more keys`;
  return result;
}

function limited(items: unknown[], total: number): unknown[] {
  return total > items.length ? [...items, `… ${total - items.length} more`] : items;
}

/** A script's return value as JSON text, cut to `maxCharacters`, never throwing on cycles or nodes. */
export function safeJson(value: unknown, maxCharacters: number): { value: string; cut: boolean } {
  let text: string;
  try {
    const prepared = plain(value, 0, []);
    text =
      typeof prepared === "string" && value === undefined ? "undefined" : JSON.stringify(prepared);
  } catch {
    text = '"[not readable as JSON]"';
  }
  return text.length > maxCharacters
    ? { value: text.slice(0, maxCharacters), cut: true }
    : { value: text, cut: false };
}
