import type { typeTextParamsSchema, typeTextResultSchema } from "@the-office/contracts";
import type { z } from "zod";
import { isSecretField } from "./redaction.ts";
import { resolveTarget, summaryOf } from "./target.ts";

/** Sets a value the way the browser does, so a framework's value tracker sees the change. */
function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
}

export function typeText(
  params: z.infer<typeof typeTextParamsSchema>,
): z.infer<typeof typeTextResultSchema> {
  const element = resolveTarget(params.selector);
  if (isSecretField(element))
    throw new Error(
      "That field is private (a password or marked data-private); it isn't typed into.",
    );
  const editable = element instanceof HTMLElement && element.isContentEditable;
  const isField = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
  if (!isField && !editable)
    throw new Error("Text goes only into an input, a textarea or an editable element.");
  if (element instanceof HTMLElement) element.focus();
  if (isField) {
    setNativeValue(element, params.clearFirst === true ? params.text : element.value + params.text);
  } else {
    element.textContent =
      params.clearFirst === true ? params.text : (element.textContent ?? "") + params.text;
  }
  element.dispatchEvent(new Event("input", { bubbles: true }));
  if (isField) element.dispatchEvent(new Event("change", { bubbles: true }));
  return { typedInto: summaryOf(element), characters: params.text.length };
}
