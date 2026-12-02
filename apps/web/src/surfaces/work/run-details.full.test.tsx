import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { Attachment, Stage, StageRun, TaskStage, Thread } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { threadQueries } from "../../api/conversations.ts";
import { ThreadEventsContext } from "../../api/event-stream-provider.tsx";
import { roleQueries } from "../../api/people.ts";
import { attachmentQueries } from "../../api/work.ts";
import {
  aProcess,
  TestService,
  TestThreadEvents,
  THREAD_ID,
} from "../../shell/sub-agents-and-processes/sub-agents-and-processes.fixtures.ts";
import { NO_TOKENS } from "../../shell/token-words.ts";
import { RunDetails } from "./run-details.tsx";
import type { RunTab } from "./stage-history-words.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so the tooltip, placed by its size, never resizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const TASK_ID = "00000000-0000-4000-8000-000000000001";
const gate: Stage = { kind: "gate", key: "look", name: "UI acceptance", optional: false };

function aRun(fields: Pick<StageRun, "id" | "number" | "startedAt" | "endedAt">): StageRun {
  return {
    waitingSince: null,
    threadId: null,
    session: null,
    engine: null,
    engineSwitches: [],
    tokens: NO_TOKENS,
    context: null,
    carriedFailure: null,
    route: null,
    choice: null,
    sentBack: null,
    restart: null,
    restarted: null,
    startedOver: null,
    earlierStart: false,
    commandRuns: [],
    gateAction: null,
    outcome: {
      status: "done",
      summary: "The Task reached the Gate and waited for the user.",
      skipped: false,
      definitionOfDoneMet: null,
      pullRequestUrl: null,
      publishResult: null,
      handoverNote: null,
    },
    ...fields,
  };
}

const firstRun: StageRun = {
  ...aRun({
    id: "00000000-0000-4000-8000-00000000000a",
    number: 1,
    startedAt: "2026-11-04T10:00:00.000Z",
    endedAt: "2026-11-04T11:00:00.000Z",
  }),
  gateAction: { kind: "continue" },
};
const secondRun = aRun({
  id: "00000000-0000-4000-8000-00000000000b",
  number: 2,
  startedAt: "2026-11-04T11:20:00.000Z",
  endedAt: "2026-11-04T11:20:00.100Z",
});
const gateStage: TaskStage = {
  stage: gate,
  state: "waiting-on-you",
  tokens: NO_TOKENS,
  wentBack: null,
  runs: [firstRun, secondRun],
};

function anAttachment(
  kind: Attachment["kind"],
  name: string,
  addedAt: string,
  mediaType: string,
): Attachment {
  return {
    kind,
    id: crypto.randomUUID(),
    owner: { kind: "task", taskId: TASK_ID },
    name,
    addedBy: { kind: "person", roleKey: "developer" },
    addedAt,
    mediaType,
    size: 1024,
    text: kind === "document",
  } as Attachment;
}

function showRun(run: StageRun, attachments: readonly Attachment[]): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(
    attachmentQueries.of({ kind: "task", taskId: TASK_ID }).queryKey,
    attachments as Attachment[],
  );
  const page = document.createElement("div");
  act(() =>
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <RunDetails
          taskId={TASK_ID}
          stages={[gateStage]}
          taskStage={gateStage}
          run={run}
          tab="summary"
          roles={[]}
          names={(key) => key}
          now={new Date("2026-11-04T13:00:00.000Z")}
          onTab={() => undefined}
          onReadSummary={() => undefined}
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    ),
  );
  return page;
}

function shownIn(page: HTMLElement): HTMLElement | null {
  return page.querySelector('[aria-label="Attachments"]');
}

function thumbnail(page: HTMLElement, name: string): Element | null {
  return page.querySelector(`[aria-label="View ${name}"]`);
}

describe("a Gate's run", () => {
  const attachments = [
    anAttachment("image", "first.png", "2026-11-04T10:30:00.000Z", "image/png"),
    anAttachment("image", "second.png", "2026-11-04T11:30:00.000Z", "image/png"),
    anAttachment("document", "notes.md", "2026-11-04T11:40:00.000Z", "text/markdown"),
  ];

  it("shows the Attachments of that run alone, each of the Gate's runs its own", () => {
    const first = showRun(firstRun, attachments);
    expect(thumbnail(first, "first.png")).not.toBeNull();
    expect(thumbnail(first, "second.png")).toBeNull();
    expect(shownIn(first)?.textContent).not.toContain("notes.md");

    const second = showRun(secondRun, attachments);
    expect(thumbnail(second, "first.png")).toBeNull();
    expect(thumbnail(second, "second.png")).not.toBeNull();
    expect(shownIn(second)?.textContent).toContain("notes.md");
  });

  it("shows no Attachments heading for a run that has none", () => {
    expect(shownIn(showRun(secondRun, attachments.slice(0, 1)))).toBeNull();
  });
});

const head = (page: HTMLElement): HTMLElement | null => page.querySelector(".run-details-head");

describe("a run's head", () => {
  afterEach(() => document.body.replaceChildren());

  it("names the model and the engine its session ran on", () => {
    const page = showRun(
      {
        ...secondRun,
        engine: {
          engineId: "work",
          engineName: "Work",
          model: "claude-opus-5-5",
          standInFor: null,
        },
      },
      [],
    );
    expect(head(page)?.textContent).toContain(" · Opus 5.5 on Work");
    expect(head(page)?.textContent).not.toContain("Stand-in");
  });

  it("badges a run on a Stand-in Engine, with why on hover", () => {
    const reason = "Work's 5-hour window would be passed; Personal had room.";
    const page = showRun(
      {
        ...secondRun,
        engine: {
          engineId: "personal",
          engineName: "Personal",
          model: "claude-opus-5-5",
          standInFor: { engineId: "work", engineName: "Work", reason },
        },
      },
      [],
    );
    expect(head(page)?.textContent).toContain(" · Opus 5.5 on Personal");
    const badge = [...(head(page)?.querySelectorAll(".tooltip-trigger") ?? [])].find(
      ({ textContent }) => textContent === "Stand-in for Work",
    );
    expect(badge).toBeDefined();
    act(() => {
      badge?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(reason);
  });

  it("names no engine for a run whose session never opened", () => {
    const page = showRun(secondRun, []);
    expect(head(page)?.textContent).not.toContain("Opus");
  });
});

describe("a run's command log", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const condition = {
    purpose: "condition",
    commandLine: "npm run lint",
    outcome: "passed",
    durationMs: 1200,
    condition: { to: null },
  } as const;

  it("shows the log of the commands the run ran", () => {
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const page = showRun({ ...secondRun, commandRuns: [condition] }, []);
    expect(page.querySelector(".command-log")?.textContent).toContain("npm run lint");
  });
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("a running Script Stage's command log", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const tests: Stage = {
    kind: "script",
    key: "tests",
    name: "Tests",
    optional: false,
    command: "test",
  };
  const scriptStage: TaskStage = {
    stage: tests,
    state: "running",
    tokens: NO_TOKENS,
    wentBack: null,
    runs: [],
  };
  const running: StageRun = {
    ...secondRun,
    endedAt: null,
    outcome: null,
  };
  const ended: StageRun = {
    ...running,
    endedAt: "2026-11-04T11:21:00.000Z",
    outcome: secondRun.outcome,
    commandRuns: [
      { purpose: "command", commandLine: "npm test", outcome: "passed", durationMs: 1200 },
    ],
  };

  function showScriptRuns(): (run: StageRun) => Promise<void> {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    });
    queryClient.setQueryData(attachmentQueries.of({ kind: "task", taskId: TASK_ID }).queryKey, []);
    const page = document.createElement("div");
    document.body.append(page);
    const root = createRoot(page);
    return async (run) => {
      await act(async () => {
        root.render(
          <QueryClientProvider client={queryClient}>
            <RunDetails
              taskId={TASK_ID}
              stages={[scriptStage]}
              taskStage={scriptStage}
              run={run}
              tab="summary"
              roles={[]}
              names={(key) => key}
              now={new Date("2026-11-04T13:00:00.000Z")}
              onTab={() => undefined}
              onReadSummary={() => undefined}
              onClose={() => undefined}
            />
          </QueryClientProvider>,
        );
      });
      // The saved outputs are read after the render.
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    };
  }

  it("streams what the commands print with Follow, then shows each command's saved output once it ended", async () => {
    vi.stubGlobal("fetch", (url: string) =>
      Promise.resolve(
        url.includes("/live-output")
          ? json({
              text: "[The Office] Running npm test\nPASS one\n",
              nextOffset: 38,
              running: true,
            })
          : json({ outputs: ["PASS one\nPASS two"] }),
      ),
    );
    const show = showScriptRuns();

    await show(running);

    const streaming = document.querySelector(".command-log.is-streaming");
    expect(streaming?.textContent).toContain("Streaming");
    expect(streaming?.textContent).toContain("PASS one");
    expect(streaming?.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");

    await show(ended);

    const saved = document.querySelector(".command-log");
    expect(saved?.classList.contains("is-streaming")).toBe(false);
    expect(saved?.textContent).toContain("npm test");
    expect(saved?.textContent).toContain("PASS two");
    expect(saved?.textContent).not.toContain("Streaming");
  });

  it("says nothing is written yet while the log is empty", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(json({ text: "", nextOffset: 0, running: true })));

    await showScriptRuns()(running);

    expect(document.querySelector(".command-log.is-streaming")?.textContent).toContain(
      "Nothing written yet.",
    );
  });
});

describe("a run that went on on a Stand-in Engine", () => {
  it("says each switch on a line of its own, the run's engine being the last stand-in", () => {
    const resetsAt = "2026-11-04T14:00:00.000Z";
    const switchOf = (
      from: string,
      to: string,
      at: string,
      chosenBy: { userId: string; name: string } | null = null,
    ) => ({
      fromEngineId: from.toLowerCase(),
      fromEngineName: from,
      toEngineId: to.toLowerCase(),
      toEngineName: to,
      windowWords: "5-hour window",
      resetsAt,
      at,
      chosenBy,
    });
    const page = showRun(
      {
        ...secondRun,
        engine: {
          engineId: "spare",
          engineName: "Spare",
          model: "claude-opus-5-5",
          standInFor: {
            engineId: "work",
            engineName: "Work",
            reason: "Work's window was used up.",
          },
        },
        engineSwitches: [
          switchOf("Work", "Personal", "2026-11-04T11:20:00.010Z"),
          switchOf("Personal", "Spare", "2026-11-04T11:20:00.050Z", {
            userId: "ann",
            name: "Ann Lee",
          }),
        ],
      },
      [],
    );

    const lines = [...page.querySelectorAll(".run-engine-switch")].map(
      ({ textContent }) => textContent,
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(
      /^ Work's 5-hour window was used up until \d\d:00, so the Stage went on on Personal$/,
    );
    expect(lines[1]).toMatch(/so the Stage went on on Spare, as the user Ann Lee chose$/);
    expect(head(page)?.textContent).toContain(" · Opus 5.5 on Spare");
  });
});

function tabNames(page: HTMLElement): string[] {
  return [...page.querySelectorAll('[role="tab"]')].map(({ textContent }) => textContent ?? "");
}

describe("an Agent run's Sub-agents and processes", () => {
  const implement = {
    kind: "agent",
    key: "implement",
    name: "Implement",
    role: "developer",
  } as Stage;
  const endedRun: StageRun = {
    ...aRun({
      id: "00000000-0000-4000-8000-00000000000c",
      number: 1,
      startedAt: "2026-11-04T10:00:00.000Z",
      endedAt: "2026-11-04T11:00:00.000Z",
    }),
    threadId: THREAD_ID,
  };
  const implementStage: TaskStage = {
    stage: implement,
    state: "done",
    tokens: NO_TOKENS,
    wentBack: null,
    runs: [endedRun],
  };
  const stageThread = {
    id: THREAD_ID,
    home: { kind: "task", taskId: TASK_ID },
    roleKey: "developer",
    title: null,
    state: "waiting",
    stageThread: true,
    stageContextLimits: null,
    consultation: null,
  } as Thread;

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  async function showAgentRun(
    tab: RunTab,
    service: TestService,
    onTab: (tab: RunTab) => void = () => undefined,
  ): Promise<HTMLElement> {
    vi.stubGlobal("fetch", service.fetch);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    });
    queryClient.setQueryData(roleQueries.list().queryKey, []);
    queryClient.setQueryData(threadQueries.one(THREAD_ID).queryKey, stageThread);
    queryClient.setQueryData(threadQueries.messages(THREAD_ID).queryKey, []);
    const rootRoute = createRootRoute();
    const taskRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/tasks/$taskId",
      component: () => (
        <RunDetails
          taskId={TASK_ID}
          stages={[implementStage]}
          taskStage={implementStage}
          run={endedRun}
          tab={tab}
          roles={[]}
          names={(key) => key}
          now={new Date("2026-11-04T13:00:00.000Z")}
          onTab={onTab}
          onReadSummary={() => undefined}
          onClose={() => undefined}
        />
      ),
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([taskRoute]),
      history: createMemoryHistory({ initialEntries: [`/tasks/${TASK_ID}`] }),
    });
    const page = document.createElement("div");
    document.body.append(page);
    await act(async () => {
      createRoot(page).render(
        <QueryClientProvider client={queryClient}>
          <ThreadEventsContext value={new TestThreadEvents()}>
            <RouterProvider router={router} />
          </ThreadEventsContext>
        </QueryClientProvider>,
      );
      await router.load();
    });
    for (let round = 0; round < 5; round += 1) {
      await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)));
    }
    return page;
  }

  it("has no third tab for a run whose Thread had none", async () => {
    const page = await showAgentRun("thread", new TestService());
    expect(tabNames(page)).toEqual(["Summary", "Thread"]);
    expect(page.querySelector(".sub-agents-and-processes-line")).toBeNull();
  });

  it("shows the view in its third tab, with the count, for a run that had any", async () => {
    const service = new TestService();
    service.list = [aProcess(), aProcess({ callId: "toolu_tests" })];
    const page = await showAgentRun("sub-agents-and-processes", service);
    expect(tabNames(page)).toEqual(["Summary", "Thread", "Sub-agents and processes 2"]);
    expect(page.querySelector(".sub-agents-and-processes")).not.toBeNull();
    expect(page.textContent).toContain("Read-only: only the Agent can stop them");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("switches to that tab from the line in the Thread tab, opening no window", async () => {
    const service = new TestService();
    service.list = [aProcess()];
    const onTab = vi.fn<(tab: RunTab) => void>();
    const page = await showAgentRun("thread", service, onTab);
    const line = page.querySelector<HTMLElement>(".sub-agents-and-processes-line");
    await act(async () => line?.click());
    expect(onTab).toHaveBeenCalledWith("sub-agents-and-processes");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("a run's ways back", () => {
  it("says who restarted a held run, from where and with what, and who started the Task over", () => {
    const page = showRun(
      {
        ...firstRun,
        restart: { stageKey: "implement", feedback: "Mind the edge case.", by: "Ann Lee" },
        startedOver: {
          by: "Ann Lee",
          at: "2026-11-04T12:00:00.000Z",
          resetTo: "main",
          keptRef: "refs/office/kept/1",
        },
      },
      [],
    );

    expect(page.textContent).toContain("Restarted from implement by Ann Lee");
    expect(page.textContent).toContain("Mind the edge case.");
    expect(page.textContent).toContain(
      "Started over by Ann Lee, branch reset to main, old head kept as refs/office/kept/1",
    );
  });

  it("shows the feedback a restart ran the run with", () => {
    const page = showRun(
      { ...secondRun, restarted: { feedback: "Try again.", by: "Ann Lee" } },
      [],
    );

    expect(page.textContent).toContain("Restarted by Ann Lee");
    expect(page.textContent).toContain("Try again.");
  });
});
