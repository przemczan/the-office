// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { selectionAsMarkdown } from "../markdown-copy.ts";
import { AnswerText, MarkdownText } from "../markdown-text.tsx";
import { ToastProvider } from "../toasts.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK_ID = "8c7ba0c3-5174-4244-86c6-5ffcfadbebef";

const PARTS = {
  bar: {
    part: "chart",
    kind: "bar",
    title: "Tasks done",
    labels: ["Mon", "Tue"],
    series: [{ name: "Done", values: [2, 5] }],
  },
  donut: {
    part: "chart",
    kind: "donut",
    title: "Tokens",
    labels: ["Build", "Review"],
    series: [{ name: "Tokens", values: [3, 1] }],
  },
  cards: { part: "stat-cards", cards: [{ label: "Cost", value: "$4", note: "today" }] },
  comparison: {
    part: "comparison",
    title: "Months",
    sides: ["May", "June"],
    rows: [{ label: "Done", values: ["4", "6"] }],
  },
  tasks: {
    part: "task-list",
    title: "Waiting",
    tasks: [{ id: TASK_ID, title: "Fix the sync", state: "Waiting" }],
  },
};

const block = (part: unknown): string => `\`\`\`drawn\n${JSON.stringify(part)}\n\`\`\``;

/** The answer as a message shows it, in a router and with toasts. */
async function shown(text: string, { arriving = false, usersOwn = false } = {}): Promise<Element> {
  const rootRoute = createRootRoute({
    component: () =>
      usersOwn ? <MarkdownText text={text} /> : <AnswerText text={text} arriving={arriving} />,
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  const queryClient = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  await act(async () => {
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  const view = page.querySelector(".markdown-text");
  if (view === null) throw new Error("No answer.");
  return view;
}

afterEach(() => document.body.replaceChildren());

describe("a drawn block of an answer", () => {
  it.each(Object.entries(PARTS))("draws its part among the words: %s", async (_kind, part) => {
    const view = await shown(`Before.\n\n${block(part)}\n\nAfter.`);
    expect(view.querySelectorAll(".drawn-part")).toHaveLength(1);
    expect(view.querySelector("pre")).toBeNull();
    expect(view.textContent).toMatch(/^Before\..*After\.$/s);
  });

  it("names each side of a comparison beside its value, for where the headers are hidden", async () => {
    const view = await shown(block(PARTS.comparison));
    const labels = [...view.querySelectorAll("td .data-table-stack-label")];
    expect(labels.map(({ textContent }) => textContent)).toEqual(["May", "June"]);
  });

  it("leads to a listed Task's page", async () => {
    const view = await shown(block(PARTS.tasks));
    const link = view.querySelector("a");
    expect(link?.getAttribute("href")).toBe(`/tasks/${TASK_ID}`);
    expect(link?.textContent).toContain("Fix the sync");
  });

  it("shows as being drawn only while it is the end of an answer still arriving", async () => {
    const unfinished = 'Words.\n\n```drawn\n{"part":"chart","ti';
    const arriving = await shown(unfinished, { arriving: true });
    expect(arriving.textContent).toBe("Words.\nDrawing…");
    const stopped = await shown(unfinished);
    expect(stopped.textContent).not.toContain("Drawing…");
    expect(stopped.querySelector("pre")?.textContent).toContain('{"part":"chart","ti');
  });

  it("falls back to its text when it holds the wrong part, the words around it kept", async () => {
    const wrong = { title: "Week", labels: ["Mon"], values: [1, 2] };
    const view = await shown(`Before.\n\n${block(wrong)}\n\nAfter.`, { arriving: true });
    expect(view.querySelector(".drawn-part")).toBeNull();
    expect([...view.querySelectorAll("li")].map(({ textContent }) => textContent)).toEqual([
      "title: Week",
      "labels: Mon",
      "values: 1, 2",
    ]);
    expect(view.textContent).toMatch(/^Before\..*After\.$/s);
  });

  it("stays code in a user's own message", async () => {
    const view = await shown(block(PARTS.bar), { usersOwn: true });
    expect(view.querySelector(".drawn-part")).toBeNull();
    expect(view.querySelector("pre")).not.toBeNull();
  });

  it("is copied with a selection as its words", async () => {
    const view = await shown(`Before.\n\n${block(PARTS.bar)}\n\n${block(PARTS.tasks)}\n\nAfter.`);
    const selection = document.getSelection();
    selection?.selectAllChildren(view);
    if (selection === null) throw new Error("No selection.");
    expect(selectionAsMarkdown(view, selection)?.markdown).toBe(
      [
        "Before.",
        "Tasks done:",
        "- Mon: Done 2\n- Tue: Done 5",
        "Waiting:",
        `- [Fix the sync](/tasks/${TASK_ID}): Waiting`,
        "After.",
      ].join("\n\n"),
    );
  });
});
