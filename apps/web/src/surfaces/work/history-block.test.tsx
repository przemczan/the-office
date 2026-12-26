import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { History } from "@the-office/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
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

const SPACE_ID = "00000000-0000-4000-8000-000000000051";
const FILE_ID = "00000000-0000-4000-8000-000000000052";
const FOLDER_ID = "00000000-0000-4000-8000-000000000053";

const filesSpaceChanges: History[number] = {
  kind: "files-space-changes",
  at: "2026-11-21T10:00:00.000Z",
  by: "the person in the Role developer",
  stageRunId: null,
  threadId: null,
  changes: [
    {
      change: "upload",
      filesSpaceId: SPACE_ID,
      entryId: FILE_ID,
      path: "Specs/a.md",
      toPath: null,
    },
    {
      change: "new-folder",
      filesSpaceId: SPACE_ID,
      entryId: FOLDER_ID,
      path: "Specs",
      toPath: null,
    },
    { change: "move", filesSpaceId: SPACE_ID, entryId: null, path: "a.md", toPath: "Old/a.md" },
    { change: "bin-emptied", filesSpaceId: SPACE_ID, entryId: null, path: null, toPath: null },
  ],
};

/** A file written in the Files space, at `path`, by its id when it has one. */
const write = (path: string, entryId: string | null) => ({
  change: "write" as const,
  filesSpaceId: SPACE_ID,
  entryId,
  path,
  toPath: null,
});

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

type GitOperationEntry = Extract<History[number], { kind: "git-state-operation" }>;

function gitOperation(more: Partial<GitOperationEntry>): GitOperationEntry {
  return {
    kind: "git-state-operation",
    at: "2026-11-21T10:00:00.000Z",
    operation: "release-worktree",
    outcome: "done",
    by: "Nina",
    askedBy: "the user Ann Lee",
    allowedBy: "the user Bo",
    why: "Free the disk",
    folder: "/data/worktrees/shop/task",
    branch: "office/task",
    head: "1a2b3c4d5e6f7a8b9c0d1a2b3c4d5e6f7a8b9c0d",
    paths: [],
    detail: null,
    ...more,
  };
}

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

  it("links the Shelf tool that made a record to its page", () => {
    const tool = { toolId: SPACE_ID, name: "Release radar", version: 7 };
    const by = "the tool Release radar (version 7), opened by Ann Lee";
    const at = "2026-11-21T10:00:00.000Z";
    const router = createRouter({
      routeTree: createRootRoute({
        component: () => <HistoryList history={[{ kind: "captured", at, by, tool }]} />,
      }),
      history: createMemoryHistory(),
    });
    const page = render(<RouterProvider router={router as never} />);
    return vi.waitFor(() => {
      expect(page.querySelector("li")?.textContent).toContain(`Captured by ${by}`);
      expect(page.querySelector(`a[href="/tools/${SPACE_ID}"]`)?.textContent).toBe("Release radar");
    });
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
    ).toContain("closed unanswered");
  });

  it("words a move into or out of a Roadmap, naming the Roadmap and who", () => {
    const entry = {
      kind: "roadmap" as const,
      at: "2026-11-21T10:00:00.000Z",
      roadmapId: "00000000-0000-4000-8000-000000000071",
      roadmapName: "NotHomeAlone v1",
      by: "the user Ann Lee",
    };
    expect(historyEntryWords({ ...entry, change: "added" })).toBe(
      "Added to the Roadmap NotHomeAlone v1 by the user Ann Lee",
    );
    expect(historyEntryWords({ ...entry, change: "taken-out" })).toBe(
      "Taken out of the Roadmap NotHomeAlone v1 by the user Ann Lee",
    );
    expect(historyEntryWords({ ...entry, change: "took-idea-place" })).toBe(
      "Took the Idea's place in the Roadmap NotHomeAlone v1",
    );
    expect(historyEntryWords({ ...entry, change: "left-on-shaping" })).toBe(
      "Left the Roadmap NotHomeAlone v1 as it was shaped",
    );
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

  it("words a git-state operation with who made, asked for and allowed it, and why", () => {
    expect(historyEntryWords(gitOperation({}))).toBe(
      "Worktree released by Nina, asked by the user Ann Lee, allowed by the user Bo: Free the disk",
    );
    expect(
      historyEntryWords(
        gitOperation({
          operation: "discard-task-changes",
          paths: ["a.ts", "b.ts"],
          askedBy: null,
          allowedBy: null,
        }),
      ),
    ).toBe("Uncommitted changes discarded (2 files) by Nina: Free the disk");
    expect(historyEntryWords(gitOperation({ outcome: "started" }))).toBe(
      "Worktree release by Nina, asked by the user Ann Lee, allowed by the user Bo: Free the disk — running",
    );
    expect(
      historyEntryWords(
        gitOperation({
          operation: "discard-task-changes",
          paths: ["a.ts"],
          outcome: "failed",
          detail: "fatal: index.lock exists",
          askedBy: null,
          allowedBy: null,
        }),
      ),
    ).toBe(
      "Discard of uncommitted changes (1 file) by Nina: Free the disk — failed: fatal: index.lock exists",
    );
    expect(historyEntryWords(gitOperation({ outcome: "interrupted", askedBy: null }))).toBe(
      "Worktree release by Nina, allowed by the user Bo: Free the disk — didn't finish: The Office stopped while it ran",
    );
  });

  it("folds a discard's paths past 20 under its line", () => {
    const paths = Array.from({ length: 25 }, (_, index) => `src/file-${index + 1}.ts`);
    const page = render(
      <HistoryList history={[gitOperation({ operation: "discard-task-changes", paths })]} />,
    );

    const line = page.querySelector("ol.record-history > li");
    expect(line?.textContent).toMatch(/^Uncommitted changes discarded \(25 files\) by Nina/);
    expect(line?.querySelectorAll("ul[aria-label='Paths'] > li")).toHaveLength(20);
    expect(line?.querySelector("details summary")?.textContent).toBe("and 5 more");
    expect(line?.querySelector("details")?.textContent).toContain("src/file-25.ts");
  });

  it("words Files space changes by how many files, then lists each change with its file linked", async () => {
    expect(historyEntryWords(filesSpaceChanges)).toBe(
      "the person in the Role developer changed 3 files in the Files spaces",
    );
    expect(
      historyEntryWords({ ...filesSpaceChanges, changes: filesSpaceChanges.changes.slice(3) }),
    ).toBe("the person in the Role developer changed the Files spaces");
    const rootRoute = createRootRoute({
      component: () => <HistoryList history={[filesSpaceChanges]} />,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    const page = document.createElement("div");
    document.body.append(page);
    await act(async () => {
      createRoot(page).render(<RouterProvider router={router} />);
    });

    const rows = [...page.querySelectorAll("ul[aria-label='Changes'] > li")];
    expect(rows.map((row) => row.textContent?.trim())).toEqual([
      "uploaded Specs/a.md",
      "made the folder Specs",
      "moved a.md to Old/a.md",
      "emptied the bin",
    ]);
    expect(rows[0]?.querySelector("a")?.getAttribute("href")).toBe(
      `/files-spaces/${SPACE_ID}/files/${FILE_ID}`,
    );
    expect(rows[1]?.querySelector("a")?.getAttribute("href")).toBe(
      `/files-spaces/${SPACE_ID}/folders/${FOLDER_ID}`,
    );
    expect(rows[2]?.querySelector("a")).toBeNull();
  });

  it("counts a file changed more than once as one file", () => {
    expect(
      historyEntryWords({
        ...filesSpaceChanges,
        changes: [
          write("Specs/a.md", FILE_ID),
          write("Specs/a.md", FILE_ID),
          { ...write("Specs/a.md", FILE_ID), change: "rename", toPath: "Specs/b.md" },
          write("c.md", null),
          write("c.md", null),
        ],
      }),
    ).toBe("the person in the Role developer changed 2 files in the Files spaces");
  });

  it("leaves a file deleted for good unlinked, as no page shows it", async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <HistoryList
          history={[
            {
              ...filesSpaceChanges,
              changes: [
                {
                  change: "delete-for-good",
                  filesSpaceId: SPACE_ID,
                  entryId: FILE_ID,
                  path: "Specs/a.md",
                  toPath: null,
                },
              ],
            },
          ]}
        />
      ),
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    const page = document.createElement("div");
    document.body.append(page);
    await act(async () => {
      createRoot(page).render(<RouterProvider router={router} />);
    });

    const row = page.querySelector("ul[aria-label='Changes'] > li");
    expect(row?.textContent).toContain("Specs/a.md");
    expect(row?.querySelector("a")).toBeNull();
  });

  it("shows no paths for a release", () => {
    const page = render(<HistoryList history={[gitOperation({})]} />);

    expect(page.querySelector("ul[aria-label='Paths']")).toBeNull();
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
