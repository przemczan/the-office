import { BackClosesProvider, type BackLayers } from "@the-office/ui";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closePage, openPage } from "../page.fixtures.tsx";
import { ChatProvider, useChat } from "./use-chat.tsx";

/** A history whose Back leaves the entry at once, as the browser's ends in a popstate. */
function fakeLayers(): BackLayers & { readonly pushed: string[] } {
  const pushed: string[] = [];
  let left: (() => void) | undefined;
  return {
    pushed,
    push: (id) => void pushed.push(id),
    isTop: () => true,
    back: () => left?.(),
    watch: (_id, onLeft) => {
      left = onLeft;
      return () => (left = undefined);
    },
    release: vi.fn<(id: string) => void>(),
  };
}

function Buttons(): ReactNode {
  const chat = useChat();
  return (
    <>
      <output>{chat.isOpen ? "open" : "closed"}</output>
      <button onClick={() => chat.open("designer")}>open</button>
      <button onClick={chat.close}>close</button>
      <button onClick={chat.closeToShowPage}>show page</button>
    </>
  );
}

let layers: ReturnType<typeof fakeLayers>;

async function show(phone: boolean): Promise<void> {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  layers = fakeLayers();
  await openPage("/", {
    "/": () => (
      <BackClosesProvider layers={layers}>
        <ChatProvider>
          <Buttons />
        </ChatProvider>
      </BackClosesProvider>
    ),
  });
}

function press(name: string): void {
  const found = [...document.querySelectorAll("button")].find((each) => each.textContent === name);
  if (!found) throw new Error(`No ${name} button`);
  act(() => found.click());
}
const state = (): string | null => document.querySelector("output")?.textContent ?? null;

beforeEach(() => sessionStorage.clear());
afterEach(closePage);

describe("the chat drawer and Back on a phone", () => {
  it("adds one history entry as it opens, and Back closes it", async () => {
    await show(true);

    press("open");
    expect(layers.pushed).toHaveLength(1);

    press("close");
    expect(state()).toBe("closed");
  });

  it("leaves no entry when a link inside it closes it for the page it shows", async () => {
    await show(true);
    press("open");

    press("show page");

    expect(state()).toBe("closed");
    expect(layers.release).toHaveBeenCalled();
  });

  it("adds no entry wider than a phone", async () => {
    await show(false);

    press("open");

    expect(layers.pushed).toHaveLength(0);
    press("close");
    expect(state()).toBe("closed");
  });
});
