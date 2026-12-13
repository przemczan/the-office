import { describe, expect, it } from "vitest";
import {
  waitGraph,
  waitGraphLineKinds,
  type Wait,
  type WaitGraphLayout,
  type WaitGraphNode,
} from "./wait-graph-layout.ts";

function node(id: string, outside = false): WaitGraphNode<string> {
  return { id, item: `Item ${id}`, outside };
}

function wait(from: string, to: string, done = false): Wait {
  return { from, to, done };
}

const columnIds = (graph: WaitGraphLayout<string>): string[][] =>
  graph.columns.map((column) => column.map(({ id }) => id));

describe("waitGraph", () => {
  it("puts each node right of every node it waits for", () => {
    const graph = waitGraph(
      [node("docs"), node("app"), node("api"), node("schema")],
      [wait("schema", "api"), wait("api", "app"), wait("schema", "docs"), wait("app", "docs")],
    );

    expect(columnIds(graph)).toEqual([["schema"], ["api"], ["app"], ["docs"]]);
  });

  it("keeps only the waits whose two ends are both nodes", () => {
    const graph = waitGraph([node("a"), node("b")], [wait("a", "b"), wait("missing", "b")]);

    expect(graph.waits).toEqual([wait("a", "b")]);
    expect(columnIds(graph)).toEqual([["a"], ["b"]]);
  });

  it("keeps a column in the order given, or the caller's", () => {
    const nodes = [node("b"), node("a")];

    expect(columnIds(waitGraph(nodes, []))).toEqual([["b", "a"]]);
    expect(
      columnIds(waitGraph(nodes, [], (first, second) => first.id.localeCompare(second.id))),
    ).toEqual([["a", "b"]]);
  });

  it("still ends on a cycle", () => {
    const graph = waitGraph(
      [node("first"), node("second")],
      [wait("second", "first"), wait("first", "second")],
    );

    expect(graph.columns.flat()).toHaveLength(2);
  });
});

describe("waitGraphLineKinds", () => {
  it("samples only the kinds of line the graph draws", () => {
    expect(waitGraphLineKinds(waitGraph([node("a"), node("b")], [wait("a", "b")]))).toEqual([
      "waits",
    ]);
    expect(waitGraphLineKinds(waitGraph([node("a"), node("b")], [wait("a", "b", true)]))).toEqual([
      "waits",
      "done",
    ]);
    expect(waitGraphLineKinds(waitGraph([node("a", true), node("b")], [wait("a", "b")]))).toEqual([
      "waits",
      "outside",
    ]);
  });

  it("draws no outside line for an outside node nothing waits for", () => {
    expect(waitGraphLineKinds(waitGraph([node("a", true), node("b")], []))).toEqual(["waits"]);
  });
});
