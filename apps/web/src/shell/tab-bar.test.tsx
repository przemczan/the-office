import type { Account } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonNamed, closePage, openPage, stubService, until } from "./page.fixtures.tsx";
import { ChatProvider } from "./chat/use-chat.tsx";
import { isOnSurface, SURFACES } from "./surfaces.ts";
import { TabBar } from "./tab-bar.tsx";

const ADA: Account = {
  id: "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  name: "Ada",
  email: "ada@x.io",
  appearance: { palette: null, density: null },
  authenticator: { state: "off" },
};

function TabBarInChat(): ReactNode {
  return (
    <ChatProvider>
      <TabBar />
    </ChatProvider>
  );
}

const ROUTES = {
  now: TabBarInChat,
  work: TabBarInChat,
  projects: TabBarInChat,
  account: TabBarInChat,
};

afterEach(closePage);

function tabs(page: HTMLElement): string[] {
  return [...page.querySelectorAll(".shell-tab")].map((tab) => tab.textContent ?? "");
}

describe("the tab bar", () => {
  it("has Now, Work, Chat, Needs you and More, in that order", async () => {
    stubService({ "GET /api/account": () => ({ status: 200, body: ADA }) });
    const { page } = await openPage("/now", ROUTES);
    await until(() => expect(tabs(page)).toHaveLength(5));

    expect(page.querySelector("nav")?.getAttribute("aria-label")).toBe("Tab bar");
    expect(tabs(page)).toEqual(["Now", "Work", "Chat", "Needs you", "More"]);
  });

  it("lights Now on its page and More on Account", async () => {
    stubService({ "GET /api/account": () => ({ status: 200, body: ADA }) });
    const now = await openPage("/now", ROUTES);
    await until(() => expect(tabs(now.page)).toHaveLength(5));
    expect(now.page.querySelector('a[aria-current="page"]')?.textContent).toBe("Now");
    closePage();

    const account = await openPage("/account", ROUTES);
    await until(() => expect(tabs(account.page)).toHaveLength(5));
    expect(buttonNamed(account.page, "More")?.getAttribute("aria-current")).toBe("page");
  });

  it("lights Work on a Task's page, as the rail does", () => {
    const work = SURFACES.find(({ to }) => to === "/work");
    if (work === undefined) throw new Error("No Work surface");

    expect(isOnSurface(work, "/work")).toBe(true);
    expect(isOnSurface(work, "/tasks/5d1c2b3a")).toBe(true);
    expect(isOnSurface(work, "/workstation")).toBe(false);
  });

  it("opens the More sheet", async () => {
    stubService({ "GET /api/account": () => ({ status: 200, body: ADA }) });
    const { page } = await openPage("/now", ROUTES);
    await until(() => expect(tabs(page)).toHaveLength(5));
    act(() => buttonNamed(page, "More")?.click());

    expect(buttonNamed(page, "More")?.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});

function chatTab(page: HTMLElement): HTMLElement | null {
  return page.querySelector<HTMLElement>("[data-chat-opener]");
}

function litTabs(page: HTMLElement): string[] {
  return [...page.querySelectorAll('.shell-tab[aria-current="page"]')].map(
    (tab) => tab.textContent ?? "",
  );
}

async function openOnPhone(): Promise<HTMLElement> {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  stubService({ "GET /api/account": () => ({ status: 200, body: ADA }) });
  const { page } = await openPage("/work", ROUTES);
  await until(() => expect(tabs(page)).toHaveLength(5));
  return page;
}

describe("the tab bar on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lights the page's tab alone, then Chat alone while the chat is open", async () => {
    const page = await openOnPhone();
    expect(litTabs(page)).toEqual(["Work"]);

    act(() => chatTab(page)?.click());

    await until(() => expect(litTabs(page)).toEqual(["Chat"]));
  });

  it("lights More alone while its sheet is open over the chat", async () => {
    const page = await openOnPhone();
    act(() => chatTab(page)?.click());
    await until(() => expect(litTabs(page)).toEqual(["Chat"]));

    act(() => buttonNamed(page, "More")?.click());

    expect(litTabs(page)).toEqual(["More"]);
    expect(chatTab(page)?.getAttribute("aria-expanded")).toBe("true");
  });

  it("closes the chat as Now or Work is pressed", async () => {
    const page = await openOnPhone();
    act(() => chatTab(page)?.click());
    await until(() => expect(litTabs(page)).toEqual(["Chat"]));

    act(() => page.querySelector<HTMLElement>('a.shell-tab[href="/now"]')?.click());

    await until(() => expect(litTabs(page)).toEqual(["Now"]));
    expect(chatTab(page)?.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the chat as Needs you opens, and leaves it open when pressed again", async () => {
    const page = await openOnPhone();
    act(() => chatTab(page)?.click());
    await until(() => expect(litTabs(page)).toEqual(["Chat"]));

    act(() => buttonNamed(page, "Needs you")?.click());
    await until(() => expect(litTabs(page)).toEqual(["Needs you"]));
    expect(chatTab(page)?.getAttribute("aria-expanded")).toBe("false");

    act(() => buttonNamed(page, "Needs you")?.click());
    expect(litTabs(page)).toEqual(["Needs you"]);
  });
});
