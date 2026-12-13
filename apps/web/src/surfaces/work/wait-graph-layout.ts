/** An item of a wait graph; one from outside the graph's own group is drawn too, marked. */
export interface WaitGraphNode<Item> {
  readonly id: string;
  readonly item: Item;
  readonly outside: boolean;
}

/** "Waits for": an arrow from the item waited for to the item waiting for it. */
export interface Wait {
  readonly from: string;
  readonly to: string;
  /** The item waited for is Done. */
  readonly done: boolean;
}

export interface WaitGraphLayout<Item> {
  /** A column per wait depth: a node stands right of every node it waits for. */
  readonly columns: readonly (readonly WaitGraphNode<Item>[])[];
  readonly waits: readonly Wait[];
}

/**
 * The nodes laid out in a column per wait depth, over the waits whose two ends are both nodes.
 * Within a column the nodes keep the order given, or `compareInColumn`'s.
 */
export function waitGraph<Item>(
  nodes: readonly WaitGraphNode<Item>[],
  waits: readonly Wait[],
  compareInColumn?: (first: WaitGraphNode<Item>, second: WaitGraphNode<Item>) => number,
): WaitGraphLayout<Item> {
  const ids = new Set(nodes.map(({ id }) => id));
  const drawn = waits.filter(({ from, to }) => ids.has(from) && ids.has(to));
  const depths = depthsOf(nodes, drawn);
  const columns: WaitGraphNode<Item>[][] = [];
  for (const node of nodes) {
    const depth = depths.get(node.id) ?? 0;
    (columns[depth] ??= []).push(node);
  }
  return {
    columns: compareInColumn ? columns.map((column) => column.toSorted(compareInColumn)) : columns,
    waits: drawn,
  };
}

/** A kind of line a wait graph draws, as its legend samples it. */
export type WaitGraphLineKind = "waits" | "done" | "outside";

/**
 * The kinds of line the graph holds, in the legend's order: a wait always, then a wait on a Done
 * item's green line and a wait from outside's dashed one when a wait is drawn so.
 */
export function waitGraphLineKinds(graph: WaitGraphLayout<unknown>): WaitGraphLineKind[] {
  const outsideIds = outsideIdsOf(graph);
  return [
    "waits",
    ...(graph.waits.some(({ done }) => done) ? (["done"] as const) : []),
    ...(graph.waits.some(({ from }) => outsideIds.has(from)) ? (["outside"] as const) : []),
  ];
}

/** The ids of the graph's nodes from outside its own group. */
export function outsideIdsOf({ columns }: WaitGraphLayout<unknown>): Set<string> {
  return new Set(columns.flat().flatMap(({ id, outside }) => (outside ? [id] : [])));
}

function depthsOf(
  nodes: readonly WaitGraphNode<unknown>[],
  waits: readonly Wait[],
): Map<string, number> {
  const waitedForById = new Map<string, string[]>();
  for (const { from, to } of waits) waitedForById.set(to, [...(waitedForById.get(to) ?? []), from]);
  const depths = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    // Seeded first, so a cycle still ends.
    depths.set(id, 0);
    const waitedFor = waitedForById.get(id) ?? [];
    const depth = waitedFor.length === 0 ? 0 : 1 + Math.max(...waitedFor.map(depthOf));
    depths.set(id, depth);
    return depth;
  };
  for (const { id } of nodes) depthOf(id);
  return depths;
}
