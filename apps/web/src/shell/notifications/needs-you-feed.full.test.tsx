import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { Initiative, NeedsYouItem, Now, Project, Thread } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decisionQueries, threadQueries } from "../../api/conversations.ts";
import { nowQueries } from "../../api/notifications.ts";
import { roleQueries } from "../../api/people.ts";
import { projectQueries } from "../../api/projects.ts";
import { initiativeQueries } from "../../api/work.ts";
import {
  aDecision,
  DECISION_ID,
  FORMAT,
  INITIATIVE_ID,
  PLANNER,
  PLANNING_THREAD,
} from "../conversation/decision-card.fixtures.tsx";
import { DecisionDraftsProvider } from "../conversation/decision-drafts.tsx";
import { PROJECT_FILTER_STORAGE_KEY } from "../project-filter/project-filter-store.ts";
import { ToastProvider } from "../toasts.tsx";
import { signIn } from "../user.fixtures.ts";
import { NeedsYouFeed } from "./needs-you-feed.tsx";
import { useNeedsYou } from "./use-needs-you.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const INITIATIVE = {
  id: INITIATIVE_ID,
  name: "Usage exports",
  projectIds: ["billing", "search"],
} as Initiative;

const PROJECTS = [
  {
    id: "billing",
    name: "Billing",
    icon: { light: null, dark: null },
    mark: { label: "BI", colour: "teal" },
  },
  {
    id: "search",
    name: "Search",
    icon: { light: null, dark: null },
    mark: { label: "SE", colour: "amber" },
  },
  {
    id: "admin",
    name: "Admin",
    icon: { light: null, dark: null },
    mark: { label: "AD", colour: "violet" },
  },
] as unknown as Project[];

const ON_THE_INITIATIVE: NeedsYouItem = {
  kind: "initiative-decision",
  decisionId: DECISION_ID,
  initiativeId: INITIATIVE_ID,
  threadId: PLANNING_THREAD,
  projectIds: ["billing", "search"],
  waitingSince: "2026-11-10T14:02:00.000Z",
};

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  localStorage.removeItem(PROJECT_FILTER_STORAGE_KEY);
  window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
});

function Feed(): ReactNode {
  const needsYou = useNeedsYou();
  return needsYou ? <NeedsYouFeed needsYou={needsYou} /> : null;
}

async function shown(needsYou: readonly NeedsYouItem[]): Promise<HTMLElement> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  signIn(queryClient);
  queryClient.setQueryData(roleQueries.list().queryKey, [PLANNER]);
  queryClient.setQueryData(projectQueries.list().queryKey, PROJECTS);
  queryClient.setQueryData(nowQueries.now().queryKey, { needsYou } as unknown as Now);
  queryClient.setQueryData(initiativeQueries.one(INITIATIVE_ID).queryKey, INITIATIVE);
  queryClient.setQueryData(decisionQueries.open().queryKey, [
    aDecision({ threadId: PLANNING_THREAD, taskId: null, questions: [FORMAT] }),
  ]);
  queryClient.setQueryData(threadQueries.one(PLANNING_THREAD).queryKey, {
    id: PLANNING_THREAD,
    home: { kind: "initiative", initiativeId: INITIATIVE_ID },
    roleKey: "planner",
    state: "waiting",
    stageThread: false,
    stageContextLimits: null,
  } as Thread);
  const router = createRouter({
    routeTree: createRootRoute({ component: Feed }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <DecisionDraftsProvider>
            <RouterProvider router={router} />
          </DecisionDraftsProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  return page;
}

const TOOL_VERSION: NeedsYouItem = {
  kind: "tool-version",
  tool: {
    id: "3f1c9a52-7f0a-4c55-9d1f-2b6e8a4c0d11",
    name: "Release radar",
    icon: "radar",
    colour: "blue",
    state: "on",
  },
  version: 8,
  asksFor: ["read-ideas"],
  asksForSites: [],
  waitsFor: [],
  waitingSince: "2026-12-24T09:00:00.000Z",
};

describe("a Decision on no Task in Needs you", () => {
  it("is headed by the Initiative's name, linking to its Thread at the card, with its Projects", async () => {
    const page = await shown([ON_THE_INITIATIVE]);

    const item = page.querySelector("[aria-label='Decision on Usage exports']");
    expect(item).not.toBeNull();
    const title = item?.querySelector<HTMLAnchorElement>("a.needs-you-title");
    expect(title?.textContent).toBe("Usage exports");
    expect(title?.getAttribute("href")).toBe(
      `/work/initiatives/${INITIATIVE_ID}?initiativeThread=${PLANNING_THREAD}&decision=${DECISION_ID}`,
    );
    expect(
      [...(item?.querySelectorAll(".needs-you-heading .project-chip") ?? [])].map(
        (chip) => chip.textContent,
      ),
    ).toEqual(["BIBilling", "SESearch"]);
    expect(item?.querySelectorAll("[role='radiogroup']")).toHaveLength(1);
  });

  it("shows while the Project filter shows any of the Initiative's Projects", async () => {
    localStorage.setItem(PROJECT_FILTER_STORAGE_KEY, JSON.stringify(["search"]));
    const page = await shown([ON_THE_INITIATIVE]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
    });

    expect(page.querySelector("[aria-label='Decision on Usage exports']")).not.toBeNull();
  });

  it("is left out while the filter shows none of them, counted in other Projects", async () => {
    localStorage.setItem(PROJECT_FILTER_STORAGE_KEY, JSON.stringify(["admin"]));
    const page = await shown([ON_THE_INITIATIVE]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
    });

    expect(page.querySelector("[aria-label='Decision on Usage exports']")).toBeNull();
    expect(page.textContent).toContain("Nothing needs you in these Projects.");
  });
});

describe("a Tool version in Needs you", () => {
  it("shows with its tool's mark, when it was made, what it asks for and Review", async () => {
    const page = await shown([TOOL_VERSION]);

    const card = page.querySelector(
      "[aria-label='Version 8 of the tool Release radar waits for you']",
    );
    expect(card?.querySelector(".tool-mark")?.getAttribute("data-colour")).toBe("blue");
    expect(card?.querySelector("time")?.dateTime).toBe(TOOL_VERSION.waitingSince);
    expect(card?.textContent).toContain("It asks for your Ideas.");
    const review = card?.querySelector("a");
    expect(review?.textContent).toBe("Review");
    expect(review?.getAttribute("href")).toBe(
      "/tools/3f1c9a52-7f0a-4c55-9d1f-2b6e8a4c0d11?review=8",
    );
  });

  it("shows whatever the Project filter, as a tool is in no Project", async () => {
    localStorage.setItem(PROJECT_FILTER_STORAGE_KEY, JSON.stringify(["admin"]));
    const page = await shown([TOOL_VERSION, ON_THE_INITIATIVE]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
    });

    expect(
      [...page.querySelectorAll("article")].map((card) => card.getAttribute("aria-label")),
    ).toEqual(["Version 8 of the tool Release radar waits for you"]);
  });
});

const TOOL_REQUEST: Extract<NeedsYouItem, { kind: "tool-request" }> = {
  kind: "tool-request",
  requestId: "0b2d3c4e-5f60-4a71-8b92-c3d4e5f60718",
  tool: {
    id: "7a1c2a3b-4d5e-4f60-8a71-9b2c3d4e5f60",
    name: "Advisory watch",
    icon: "radar",
    colour: "blue",
  },
  content: {
    record: "task",
    title: "Update OpenSSL",
    description: "See <b>CVE-1</b>.",
    projectId: "billing",
    priority: "high",
    kind: "chore",
    tags: ["security"],
  },
  waitingSince: "2026-12-24T09:00:00.000Z",
};

describe("what a tool's question brings, in Needs you", () => {
  it("shows the question whole, for the user to allow or decline", async () => {
    const page = await shown([
      {
        ...TOOL_REQUEST,
        content: {
          record: "question",
          person: { roleKey: "cto", name: "Andy" },
          question: "Is <b>this</b> urgent?",
          material: "A log.",
        },
      },
    ]);
    const card = page.querySelector(
      "[aria-label='The tool Advisory watch asks to put a question to Andy']",
    );
    expect(card?.querySelector('[aria-label="The tool\'s words"]')?.textContent).toBe(
      "Is <b>this</b> urgent?MaterialA log.",
    );
    expect(
      [...(card?.querySelectorAll("button") ?? [])].map((each) => each.firstChild?.textContent),
    ).toEqual(["Ask Andy", "Don't ask"]);
  });

  it("shows a drop whole, its answer that allows it in red", async () => {
    const page = await shown([
      {
        ...TOOL_REQUEST,
        content: {
          record: "drop",
          of: "task",
          id: "7c1f2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f",
          title: "Update OpenSSL",
          projectId: "billing",
        },
      },
    ]);
    const card = page.querySelector("[aria-label='The tool Advisory watch asks to drop a Task']");
    expect(card?.querySelector("dl")?.textContent).toContain("Update OpenSSL");
    expect(card?.querySelector("dl")?.textContent).toContain("Billing");
    expect(
      [...(card?.querySelectorAll("button") ?? [])].map((each) => each.firstChild?.textContent),
    ).toEqual(["Drop it", "Don't drop it"]);
  });

  it("names the tool and the person of a Thread where something waits", async () => {
    const page = await shown([
      {
        kind: "tool-thread-decision",
        decisionId: "1b2d3c4e-5f60-4a71-8b92-c3d4e5f60718",
        threadId: "2b2d3c4e-5f60-4a71-8b92-c3d4e5f60718",
        roleKey: "cto",
        tool: { id: TOOL_REQUEST.tool.id, name: "Morning report" },
        waitingSince: "2026-12-24T09:00:00.000Z",
      },
    ]);
    expect(page.querySelector("article")?.getAttribute("aria-label")).toMatch(
      /^In a Thread the tool Morning report started with /,
    );
  });
});

describe("what a tool asks to create, in Needs you", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the whole Task as it would be made, its words as plain text", async () => {
    const page = await shown([TOOL_REQUEST]);

    const card = page.querySelector("[aria-label='The tool Advisory watch asks to create a Task']");
    expect(card?.querySelector("dl")?.textContent).toBe(
      "ProjectBIBillingKindChorePriorityHighTagssecurityComes toBacklog",
    );
    expect(card?.querySelector('[aria-label="The tool\'s words"]')?.textContent).toBe(
      "Update OpenSSLSee <b>CVE-1</b>.",
    );
    expect(card?.textContent).toContain("A request nobody answers ends after 7 days.");
    expect(
      [...(card?.querySelectorAll("button") ?? [])].map((each) => each.firstChild?.textContent),
    ).toEqual(["Create the Task", "Don't create it"]);
  });

  it("sends the answer once, and says why nothing was made", async () => {
    const sent: { readonly path: string; readonly body: unknown }[] = [];
    vi.stubGlobal("fetch", async (path: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.error();
      sent.push({ path: String(path), body: JSON.parse(String(init.body)) });
      return Response.json({ refusal: { code: "alarm", message: "The fire alarm is on." } });
    });
    const page = await shown([TOOL_REQUEST]);
    const create = page.querySelector<HTMLButtonElement>("article button");

    await act(async () => create?.click());
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain("The Task wasn't created. The fire alarm is on."),
    );
    await act(async () => create?.click());

    expect(sent).toHaveLength(1);
    expect(sent[0]?.path).toMatch(
      /shelf-tools\/7a1c2a3b-4d5e-4f60-8a71-9b2c3d4e5f60\/creates\/0b2d3c4e-5f60-4a71-8b92-c3d4e5f60718\/answer$/,
    );
    expect(sent[0]?.body).toEqual({ create: true });
  });
});
