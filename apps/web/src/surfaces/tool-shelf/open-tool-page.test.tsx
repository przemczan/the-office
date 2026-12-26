import type { ShelfTool } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import { ThreadDraftsProvider } from "../../shell/conversation/thread-drafts.tsx";
import { SHELF_TOOLS } from "../../api/shelf-tools.ts";
import { ShelfToolVersionCard } from "../../shell/conversation/shelf-tool-version-card.tsx";
import { OpenToolContext } from "./open-tool-context.ts";
import { ToolShelfPage } from "./tool-shelf-page.tsx";
import { ToolTab } from "./tool-tab.tsx";

vi.mock("../../shell/chat/use-chat.tsx", () => ({
  useChat: () => ({ open: vi.fn<() => void>() }),
}));

afterEach(closePage);

const ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";
const TOOL: ShelfTool = {
  id: ID,
  name: "Tip splitter",
  whatItDoes: "Splits a bill.",
  icon: "receipt",
  colour: "teal",
  state: "on",
  versionInUse: 1,
  switchedOff: null,
  versions: [],
};
const PASSES = `/api/shelf-tools/${ID}/page-passes`;

const opensVersionOne: Answers = {
  [`POST ${PASSES}`]: () => ({
    status: 201,
    body: { pass: "a-pass", address: "/tool-pages/a-pass/index.html", version: 1 },
  }),
  [`DELETE ${PASSES}/a-pass`]: () => ({ status: 204 }),
};

function tabOf(tool: ShelfTool): () => ReactNode {
  return () => (
    <OpenToolContext value={tool}>
      <ToolTab />
    </OpenToolContext>
  );
}

function shelf(): ReactNode {
  return (
    <ThreadDraftsProvider>
      <PageHeadingProvider setPageHeading={() => undefined}>
        <ToolShelfPage />
      </PageHeadingProvider>
    </ThreadDraftsProvider>
  );
}

const frameOf = (page: HTMLElement): HTMLIFrameElement | null => page.querySelector("iframe");

describe("a tool's page", () => {
  it("opens in a sandboxed frame by a page pass", async () => {
    stubService(opensVersionOne);
    const { page } = await openPage("/", { "/": tabOf(TOOL) });

    await until(() => expect(frameOf(page)).not.toBeNull());
    expect(frameOf(page)?.getAttribute("src")).toBe("/tool-pages/a-pass/index.html");
    expect(frameOf(page)?.getAttribute("sandbox")).toBe(
      "allow-scripts allow-forms allow-downloads",
    );
  });

  it("keeps the version it was opened with, and offers the newer one with Reload, which ends its pass", async () => {
    const sent = stubService(opensVersionOne);
    const { page } = await openPage("/", { "/": tabOf({ ...TOOL, versionInUse: 2 }) });

    await until(() => expect(page.textContent).toContain("Version 2 is ready."));
    expect(page.textContent).toContain("You have version 1 open.");
    await act(async () => buttonNamed(page, "Reload")?.click());

    await until(() =>
      expect(sent.filter(({ request }) => request === `POST ${PASSES}`)).toHaveLength(2),
    );
    expect(sent.map(({ request }) => request)).toContain(`DELETE ${PASSES}/a-pass`);
  });

  it("ends its pass as the browser tab goes, and not while the browser keeps the page", async () => {
    const sent = stubService(opensVersionOne);
    const { page } = await openPage("/", { "/": tabOf(TOOL) });
    await until(() => expect(frameOf(page)).not.toBeNull());
    const ended = () => sent.filter(({ request }) => request === `DELETE ${PASSES}/a-pass`);

    window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
    expect(ended()).toHaveLength(0);
    window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: false }));
    expect(ended()).toHaveLength(1);
  });

  it("says the tool left its page once its frame loads something else", async () => {
    stubService(opensVersionOne);
    const { page } = await openPage("/", { "/": tabOf(TOOL) });
    await until(() => expect(frameOf(page)).not.toBeNull());

    act(() => void frameOf(page)?.dispatchEvent(new Event("load")));
    act(() => void frameOf(page)?.dispatchEvent(new Event("load")));

    expect(page.textContent).toContain("The tool left its page");
    expect(frameOf(page)).toBeNull();
  });

  it("asks for no pass while the tool is switched off, and switches it on", async () => {
    const sent = stubService({
      [`POST /api/shelf-tools/${ID}/switch-on`]: () => ({ status: 200, body: TOOL }),
    });
    const { page } = await openPage("/", {
      "/": tabOf({
        ...TOOL,
        state: "switched-off",
        switchedOff: { by: "Ada", at: "2026-12-26T10:00:00.000Z" },
      }),
    });

    expect(page.textContent).toContain("Tip splitter is switched off");
    await act(async () => buttonNamed(page, "Switch on")?.click());

    expect(sent.map(({ request }) => request)).toEqual([`POST /api/shelf-tools/${ID}/switch-on`]);
  });
});

describe("a version's card in a chat", () => {
  it("offers to open the tool until it has left the shelf", async () => {
    let onShelf = true;
    stubService({
      [`GET /api/shelf-tools/${ID}`]: () =>
        onShelf
          ? { status: 200, body: { ...TOOL, name: "Bill splitter" } }
          : { status: 404, body: { message: "This tool isn't on the shelf any more." } },
    });
    const { page, queryClient } = await openPage("/", {
      "/": () => (
        <ShelfToolVersionCard
          card={{
            id: "1",
            at: "2026-12-26T10:00:00.000Z",
            kind: "shelf-tool-version",
            roleKey: "cto",
            toolId: ID,
            toolName: "Tip splitter",
            version: 1,
          }}
        />
      ),
    });
    await until(() => expect(page.querySelector(`a[href="/tools/${ID}"]`)).not.toBeNull());
    expect(page.textContent).toContain("Bill splitter");
    expect(page.textContent).toContain("In use");

    onShelf = false;
    await act(() => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }));
    await until(() => expect(page.querySelector("a")).toBeNull());
    expect(page.textContent).toContain("Tip splitter");
    expect(page.textContent).not.toContain("In use");
  });
});

describe("the shelf", () => {
  it("shows a tile per tool and the way to the removed ones, read again on a change", async () => {
    let tools = [TOOL];
    stubService({
      "GET /api/shelf-tools": () => ({ status: 200, body: { tools, removedCount: 2 } }),
    });
    const { page, queryClient } = await openPage("/", { "/": shelf });

    await until(() => expect(page.querySelector(`a[href="/tools/${ID}"]`)).not.toBeNull());
    expect(page.textContent).toContain("Removed tools (2)");

    tools = [];
    await act(() => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }));
    await until(() => expect(page.textContent).toContain("No tools yet"));
  });
});
