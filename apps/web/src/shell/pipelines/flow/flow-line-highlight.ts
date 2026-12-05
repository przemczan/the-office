import type { Stage } from "@the-office/contracts";
import type { FlowLine } from "./flow-layout.ts";

/** What a pointer or the focus is on, whose routes the canvas highlights. */
export type FlowHighlightTarget =
  | { readonly kind: "stage"; readonly key: string }
  | { readonly kind: "end" }
  | { readonly kind: "route"; readonly key: string; readonly routeIndex: number };

/**
 * How a line shows while a Stage, End or a route is hovered or focused, as the Initiative's Task
 * graph shows its edges: the routes into a Stage (or End) red, the routes out of it, a loop to
 * itself included, blue, a single route blue; every other line dimmed.
 */
export type FlowLineHighlight = "into" | "out" | "dimmed";

export function lineHighlight(
  line: Pick<FlowLine, "fromKey" | "to" | "routeIndex">,
  target: FlowHighlightTarget | undefined,
): FlowLineHighlight | undefined {
  if (target === undefined) return undefined;
  switch (target.kind) {
    case "route":
      return line.fromKey === target.key && line.routeIndex === target.routeIndex
        ? "out"
        : "dimmed";
    case "end":
      return line.to === null ? "into" : "dimmed";
    case "stage":
      if (line.fromKey === target.key) return "out";
      return line.to === target.key ? "into" : "dimmed";
  }
}

/**
 * Whether the target still names a Stage or route of the flow. A row or a line removed under the
 * pointer or the focus fires no leave or blur, so its target would otherwise dim every line.
 */
export function isInFlow(
  target: FlowHighlightTarget,
  stages: readonly Pick<Stage, "key" | "routes">[],
): boolean {
  if (target.kind === "end") return true;
  const stage = stages.find(({ key }) => key === target.key);
  if (target.kind === "stage") return stage !== undefined;
  return stage?.routes?.[target.routeIndex] !== undefined;
}
