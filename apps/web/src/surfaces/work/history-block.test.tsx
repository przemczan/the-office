import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { History } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HistoryBlock, HistoryList } from "./history-block.tsx";
import { historyEntryWords, historySummary } from "./history-words.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK_ID = "00000000-0000-4000-8000-000000000041";

const HISTORY: History = [
  {
    kind: "state-change",
    at: "2026-11-20T09:00:00.000Z",
    from: null,
    to: "backlog",
    by: "the user Ann Lee",
  },
  {
    kind: "state-change",
    at: "2026-11-20T10:00:00.000Z",
    from: "ready",
    to: "planning",
    by: "the user Ann Lee",
  },
  {
    kind: "edit",
    at: "2026-11-20T11:00:00.000Z",
    field: "definition-of-done",
    by: "the person in the Role planner",
  },
];

function render(node: React.ReactNode): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const page = document.createElement("div");
  document.body.append(page);
  act(() =>
    createRoot(page).render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>),
  );
  return page;
}

const autoModeEntry = (autoMode: boolean | null) =>
  historyEntryWords({
    kind: "auto-mode",
    at: "2026-11-21T10:00:00.000Z",
    autoMode,
    by: "the user Ann Lee",
  });

const autoModeMerge = (subject: string | null, overrodePullRequest: boolean) =>
  historyEntryWords({
    kind: "auto-mode-action",
    at: "2026-11-21T10:00:00.000Z",
    action: "merged",
    into: "main",
    remote: "origin",
    commit: "1a2b3c4d5e6f7a8b",
    subject,
    overrodePullRequest,
  });

describe("a record's History", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("words a merge Publish made in Auto mode, with the commit and what it took the place of", () => {
    expect(autoModeMerge("Rename a device", true)).toBe(
      "Merged into main on origin as one commit 1a2b3c4d, by Auto mode (the Project publishes by pull request)",
    );
    expect(autoModeMerge(null, false)).toBe(
      "Merged into main on origin, which is now at 1a2b3c4d, by Auto mode",
    );
  });

  it("words a creation, a move and an edit, with who made each", () => {
    expect(HISTORY.map(historyEntryWords)).toEqual([
      "Created in Backlog by the user Ann Lee",
      "Moved from Ready to Planning by the user Ann Lee",
      "Definition of Done edited by the person in the Role planner",
    ]);
  });

  it("words a Decision routed in Auto mode with who it was put to, passed on to and who answered", () => {
    const entry = {
      kind: "decision" as const,
      at: "2026-11-21T10:00:00.000Z",
      decisionId: "6f1c2f0e-8d57-4d52-9a55-0d4a5f6c9d11",
      topicWords: "design and architecture",
      putTo: "Michael",
      passedOn: [
        {
          name: "Michael",
          at: "2026-11-21T10:05:00.000Z",
          criticalWords: "an irreversible action",
        },
      ],
      answered: { at: "2026-11-21T10:30:00.000Z", by: "the user Ann Lee" },
    };
    expect(historyEntryWords(entry)).toBe(
      "Decision about design and architecture put to Michael in Auto mode, passed on by Michael to you as critical, an irreversible action, answered by the user Ann Lee",
    );
    expect(historyEntryWords({ ...entry, putTo: null, passedOn: [], answered: null })).toBe(
      "Decision about design and architecture waited on you in Auto mode",
    );
  });

  it("words a Gate's Decision with its question and choice, and one closed unanswered", () => {
    const entry = {
      kind: "decision" as const,
      at: "2026-11-21T10:00:00.000Z",
      decisionId: "6f1c2f0e-8d57-4d52-9a55-0d4a5f6c9d11",
      topicWords: "review and quality",
      putTo: "Michael (CTO)",
      passedOn: [],
      answered: { at: "2026-11-21T10:30:00.000Z", by: "the person in the Role cto" },
      question: 'At the Gate "Review": continue, or send the work back?',
      choice: 'Send back to "Implement": Fix the tests',
    };
    expect(historyEntryWords(entry)).toBe(
      'Decision about review and quality put to Michael (CTO) in Auto mode, answered by the person in the Role cto (At the Gate "Review": continue, or send the work back?): chose Send back to "Implement": Fix the tests',
    );
    expect(
      historyEntryWords({
        ...entry,
        answered: null,
        choice: null,
        closedAt: "2026-11-21T11:00:00.000Z",
      }),
    ).toContain("closed unanswered, as the Task went on without it");
  });

  it("words an Attachment's removal with its name and who removed it", () => {
    expect(
      historyEntryWords({
        kind: "attachment-removal",
        at: "2026-11-21T10:00:00.000Z",
        name: "notes.md",
        by: "the user Ann Lee",
      }),
    ).toBe("Attachment “notes.md” removed by the user Ann Lee");
  });

  it("words an Auto mode change: on, off, or following the Initiative", () => {
    expect(autoModeEntry(true)).toBe("Auto mode turned on by the user Ann Lee");
    expect(autoModeEntry(false)).toBe("Auto mode turned off by the user Ann Lee");
    expect(autoModeEntry(null)).toBe("Auto mode follows the Initiative by the user Ann Lee");
  });

  it("folds to how many changes there are and when the last was", () => {
    expect(historySummary([])).toBe("Nothing yet");
    expect(historySummary(HISTORY, new Date("2026-11-24T12:00:00.000Z"))).toMatch(
      /^3 changes · last 20 Nov, \d\d:00$/,
    );
  });

  it("lists each line with its time, oldest first", () => {
    const page = render(<HistoryList history={HISTORY} />);

    const lines = [...page.querySelectorAll("li")];
    expect(lines).toHaveLength(3);
    expect(lines[1]?.textContent).toMatch(/^Moved from Ready to Planning by the user Ann Lee · /);
    expect(lines[1]?.querySelector("time")?.dateTime).toBe("2026-11-20T10:00:00.000Z");
  });

  it("says when nothing has changed yet", () => {
    const page = render(<HistoryList history={[]} />);

    expect(page.textContent).toBe("Nothing has changed yet.");
  });

  it("reads a Task's History from its route", async () => {
    const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(HISTORY)));
    vi.stubGlobal("fetch", fetched);

    const page = render(<HistoryBlock record={{ kind: "task", id: TASK_ID }} />);
    // The answer is read and parsed over a few ticks, more of them on a busy machine.
    await act(() => vi.waitFor(() => expect(page.textContent).toContain("3 changes")));

    expect(String(fetched.mock.calls[0]?.[0])).toBe(`/api/tasks/${TASK_ID}/history`);
    expect(page.querySelector("section")?.getAttribute("aria-label")).toBe("History");
  });
});
