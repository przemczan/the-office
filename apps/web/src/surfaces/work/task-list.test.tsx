import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { Initiative, TaskSummary } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { INITIATIVE_ID, aTask } from "./initiative-tasks.fixtures.ts";
import { TaskList } from "./task-list.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const INITIATIVE = {
  id: INITIATIVE_ID,
  name: "Usage exports",
  planningThreadId: "8a7b6c5d-4e3f-4a1b-9c0d-1e2f3a4b5c6d",
} as Initiative;

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.replaceChildren();
});

async function show(tasks: readonly TaskSummary[]): Promise<HTMLElement> {
  const rootRoute = createRootRoute();
  const taskRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "tasks/$taskId",
    component: () => null,
  });
  const listRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => (
      <TaskList
        initiative={INITIATIVE}
        initiativeTasks={tasks}
        tasks={tasks}
        openDecisions={[]}
        initiatives={[INITIATIVE]}
        projects={undefined}
      />
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([taskRoute, listRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await router.load();
  });
  return page;
}

const titles = (page: HTMLElement): (string | null | undefined)[] =>
  [...page.querySelectorAll(".task-list-title")].map(({ textContent }) => textContent);

describe("TaskList", () => {
  it("links each row to its Task and says what it waits for", async () => {
    const first = aTask("first", { title: "Schema" });
    const second = aTask("second", { title: "API", blockedBy: ["first"] });

    const page = await show([second, first]);

    expect(page.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe(
      "Tasks in the order they can start",
    );
    expect(titles(page)).toEqual(["Schema", "API"]);
    expect([...page.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toEqual([
      "/tasks/first",
      "/tasks/second",
    ]);
    expect([...page.querySelectorAll(".task-list-waits")].map((row) => row.textContent)).toEqual([
      "Waits for nothing",
      "Waits for “Schema”",
    ]);
  });

  it("shows a planning step that the state badge doesn't say", async () => {
    const waiting = aTask("waiting", { title: "Waiting one" });

    const page = await show([waiting]);

    expect(page.querySelector(".task-list-sub")?.textContent).toContain("Waiting");
  });

  it("shows every row of a list of 5, and the first 4 of a longer one until Show more", async () => {
    const five = ["a", "b", "c", "d", "e"].map((id) => aTask(id, { title: `Task ${id}` }));
    expect(titles(await show(five))).toHaveLength(5);
    document.body.replaceChildren();

    const page = await show([...five, aTask("f", { title: "Task f" })]);
    expect(titles(page)).toHaveLength(4);
    const more = [...page.querySelectorAll("button")].find(({ textContent }) =>
      textContent?.startsWith("Show 2 more"),
    );
    expect(more).toBeDefined();

    act(() => more?.click());

    expect(titles(page)).toHaveLength(6);
    expect(page.querySelector("button")).toBeNull();
  });
});
