import type { scrollParamsSchema, scrollResultSchema } from "@the-office/contracts";
import type { z } from "zod";
import { resolveTarget } from "./target.ts";

export function scroll(
  params: z.infer<typeof scrollParamsSchema>,
): z.infer<typeof scrollResultSchema> {
  if (params.intoView !== true && params.by === undefined)
    throw new Error("Give `by` or `intoView` (with a selector).");
  if (params.intoView === true && params.selector === undefined)
    throw new Error("Give `by` or `intoView` (with a selector).");
  const element = params.selector === undefined ? undefined : resolveTarget(params.selector);
  let scrolled: string;
  if (params.intoView === true && element !== undefined) {
    element.scrollIntoView({ block: "center" });
    scrolled = "Brought the element into view.";
  } else {
    const options: ScrollToOptions = {
      left: params.by?.x ?? 0,
      top: params.by?.y ?? 0,
      behavior: "instant",
    };
    if (element === undefined) window.scrollBy(options);
    else element.scrollBy(options);
    scrolled = `Scrolled ${element === undefined ? "the page" : "the element"} by ${options.left}, ${options.top}.`;
  }
  const position =
    element !== undefined && params.intoView !== true
      ? { x: element.scrollLeft, y: element.scrollTop }
      : { x: window.scrollX, y: window.scrollY };
  return { scrolled, scrollPosition: position };
}
