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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { archivePeriodQuery, initiativeQueries } from "../../api/work.ts";
import { InitiativesBoard } from "./initiatives-board.tsx";

vi.mock("../../api/work.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/work.ts")>()),
  useEveryTask: () => ({ data: [], error: null }),
}));
vi.mock("./use-shaper.ts", () => ({ useShaper: () => undefined }));
vi.mock("./working-mark.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./working-mark.tsx")>()),
  usePeopleWorking: () => () => [],
}));
vi.mock("../../shell/work/waiting-on-you.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shell/work/waiting-on-you.ts")>()),
  useWaitingOnYou: () => () => false,
}));
vi.mock("../../shell/project-filter/use-project-filter.ts", () => ({
  useProjectFilter: () => ({ filter: { kind: "all" }, shows: () => true }),
}));
vi.mock("./use-initiatives-filters.ts", () => ({
  useInitiativesFilters: () => ({
    filters: { waiting: undefined, query: undefined },
    change: () => undefined,
    matchesSearch: () => true,
  }),
}));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SHAPING = {
  id: "3f0c2b1a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  name: "Offline sync for the field app",
  state: "shaping",
  pausedAt: null,
  projectIds: [],
  archivedAt: null,
} as unknown as Initiative;

let root: Root | undefined;

beforeEach(() => {
  window.sessionStorage.clear();
  // jsdom has no layout, so an element can't scroll.
  Element.prototype.scrollTo = () => undefined;
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function shownBoard(phone: boolean): Promise<HTMLElement> {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(initiativeQueries.list().queryKey, [SHAPING]);
  queryClient.setQueryData(archivePeriodQuery().queryKey, { archivePeriod: 30 });
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: InitiativesBoard,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await router.load();
  });
  return page;
}

describe("the Initiatives board's column chips", () => {
  it("names each column with its count on a phone", async () => {
    const page = await shownBoard(true);

    expect(
      [...page.querySelectorAll('[role="tab"]')].map(({ textContent }) => textContent),
    ).toEqual(expect.arrayContaining([expect.stringContaining("Shaping")]));
    expect(page.querySelectorAll('[role="tab"]')).toHaveLength(3);
  });

  it("shows none above a phone", async () => {
    const page = await shownBoard(false);

    expect(page.querySelector('[role="tablist"]')).toBeNull();
    expect(page.querySelectorAll(".initiatives-board .board-column")).toHaveLength(3);
  });
});
