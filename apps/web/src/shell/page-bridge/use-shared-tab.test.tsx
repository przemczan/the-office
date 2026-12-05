import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SharedTab } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SHARED_TAB_STORAGE_KEY, sharedTabQueries } from "../../api/page-bridge.ts";
import { useTabIsSharedWith, useThisTabsShare } from "./use-shared-tab.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SHARED = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const NOT_SHARED = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const ANOTHER_TABS_SHARE = "11111111-2222-4333-8444-555555555555";

const anotherTabsShare: SharedTab = {
  id: ANOTHER_TABS_SHARE,
  thread: { id: SHARED, kind: "chat", title: "Reading the page", path: "/now?chat=planner" },
  access: "read",
  startedAt: "2026-12-05T10:00:00.000Z",
  route: "/work",
  pageTitle: null,
  state: "open",
};

let page: HTMLElement;
let unmount: () => void;

function Probe({ threadId }: { readonly threadId: string }): ReactNode {
  const marked = useTabIsSharedWith(threadId);
  const ownShare = useThisTabsShare();
  return <output data-marked={marked} data-own-share={ownShare?.id ?? "none"} />;
}

function probe(threadId: string): HTMLOutputElement {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(sharedTabQueries.list().queryKey, { sharedTabs: [anotherTabsShare] });
  const root = createRoot(page);
  unmount = () => act(() => root.unmount());
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe threadId={threadId} />
      </QueryClientProvider>,
    ),
  );
  const output = page.querySelector("output");
  if (!output) throw new Error("No output.");
  return output;
}

beforeEach(() => {
  sessionStorage.removeItem(SHARED_TAB_STORAGE_KEY);
  page = document.createElement("div");
  document.body.append(page);
});

afterEach(() => {
  unmount();
  page.remove();
});

describe("useTabIsSharedWith", () => {
  it("marks a Thread a share held by another tab is with, while this tab holds none", () => {
    const output = probe(SHARED);
    expect(output.dataset["marked"]).toBe("true");
    expect(output.dataset["ownShare"]).toBe("none");
  });

  it("leaves a Thread no share is with unmarked", () => {
    expect(probe(NOT_SHARED).dataset["marked"]).toBe("false");
  });
});
