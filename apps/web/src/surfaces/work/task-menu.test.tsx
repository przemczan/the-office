import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../shell/toasts.tsx";
import type { RecordAction } from "./record-actions.tsx";
import { TaskMenu } from "./task-menu.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK = {
  id: "6f1e2d3c-4b5a-4c7d-8e9f-0a1b2c3d4e5f",
  title: "Login fails after a password reset",
  projectId: "the-office",
  priority: "normal",
  state: "backlog",
  kind: "bug",
  blockedBy: [],
} as unknown as Task;

let root: Root | undefined;

async function openedMenu(props: {
  onReorder?: () => void;
  reorderLabel?: string;
  moveToTop?: () => (() => void) | undefined;
  goTo?: readonly RecordAction[];
}): Promise<void> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <TaskMenu task={TASK} {...props} /> }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  act(() => document.querySelector<HTMLElement>('button[aria-label^="More for"]')?.click());
}

function item(label: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>(".sheet-action")].find(
    (each) => each.textContent === label,
  );
}

describe("a Task's More menu on a phone", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json([])));
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("is a sheet titled with the Task, with no menu role", async () => {
    await openedMenu({});

    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe(TASK.title);
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it("offers no Reorder unless it is given a way to start it", async () => {
    await openedMenu({});

    expect(item("Reorder Backlog")).toBeUndefined();
  });

  it("starts Reorder from its item", async () => {
    const onReorder = vi.fn<() => void>();
    await openedMenu({ onReorder, reorderLabel: "Reorder Backlog" });

    act(() => item("Reorder Backlog")?.click());

    expect(onReorder).toHaveBeenCalledOnce();
  });

  it("offers Move to top only where the card isn't first already", async () => {
    await openedMenu({ moveToTop: () => undefined });
    expect(item("Move to top")).toBeUndefined();
    act(() => root?.unmount());
    document.body.replaceChildren();

    const toTop = vi.fn<() => void>();
    await openedMenu({ moveToTop: () => toTop });
    act(() => item("Move to top")?.click());

    expect(toTop).toHaveBeenCalledOnce();
  });

  it("starts with a Go to heading and its places, as the head draws none on a phone", async () => {
    const onSelect = vi.fn<() => void>();
    const browseFiles: RecordAction = {
      key: "browse-files",
      label: "Browse files",
      icon: "folder-tree",
      zone: "go-to",
      onSelect,
    };
    await openedMenu({ goTo: [browseFiles] });

    const sheet = document.querySelector('[role="dialog"]')?.textContent ?? "";
    expect(sheet.indexOf("Go to")).toBeGreaterThanOrEqual(0);
    expect(sheet.indexOf("Go to")).toBeLessThan(sheet.indexOf("Browse files"));
    expect(item("Browse files")).not.toBeUndefined();
    act(() => item("Browse files")?.click());
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("has no Go to heading without places to go to", async () => {
    await openedMenu({});

    expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain("Go to");
  });
});
