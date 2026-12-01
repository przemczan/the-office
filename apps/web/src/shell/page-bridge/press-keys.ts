import type { pressKeysParamsSchema, pressKeysResultSchema } from "@the-office/contracts";
import type { z } from "zod";
import { isSecretField } from "./redaction.ts";
import { resolveTarget, summaryOf } from "./target.ts";

const MODIFIERS: Readonly<Record<string, "ctrlKey" | "shiftKey" | "altKey" | "metaKey">> = {
  control: "ctrlKey",
  ctrl: "ctrlKey",
  shift: "shiftKey",
  alt: "altKey",
  option: "altKey",
  meta: "metaKey",
  command: "metaKey",
  cmd: "metaKey",
};

const NAMED_CODES: Readonly<Record<string, string>> = {
  Enter: "Enter",
  Escape: "Escape",
  Tab: "Tab",
  " ": "Space",
  Backspace: "Backspace",
  Delete: "Delete",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "ArrowUp",
  ArrowDown: "ArrowDown",
  ArrowLeft: "ArrowLeft",
  ArrowRight: "ArrowRight",
};

export interface ParsedKeys {
  key: string;
  code: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** `Control+k` or `Shift+Tab` as a key, its code and the modifiers held. */
export function parseKeys(keys: string): ParsedKeys {
  const parts = keys.split("+");
  // A trailing "+" is the plus key itself, as in `Control++`.
  const last = parts.pop() || "+";
  const parsed: ParsedKeys = {
    key: last,
    code: "",
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
  };
  for (const part of parts.filter((each) => each !== "")) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (modifier === undefined) throw new Error(`${part} isn't a modifier key I know.`);
    parsed[modifier] = true;
  }
  const named = Object.keys(NAMED_CODES).find((name) => name.toLowerCase() === last.toLowerCase());
  if (named !== undefined && last.length > 1) {
    parsed.key = named;
    parsed.code = NAMED_CODES[named]!;
  } else if (/^[a-z]$/i.test(last)) {
    parsed.code = `Key${last.toUpperCase()}`;
  } else if (/^[0-9]$/.test(last)) {
    parsed.code = `Digit${last}`;
  } else if (last === " ") {
    parsed.code = "Space";
  } else if (/^F([1-9]|1[0-2])$/i.test(last)) {
    parsed.key = last.toUpperCase();
    parsed.code = parsed.key;
  }
  return parsed;
}

export function pressKeys(
  params: z.infer<typeof pressKeysParamsSchema>,
): z.infer<typeof pressKeysResultSchema> {
  const parsed = parseKeys(params.keys);
  const element =
    params.selector === undefined
      ? (document.activeElement ?? document.body)
      : resolveTarget(params.selector);
  const printable = parsed.key.length === 1 && !parsed.ctrlKey && !parsed.altKey && !parsed.metaKey;
  if (printable && isSecretField(element))
    throw new Error(
      "That field is private (a password or marked data-private); keys aren't typed into it.",
    );
  if (params.selector !== undefined && element instanceof HTMLElement) element.focus();
  const init = { bubbles: true, cancelable: true, ...parsed };
  element.dispatchEvent(new KeyboardEvent("keydown", init));
  element.dispatchEvent(new KeyboardEvent("keyup", init));
  return { pressedOn: summaryOf(element) };
}
