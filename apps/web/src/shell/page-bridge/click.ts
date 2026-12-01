import type { clickParamsSchema, clickResultSchema } from "@the-office/contracts";
import type { z } from "zod";
import { resolveTarget, summaryOf } from "./target.ts";

export function click(
  params: z.infer<typeof clickParamsSchema>,
): z.infer<typeof clickResultSchema> {
  const element = resolveTarget(params.selector, params.text);
  if (element.matches(":disabled") || element.getAttribute("aria-disabled") === "true")
    throw new Error("That element is disabled, so it can't be clicked.");
  element.scrollIntoView?.({ block: "center" });
  const init = { bubbles: true, cancelable: true };
  element.dispatchEvent(new MouseEvent("pointerdown", init));
  element.dispatchEvent(new MouseEvent("mousedown", init));
  element.dispatchEvent(new MouseEvent("pointerup", init));
  element.dispatchEvent(new MouseEvent("mouseup", init));
  if (element instanceof HTMLElement) element.click();
  else element.dispatchEvent(new MouseEvent("click", init));
  return { clicked: summaryOf(element), matched: 1 };
}
