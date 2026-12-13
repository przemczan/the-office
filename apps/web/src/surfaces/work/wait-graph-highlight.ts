/**
 * How an edge of the wait graph shows while a node is hovered or focused: the arrows into it, from
 * the nodes it waits for, red, or green while the node waited for is Done; the arrows out of it, to
 * the nodes waiting for it, blue; every other edge dimmed.
 */
export type EdgeHighlight = "into" | "into-done" | "out" | "dimmed";

export function edgeHighlight(
  edge: { readonly from: string; readonly to: string; readonly done: boolean },
  highlighted: string | undefined,
): EdgeHighlight | undefined {
  if (highlighted === undefined) return undefined;
  if (edge.to === highlighted) return edge.done ? "into-done" : "into";
  if (edge.from === highlighted) return "out";
  return "dimmed";
}
