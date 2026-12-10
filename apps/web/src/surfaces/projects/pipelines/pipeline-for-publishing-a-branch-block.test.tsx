import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Pipeline, Project, ProjectPipeline } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pipelineQueries, projectPipelineQueries } from "../../../api/pipelines.ts";
import { PROJECT as SAVED } from "../overview/overview.fixtures.ts";
import { ToastProvider } from "../../../shell/toasts.tsx";
import { PipelineForPublishingABranchBlock } from "./pipeline-for-publishing-a-branch-block.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so the Pipeline picker's list, placed by its size, never resizes.
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

function pipeline(id: string, name: string, kinds: readonly string[]): Pipeline {
  return {
    id,
    name,
    description: "",
    stages: kinds.map((kind, index) => ({
      key: `${id}-${index}`,
      name: kind === "publish" ? "Publish" : `Stage ${index + 1}`,
      kind,
    })),
  } as unknown as Pipeline;
}

const PUBLISH_A_BRANCH = pipeline("publish-a-branch", "Publish a branch", [
  "agent",
  "script",
  "publish",
]);
const REVIEW_ONLY = pipeline("review-only", "Review only", ["agent", "gate"]);
const OWN = {
  ...pipeline("own", "Own publishing", ["agent", "publish"]),
  projectId: "the-office",
  copiedFrom: { name: "Publish a branch", at: "2026-11-12T10:00:00.000Z" },
  brokenBeforeUpdate: null,
} as unknown as ProjectPipeline;

const PROJECT = {
  id: "the-office",
  name: "the-office",
  defaultPipeline: "own",
  pipelineForPublishingABranch: { pipelineId: "publish-a-branch", untickedStages: [] },
} as unknown as Project;

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function block(project: Project): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(pipelineQueries.list().queryKey, [PUBLISH_A_BRANCH, REVIEW_ONLY]);
  queryClient.setQueryData(projectPipelineQueries.list(project.id).queryKey, [OWN]);
  const page = document.createElement("div");
  document.body.append(page);
  act(() =>
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <PipelineForPublishingABranchBlock project={project} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return page;
}

function labelOf(option: Element): string | undefined {
  return document.getElementById(option.getAttribute("aria-labelledby") ?? "")?.textContent;
}

function picker(page: HTMLElement): HTMLElement | null {
  return page.querySelector<HTMLElement>('[aria-label="Pipeline for publishing a branch"]');
}

function boxes(page: HTMLElement): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>('[role="checkbox"]')];
}

const ticked = (page: HTMLElement): boolean[] =>
  boxes(page).map((box) => box.getAttribute("aria-checked") === "true");

describe("the Pipeline for publishing a branch block", () => {
  it("lists a Pipeline with no Publish Stage disabled, with why", () => {
    const page = block(PROJECT);
    expect(picker(page)?.textContent).toBe("Publish a branch");
    act(() => picker(page)?.click());

    const options = [...document.querySelectorAll('[role="listbox"] [role="option"]')];
    const byName = (name: string): Element | undefined =>
      options.find((option) => labelOf(option) === name);
    expect(byName("Review only")?.getAttribute("aria-disabled")).toBe("true");
    expect(byName("Review only")?.textContent).toContain(
      "No Publish Stage: nothing would be published.",
    );
    expect(byName("Publish a branch")?.getAttribute("aria-disabled")).not.toBe("true");
    expect(byName("Own publishing")?.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("ticks every Stage but the unticked ones and keeps Publish ticked and disabled", () => {
    const page = block({
      ...PROJECT,
      pipelineForPublishingABranch: {
        pipelineId: "publish-a-branch",
        untickedStages: ["publish-a-branch-1"],
      },
    });

    expect(page.textContent).toContain("Stages ticked by default");
    expect(ticked(page)).toEqual([true, false, true]);
    expect(boxes(page)[2]?.style.cursor).toBe("not-allowed");
    expect(page.querySelector('[title="Publish always runs."]')).not.toBeNull();
  });

  it("asks for a Pipeline while none is set", () => {
    const page = block({
      ...PROJECT,
      pipelineForPublishingABranch: { pipelineId: null, untickedStages: [] },
    });

    expect(page.textContent).toContain("Choose a Pipeline for publishing a branch");
    expect(boxes(page)).toEqual([]);
  });

  it("saves a tick at once and says so", async () => {
    const fetched = vi.fn<typeof fetch>(async () =>
      Response.json({
        ...SAVED,
        name: "the-office",
        pipelineForPublishingABranch: {
          pipelineId: "publish-a-branch",
          untickedStages: ["publish-a-branch-0"],
        },
      }),
    );
    vi.stubGlobal("fetch", fetched);
    const page = block(PROJECT);

    await act(async () => {
      boxes(page)[0]?.click();
      await Promise.resolve();
    });

    const [url, request] = fetched.mock.calls[0] ?? [];
    expect(url).toBe("/api/projects/the-office/pipeline-for-publishing-a-branch");
    expect(request?.method).toBe("PUT");
    expect(request?.body).toBe(JSON.stringify({ untickedStages: ["publish-a-branch-0"] }));
    expect(document.body.textContent).toContain("Stage 1 is unticked by default now.");
  });

  it("saves another Pipeline at once and says the ticks were reset", async () => {
    const fetched = vi.fn<typeof fetch>(async () =>
      Response.json({
        ...SAVED,
        name: "the-office",
        pipelineForPublishingABranch: { pipelineId: "own", untickedStages: [] },
      }),
    );
    vi.stubGlobal("fetch", fetched);
    const page = block(PROJECT);

    act(() => picker(page)?.click());
    const own = [...document.querySelectorAll('[role="listbox"] [role="option"]')].find(
      (option) => labelOf(option) === "Own publishing",
    );
    await act(async () => {
      (own as HTMLElement | undefined)?.click();
      await Promise.resolve();
    });

    const [, request] = fetched.mock.calls[0] ?? [];
    expect(request?.body).toBe(JSON.stringify({ pipelineId: "own" }));
    expect(document.body.textContent).toContain(
      "the-office publishes a branch by Own publishing now.",
    );
    expect(page.textContent).toContain(
      "The Stages ticked by default were reset for Own publishing.",
    );
  });

  it("shows a refusal under the Stage's row", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => Response.json({ message: "Nope." }, { status: 409 })),
    );
    const page = block(PROJECT);

    await act(async () => {
      boxes(page)[1]?.click();
    });
    // Reading the refusal's body takes more turns than a fixed count of resolved promises.
    await vi.waitFor(() => expect(page.querySelector('[role="alert"]')).not.toBeNull());

    const alert = page.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Nope.");
    expect(
      boxes(page)[1]
        ?.closest(".project-setting")
        ?.contains(alert ?? null),
    ).toBe(true);
  });
});
