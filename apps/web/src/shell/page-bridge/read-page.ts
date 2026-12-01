import type {
  OutlineNode,
  readPageParamsSchema,
  readPageResultSchema,
} from "@the-office/contracts";
import type { z } from "zod";
import { capped, isPrivate, PRIVATE_MARK, redactedRoute } from "./redaction.ts";

type ReadPageResult = z.infer<typeof readPageResultSchema>;
type ReadPageParams = z.infer<typeof readPageParamsSchema>;

const DEFAULT_DEPTH = 4;
const DEFAULT_NODES = 120;
const TEXT_CHARACTERS = 80;
const NAME_CHARACTERS = 80;
const SKIPPED = new Set(["script", "style", "noscript", "template", "link", "meta"]);
/** Elements whose own text is what the user typed or chose, never read. */
const VALUE_HOLDERS = new Set(["input", "textarea", "select", "option"]);

const IMPLICIT_ROLES: Readonly<Record<string, string>> = {
  a: "link",
  button: "button",
  nav: "navigation",
  main: "main",
  header: "banner",
  footer: "contentinfo",
  aside: "complementary",
  form: "form",
  dialog: "dialog",
  ul: "list",
  ol: "list",
  li: "listitem",
  table: "table",
  img: "img",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  textarea: "textbox",
  select: "combobox",
};

export function roleOf(element: Element): string | undefined {
  const explicit = element.getAttribute("role");
  if (explicit) return explicit;
  if (element instanceof HTMLInputElement) {
    return (
      { checkbox: "checkbox", radio: "radio", button: "button", submit: "button" }[element.type] ??
      "textbox"
    );
  }
  return IMPLICIT_ROLES[element.localName];
}

export function nameOf(element: Element): string | undefined {
  const label =
    element.getAttribute("aria-label") ??
    element.getAttribute("alt") ??
    element.getAttribute("title") ??
    (element instanceof HTMLInputElement ? element.getAttribute("placeholder") : null);
  return label ? capped(label.trim(), NAME_CHARACTERS) : undefined;
}

function ownText(element: Element): string | undefined {
  if (VALUE_HOLDERS.has(element.localName)) return undefined;
  const text = [...element.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text === "" ? undefined : capped(text, TEXT_CHARACTERS);
}

/** An element in a few words: its tag, id and first three classes. */
export function describedElement(element: Element): string {
  const classes = [...element.classList].slice(0, 3).map((name) => `.${name}`);
  return `${element.localName}${element.id ? `#${element.id}` : ""}${classes.join("")}`;
}

/** A compact outline of the subtree, cut by depth and by the number of nodes it shows. */
export function outlineOf(root: Element, maxDepth: number, maxNodes: number): OutlineNode {
  let budget = maxNodes;
  const visit = (element: Element, depth: number): OutlineNode => {
    budget -= 1;
    const node: OutlineNode = { tag: element.localName };
    if (isPrivate(element)) return { ...node, text: PRIVATE_MARK };
    if (element.id) node.id = capped(element.id, 60);
    const classes = [...element.classList].slice(0, 4);
    if (classes.length > 0) node.classes = classes;
    const role = roleOf(element);
    if (role) node.role = role;
    const name = nameOf(element);
    if (name) node.name = name;
    const text = ownText(element);
    if (text) node.text = text;
    if (element instanceof SVGElement) return node;
    const children = [...element.children].filter(
      (child) => !SKIPPED.has(child.localName) && !child.hasAttribute("hidden"),
    );
    if (children.length === 0) return node;
    if (depth >= maxDepth) return { ...node, cutChildren: children.length };
    const shown: OutlineNode[] = [];
    for (const child of children) {
      if (budget <= 0) break;
      shown.push(visit(child, depth + 1));
    }
    if (shown.length > 0) node.children = shown;
    if (shown.length < children.length) node.cutChildren = children.length - shown.length;
    return node;
  };
  return visit(root, 0);
}

/** `read-page`: where the page is, what has focus and an outline of the page or one selector. */
export function readPage(
  params: ReadPageParams,
  doc: Document = document,
  place: Pick<Location, "pathname" | "search"> = location,
): ReadPageResult {
  const focused = doc.activeElement;
  const focus =
    focused === null || focused === doc.body
      ? null
      : isPrivate(focused)
        ? PRIVATE_MARK
        : describedElement(focused);
  const base = { route: redactedRoute(place), title: capped(doc.title, 200), focus };
  let root: Element | null;
  try {
    root = params.selector === undefined ? doc.body : doc.querySelector(params.selector);
  } catch {
    return { ...base, note: "That selector isn't valid.", outline: null };
  }
  if (root === null) return { ...base, note: "No element matches that selector.", outline: null };
  if (isPrivate(root)) {
    return { ...base, note: "That element is private.", outline: null };
  }
  return {
    ...base,
    outline: outlineOf(root, params.maxDepth ?? DEFAULT_DEPTH, params.maxNodes ?? DEFAULT_NODES),
  };
}
