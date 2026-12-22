import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InitiativeBlock, type InitiativeBlockProps } from "./board-block.tsx";
import { COLUMNS, type Column } from "./board-columns.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so the tooltip never resizes.
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const INITIATIVE = {
  id: "3f0c2b1a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  name: "Offline sync for the field app",
  pausedAt: null,
};

const card = (id: string): Task => ({ id, state: "ready" }) as Task;

function column(key: string): Column {
  const found = COLUMNS.find((each) => each.key === key);
  if (!found) throw new Error(`No column ${key}`);
  return found;
}

const roots: Root[] = [];

async function rendered(props: Partial<InitiativeBlockProps> = {}): Promise<HTMLElement> {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <InitiativeBlock
          initiative={INITIATIVE}
          column={column("ready")}
          cards={[card("a"), card("b")]}
          outlined={false}
          landing={false}
          onOutline={() => {}}
          renderCard={(task) => <article key={task.id}>{task.id}</article>}
          {...props}
        />
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  await act(async () => root.render(<RouterProvider router={router} />));
  return page;
}

const block = (page: HTMLElement): HTMLElement | null => page.querySelector('[role="group"]');
const cardsShown = (page: HTMLElement): (string | null)[] =>
  [...page.querySelectorAll("article")].map((article) => article.textContent);
const foldButton = (page: HTMLElement): HTMLButtonElement | null => page.querySelector("button");
const count = (page: HTMLElement): HTMLElement | null =>
  page.querySelector(".initiative-block-count");

describe("InitiativeBlock", () => {
  afterEach(() => {
    act(() => roots.splice(0).forEach((root) => root.unmount()));
    document.body.replaceChildren();
  });

  it("is a group named by its Initiative, never a region or a heading, holding its cards", async () => {
    const page = await rendered();

    expect(block(page)?.getAttribute("aria-label")).toBe(INITIATIVE.name);
    expect(
      page.querySelector('section, [role="region"], h1, h2, h3, h4, [role="heading"]'),
    ).toBeNull();
    expect(cardsShown(page)).toEqual(["a", "b"]);
  });

  it("heads it with the flag and its name, a link to the Initiative", async () => {
    const page = await rendered();

    const link = page.querySelector("a");
    expect(link?.getAttribute("href")).toBe(`/work/initiatives/${INITIATIVE.id}`);
    expect(link?.textContent).toBe(INITIATIVE.name);
    expect(link?.querySelector("svg")).not.toBeNull();
  });

  it("shows Paused while its Initiative is paused", async () => {
    expect((await rendered()).textContent).not.toContain("Paused");

    const paused = await rendered({
      initiative: { ...INITIATIVE, pausedAt: "2026-11-12T12:00:00.000Z" },
    });

    expect(paused.querySelector(".initiative-block-head")?.textContent).toContain("Paused");
  });

  it("counts the column's cards, with its words in a tooltip", async () => {
    const page = await rendered();

    expect(count(page)?.textContent).toBe("2");
    expect(count(page)?.getAttribute("aria-label")).toBe("2 of its Tasks in Ready");
    act(() => {
      count(page)?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("2 of its Tasks in Ready");
  });

  it("counts its own cards in Queued, where its Initiative can have more blocks", async () => {
    const page = await rendered({ column: column("queued") });

    expect(count(page)?.textContent).toBe("2");
    expect(count(page)?.getAttribute("aria-label")).toBe("2 of its Tasks in this block");
  });

  it("asks to outline its Initiative while its head is hovered or focused", async () => {
    const onOutline = vi.fn<(initiativeId: string | undefined) => void>();
    const page = await rendered({ onOutline });
    const head = page.querySelector(".initiative-block-head");

    act(() => {
      head?.dispatchEvent(
        new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(onOutline).toHaveBeenLastCalledWith(INITIATIVE.id);
    act(() => {
      head?.dispatchEvent(
        new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(onOutline).toHaveBeenLastCalledWith(undefined);
    act(() => page.querySelector("a")?.focus());
    expect(onOutline).toHaveBeenLastCalledWith(INITIATIVE.id);
  });

  it("in Done, folds a block of more than one card to its first, unfolded by the button at its foot", async () => {
    const page = await rendered({
      column: column("done"),
      cards: [card("a"), card("b"), card("c")],
    });

    expect(cardsShown(page)).toEqual(["a"]);
    expect(count(page)?.textContent).toBe("3");
    expect(foldButton(page)?.textContent).toMatch(/^Show 2 more/);
    expect(foldButton(page)?.getAttribute("aria-expanded")).toBe("false");

    act(() => foldButton(page)?.click());
    expect(cardsShown(page)).toEqual(["a", "b", "c"]);
    expect(foldButton(page)?.textContent).toMatch(/^Show fewer/);
    expect(foldButton(page)?.getAttribute("aria-expanded")).toBe("true");

    act(() => foldButton(page)?.click());
    expect(cardsShown(page)).toEqual(["a"]);
  });

  it("in another column, folds a block of more than three cards to its first", async () => {
    const page = await rendered({
      cards: [card("a"), card("b"), card("c"), card("d")],
    });

    expect(cardsShown(page)).toEqual(["a"]);
    expect(foldButton(page)?.textContent).toMatch(/^Show 3 more/);

    act(() => foldButton(page)?.click());
    expect(cardsShown(page)).toEqual(["a", "b", "c", "d"]);
  });

  it("never folds a block of one card in Done, nor of three cards in another column", async () => {
    const one = await rendered({ column: column("done"), cards: [card("a")] });
    expect(cardsShown(one)).toEqual(["a"]);
    expect(foldButton(one)).toBeNull();

    const ready = await rendered({ cards: [card("a"), card("b"), card("c")] });
    expect(cardsShown(ready)).toEqual(["a", "b", "c"]);
    expect(foldButton(ready)).toBeNull();
  });

  it("says it goes on from an earlier block, in its head and its name", async () => {
    const page = await rendered({ column: column("queued"), continued: true });

    expect(block(page)?.getAttribute("aria-label")).toBe(`${INITIATIVE.name}, continued`);
    expect(page.querySelector(".initiative-block-head")?.textContent).toContain("continued");
  });

  it("drags by its head only where the board gives it a drag", async () => {
    const still = await rendered();
    expect(still.querySelector(".initiative-block-head")?.getAttribute("draggable")).toBe("false");

    const onStart = vi.fn<() => void>();
    const page = await rendered({ drag: { onStart, onEnd: () => {} } });
    const head = page.querySelector(".initiative-block-head");
    const dragStart = new Event("dragstart", { bubbles: true });
    Object.assign(dragStart, { dataTransfer: { setData: () => {} } });
    act(() => {
      head?.dispatchEvent(dragStart);
    });

    expect(head?.getAttribute("draggable")).toBe("true");
    expect(onStart).toHaveBeenCalledOnce();
  });

  it("shows itself outlined, and where a dragged card lands", async () => {
    const page = await rendered({ outlined: true, landing: true });

    expect(block(page)?.className).toBe("initiative-block outlined drop-ok");
  });
});
