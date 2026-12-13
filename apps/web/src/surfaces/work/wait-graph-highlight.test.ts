import { describe, expect, it } from "vitest";
import { edgeHighlight } from "./wait-graph-highlight.ts";

function edge(from: string, to: string, done = false) {
  return { from, to, done };
}

describe("edgeHighlight", () => {
  it("marks nothing while no node is highlighted", () => {
    expect(edgeHighlight(edge("a", "b"), undefined)).toBeUndefined();
  });

  it("marks an arrow into the highlighted node, green while the node it waits for is Done", () => {
    expect(edgeHighlight(edge("a", "b"), "b")).toBe("into");
    expect(edgeHighlight(edge("a", "b", true), "b")).toBe("into-done");
  });

  it("marks an arrow out of the highlighted node, whether or not it is Done", () => {
    expect(edgeHighlight(edge("a", "b"), "a")).toBe("out");
    expect(edgeHighlight(edge("a", "b", true), "a")).toBe("out");
  });

  it("dims every edge that neither starts nor ends at the highlighted node", () => {
    expect(edgeHighlight(edge("a", "b"), "c")).toBe("dimmed");
  });
});
