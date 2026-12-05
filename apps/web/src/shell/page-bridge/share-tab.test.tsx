import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SharedTab, Thread } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ThisTabsConnectionState } from "../../api/page-bridge.ts";
import { ShareThisTabButton } from "./share-tab.tsx";
import { useThisTabsConnectionState, useThisTabsShare } from "./use-shared-tab.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("./use-shared-tab.ts", () => ({
  useThisTabsShare: vi.fn<() => SharedTab | undefined>(),
  useThisTabsConnectionState: vi.fn<() => ThisTabsConnectionState | undefined>(),
}));
vi.mock("../chat/use-chat.tsx", () => ({ useChat: () => ({ open: vi.fn<() => void>() }) }));

const HERE = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const OTHER = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

function aShare(change: Partial<SharedTab> = {}): SharedTab {
  return {
    id: "11111111-2222-4333-8444-555555555555",
    thread: { id: HERE, kind: "chat", title: "Reading the page", path: "/now?chat=planner" },
    access: "read",
    startedAt: "2026-12-05T10:00:00.000Z",
    route: "/work",
    pageTitle: null,
    state: "open",
    ...change,
  };
}

function aThread(consultation: boolean): Thread {
  return {
    id: HERE,
    title: "Reading the page",
    home: { kind: "chat" },
    consultation: consultation
      ? { decisionId: HERE, askerThreadId: HERE, askerRoleKey: null }
      : null,
  } as unknown as Thread;
}

let page: HTMLElement;
let unmount: () => void;

function show(
  share: SharedTab | undefined,
  { consultation = false, own }: { consultation?: boolean; own?: ThisTabsConnectionState } = {},
): HTMLButtonElement {
  vi.mocked(useThisTabsShare).mockReturnValue(share);
  vi.mocked(useThisTabsConnectionState).mockReturnValue(own);
  const root = createRoot(page);
  unmount = () => act(() => root.unmount());
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ShareThisTabButton thread={aThread(consultation)} personName="Jan" />
      </QueryClientProvider>,
    ),
  );
  const button = page.querySelector<HTMLButtonElement>("button");
  if (!button) throw new Error("No button.");
  return button;
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  page = document.createElement("div");
  document.body.append(page);
});
afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
  page.remove();
  document.body.replaceChildren();
});

describe("Share this tab in the chat's input row", () => {
  it("is plain while nothing is shared", () => {
    const button = show(undefined);

    expect(button.getAttribute("aria-label")).toBe("Share this tab");
    expect(button.classList.contains("on")).toBe(false);
    expect(page.querySelector(".share-tab-mark")).toBeNull();
  });

  it("is off in a Consultation", () => {
    const button = show(undefined, { consultation: true });

    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("A Consultation can't be shared");
  });

  it("shows a connected share in the success tone, and operate access with a pointer", () => {
    const button = show(aShare({ access: "read-and-write" }), { own: "connected" });

    expect(button.classList.contains("on")).toBe(true);
    expect(page.querySelector(".share-tab-mark.operate")).not.toBeNull();
  });

  it("follows the tab's own connection: connecting pulses, reconnecting is amber", () => {
    expect(show(aShare(), { own: "connecting" }).className).toContain("connecting");
    unmount();
    expect(show(aShare(), { own: "reconnecting" }).className).toContain("waiting");
  });

  it("falls back to the service's state without a socket of its own", () => {
    expect(show(aShare({ state: "reconnecting" })).className).toContain("waiting");
  });

  it("shows a share with another Thread as a hollow mark", () => {
    show(aShare({ thread: { ...aShare().thread, id: OTHER } }));

    expect(page.querySelector(".share-tab-mark.elsewhere")).not.toBeNull();
  });

  it("opens a popup that says who the tab is shared with and offers Stop sharing", () => {
    const button = show(aShare(), { own: "connected" });
    act(() => button.click());

    const popup = document.querySelector('[role="dialog"]');
    expect(popup?.textContent).toContain("Shared with Reading the page");
    expect(popup?.textContent).toContain("Connected");
    expect(popup?.textContent).toContain("Stop sharing");
  });

  it("opens the share form with Read and Read and operate when nothing is shared", () => {
    const button = show(undefined);
    act(() => button.click());

    const popup = document.querySelector('[role="dialog"]');
    expect(popup?.textContent).toContain("Read and operate");
    expect(popup?.textContent).toContain("With this Thread: Reading the page");
    expect(popup?.textContent).toContain("Jan can read this page");
  });
});
