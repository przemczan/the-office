import type { Account } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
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
