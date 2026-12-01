import { BackClosesProvider, type BackLayers } from "@the-office/ui";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closePage, openPage } from "../../shell/page.fixtures.tsx";
import { ConversationDrawerProvider, useConversationDrawer } from "./conversation-drawer.tsx";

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
  const drawer = useConversationDrawer();
  return (
    <>
      <output>{drawer.open ? "open" : "closed"}</output>
      <button onClick={drawer.show}>open</button>
      <button onClick={drawer.closeByUser}>close</button>
      <button onClick={drawer.close}>follow a link</button>
    </>
  );
}

let layers: ReturnType<typeof fakeLayers>;

async function show(phone: boolean): Promise<void> {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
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
        <ConversationDrawerProvider>
          <Buttons />
        </ConversationDrawerProvider>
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

let shellMain: HTMLElement;
// A page with no width at all is narrow, so the conversation is a drawer.
beforeEach(() => {
  shellMain = document.createElement("main");
  shellMain.className = "shell-main";
  document.body.append(shellMain);
});
afterEach(() => {
  shellMain.remove();
  closePage();
});

describe("a conversation's drawer and Back on a phone", () => {
  it("adds one history entry as it opens, and closing by the user goes back over it", async () => {
    await show(true);

    press("open");
    expect(state()).toBe("open");
    expect(layers.pushed).toHaveLength(1);

    press("close");
    expect(state()).toBe("closed");
  });

  it("is closed by what follows a link, leaving no entry of its own to go back over", async () => {
    await show(true);
    press("open");

    press("follow a link");

    expect(state()).toBe("closed");
    expect(layers.release).toHaveBeenCalled();
  });

  it("adds no entry wider than a phone", async () => {
    await show(false);

    press("open");

    expect(layers.pushed).toHaveLength(0);
  });
});
