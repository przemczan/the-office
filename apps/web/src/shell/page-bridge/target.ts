import { nameOf, roleOf } from "./read-page.ts";

export interface ElementSummary {
  tag: string;
  role?: string;
  name?: string;
}

/** The element in a few words, as an operator's result names what it acted on. */
export function summaryOf(element: Element): ElementSummary {
  const summary: ElementSummary = { tag: element.localName };
  const role = roleOf(element);
  if (role) summary.role = role;
  const name = nameOf(element);
  if (name) summary.name = name;
  return summary;
}

/**
 * The one element `selector` (and `text`, when given) matches. Throws when none or several match, so
 * an operator never acts on an ambiguous target.
 */
export function resolveTarget(selector: string, text?: string, doc: Document = document): Element {
  let matches: Element[];
  try {
    matches = [...doc.querySelectorAll(selector)];
  } catch {
    throw new Error(`The selector ${selector} isn't a valid CSS selector.`);
  }
  if (text !== undefined) {
    const wanted = text.toLowerCase();
    matches = matches.filter((element) =>
      (element.textContent ?? "").toLowerCase().includes(wanted),
    );
  }
  const described = text === undefined ? selector : `${selector} with the text given`;
  if (matches.length === 0) throw new Error(`No element matches ${described} (0 matched).`);
  if (matches.length > 1)
    throw new Error(`${matches.length} elements match; narrow the selector or give text.`);
  return matches[0]!;
}
