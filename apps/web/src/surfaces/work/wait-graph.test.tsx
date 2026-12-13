import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { WaitGraph } from "./wait-graph.tsx";
import { waitGraph, type Wait, type WaitGraphNode } from "./wait-graph-layout.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout and no CSS.escape: the graph measures its boxes with both.
globalThis.CSS ??= { escape: (value: string) => value } as typeof CSS;
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

afterEach(() => document.body.replaceChildren());

async function rendered(node: ReactNode): Promise<HTMLElement> {
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => createRoot(page).render(node));
  return page;
}

const LINE_WORDS = { waits: "waits for", done: "done first", outside: "from elsewhere" };

function graphOf(nodes: readonly WaitGraphNode<string>[], waits: readonly Wait[]): ReactNode {
  return (
    <WaitGraph
      graph={waitGraph(nodes, waits)}
      label="Things graph"
      lineWords={LINE_WORDS}
      renderNode={(node, nodeProps) => (
        <a href={`#${node.id}`} {...nodeProps}>
          {node.item}
        </a>
      )}
    />
  );
}

function legendWords(page: HTMLElement): string[] {
  return [...page.querySelectorAll('[aria-label="What the arrows mean"] li')].map(
    (item) => item.textContent ?? "",
  );
}

describe("WaitGraph", () => {
  it("draws each node's content as the caller renders it, in a group named by its label", async () => {
    const page = await rendered(
      graphOf(
        [
          { id: "a", item: "First", outside: false },
          { id: "b", item: "Second", outside: false },
        ],
        [{ from: "a", to: "b", done: false }],
      ),
    );

    const group = page.querySelector('[role="group"][aria-label="Things graph"]');
    const links = [...(group?.querySelectorAll("a") ?? [])];
    expect(links.map((link) => link.textContent)).toEqual(["First", "Second"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["#a", "#b"]);
    expect(links[0]?.className).toBe("wait-graph-node");
  });

  it("marks a node from outside", async () => {
    const page = await rendered(
      graphOf(
        [
          { id: "a", item: "Elsewhere", outside: true },
          { id: "b", item: "Here", outside: false },
        ],
        [{ from: "a", to: "b", done: false }],
      ),
    );

    expect(page.querySelector('[data-node="a"]')?.className).toBe("wait-graph-node outside");
    expect(page.querySelector('[data-node="b"]')?.className).toBe("wait-graph-node");
  });

  it("shows in its legend only the words of the kinds of line drawn", async () => {
    const plain = await rendered(
      graphOf(
        [
          { id: "a", item: "First", outside: false },
          { id: "b", item: "Second", outside: false },
        ],
        [{ from: "a", to: "b", done: false }],
      ),
    );
    expect(legendWords(plain)).toEqual(["waits for"]);
    document.body.replaceChildren();

    const every = await rendered(
      graphOf(
        [
          { id: "a", item: "Elsewhere", outside: true },
          { id: "b", item: "Done one", outside: false },
          { id: "c", item: "Last", outside: false },
        ],
        [
          { from: "a", to: "c", done: false },
          { from: "b", to: "c", done: true },
        ],
      ),
    );
    expect(legendWords(every)).toEqual(["waits for", "done first", "from elsewhere"]);
  });
});
