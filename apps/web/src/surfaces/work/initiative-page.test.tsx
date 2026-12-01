import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { Initiative } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decisionQueries } from "../../api/conversations.ts";
import { projectQueries } from "../../api/projects.ts";
import { initiativeQueries, taskQueries } from "../../api/work.ts";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import { ToastProvider } from "../../shell/toasts.tsx";
import { INITIATIVE_ID, aTask } from "./initiative-tasks.fixtures.ts";
import { InitiativePage } from "./initiative-page.tsx";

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

const INITIATIVE: Initiative = {
  id: INITIATIVE_ID,
  name: "Usage exports",
  outcome: "Usage can be exported.",
  state: "active",
  originIdeaId: null,
  projectIds: ["firmware"],
  createdBy: { kind: "user", user: null },
  createdAt: "2026-11-10T09:00:00.000Z",
  endedAt: null,
  archivedAt: null,
  pausedAt: null,
  planningThreadId: null,
  planningAutoMode: false,
  pipelines: [],
  shortName: null,
  engineOverride: null,
  branches: [],
};

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function openInitiativePage(): Promise<HTMLElement> {
  // Reads that aren't seeded stay on their way: what the test put in the cache is all that arrived.
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(initiativeQueries.one(INITIATIVE_ID).queryKey, INITIATIVE);
  queryClient.setQueryData(initiativeQueries.list().queryKey, [INITIATIVE]);
  queryClient.setQueryData(taskQueries.list().queryKey, [
    aTask("schema", { title: "Schema" }),
    aTask("api", { title: "API", blockedBy: ["schema"] }),
  ]);
  queryClient.setQueryData(taskQueries.archived().queryKey, []);
  queryClient.setQueryData(projectQueries.list().queryKey, []);
  queryClient.setQueryData(decisionQueries.open().queryKey, []);
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: "work/initiatives/$initiativeId",
    component: InitiativePage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [`/work/initiatives/${INITIATIVE_ID}`] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <PageHeadingProvider setPageHeading={() => undefined}>
            <RouterProvider router={router} />
          </PageHeadingProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  return page;
}

describe("the Initiative page's Tasks", () => {
  it("shows the Task graph, and no list, above a phone", async () => {
    const page = await openInitiativePage();

    expect(page.querySelector('[role="group"][aria-label="Task graph"]')).not.toBeNull();
    expect(page.querySelector(".task-list")).toBeNull();
  });

  it("shows the list in the graph's place on a phone", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));

    const page = await openInitiativePage();

    expect(page.querySelector('[role="group"][aria-label="Task graph"]')).toBeNull();
    expect(
      [...page.querySelectorAll(".task-list-title")].map(({ textContent }) => textContent),
    ).toEqual(["Schema", "API"]);
  });
});
