import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type {
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceSearchHit,
  Project,
  Task,
} from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decisionQueries } from "../../api/conversations.ts";
import { filesSpaceQueries } from "../../api/files.ts";
import { projectQueries } from "../../api/projects.ts";
import { ideaQueries, initiativeQueries, taskQueries } from "../../api/work.ts";
import { PartEditor } from "./part-editor.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const MENTIONED_TASK: Task = {
  id: "00000000-0000-4000-8000-000000000002",
  title: "Sign-in keeps the page",
  description: "",
  projectId: "firmware",
  priority: "normal",
  tags: [],
  state: "backlog",
  plan: "",
  pausedBy: null,
  engineStandIns: [],
  resumesAt: null,
  autoMode: false,
  ownAutoMode: null,
  autoModeFrom: "none",
  initiativePlanningThreadId: null,
  markedPlanned: false,
  hasPlanningThread: false,
  planConfirmed: false,
  filesToChange: [],
  estimatedTokens: null,
  definitionOfDone: [],
  definitionOfDoneConfirmed: false,
  commitMessage: "Commit message",
  commitMessageWritten: false,
  commitMessagePublishedAt: null,
  pipelineId: "full",
  proposedPipeline: null,
  blockedBy: [],
  originIdeaId: null,
  engineOverride: null,
  initiativeEngineOverride: null,
  peopleEngineSettings: [],
  initiativeId: null,
  madeFor: null,
  resolvesTaskId: null,
  targetBranch: null,
  publishBranch: null,
  routineRun: null,
  fromTry: null,
  projectMoves: [],
  createdBy: { kind: "user", user: null },
  createdAt: "2026-10-28T10:00:00.000Z",
  archivedAt: null,
  endedAt: null,
  pullRequestEnd: null,
  kind: "feature",
  causedBy: null,
  foundInVersion: null,
  foundWhileWorkingOn: null,
  dropReason: null,
};

const FILES_SPACE_ID = "2b9c0f43-8f0a-4d5e-9b7a-3c1e5f6a7b8c";
const DESIGN_DOCS = { id: FILES_SPACE_ID, name: "Design docs" } as FilesSpace;

function aHit(id: string, name: string, path: string): FilesSpaceSearchHit {
  const entry: FilesSpaceEntry = {
    id,
    filesSpaceId: FILES_SPACE_ID,
    name,
    path,
    kind: "file",
    size: 10,
    modifiedAt: null,
    changeTag: null,
    mediaType: "text/markdown",
    text: true,
    nameProblems: [],
    itemCount: null,
  };
  return { filesSpaceName: "Design docs", entry };
}

const ARCHIVED_PLAN = aHit(
  "00000000-0000-4000-8000-000000000010",
  "sign-plan.md",
  "Archive/sign-plan.md",
);
const PROJECT_PLAN = aHit(
  "00000000-0000-4000-8000-000000000011",
  "sign-in.md",
  "Projects/firmware/sign-in.md",
);
const FIRMWARE = {
  id: "firmware",
  projectSpace: {
    filesSpaceId: FILES_SPACE_ID,
    filesSpaceName: "Design docs",
    folderId: "00000000-0000-4000-8000-000000000012",
    path: "Projects/firmware",
    state: "there",
  },
} as Project;

/** The Files spaces The Office has, and what searching them for a name finds. */
interface FilesSeen {
  readonly filesSpaces: readonly FilesSpace[];
  readonly found?: Readonly<Record<string, readonly FilesSpaceSearchHit[]>>;
  readonly projectIds?: readonly string[];
}

let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.unstubAllGlobals();
});

function editorWith(
  onSave: (text: string) => void,
  { filesSpaces, found = {}, projectIds }: FilesSeen = { filesSpaces: [] },
): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(taskQueries.list().queryKey, [MENTIONED_TASK]);
  queryClient.setQueryData(taskQueries.archived().queryKey, []);
  queryClient.setQueryData(initiativeQueries.list().queryKey, []);
  queryClient.setQueryData(decisionQueries.open().queryKey, []);
  queryClient.setQueryData(ideaQueries.list().queryKey, []);
  queryClient.setQueryData(filesSpaceQueries.list().queryKey, [...filesSpaces]);
  queryClient.setQueryData(projectQueries.list().queryKey, [FIRMWARE]);
  for (const [name, hits] of Object.entries(found)) {
    queryClient.setQueryData(filesSpaceQueries.search(name).queryKey, [...hits]);
  }
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <PartEditor
          label="Description"
          hint="What you want."
          initial=""
          mentions
          projectIds={projectIds}
          saving={false}
          onSave={onSave}
          onCancel={() => undefined}
        />
      </QueryClientProvider>,
    ),
  );
  unmount = () => {
    act(() => root.unmount());
    page.remove();
  };
  return page;
}

function field(page: HTMLElement): HTMLTextAreaElement {
  const found = page.querySelector("textarea");
  if (!found) throw new Error("The editor has no field.");
  return found;
}

function type(page: HTMLElement, text: string): void {
  const box = field(page);
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(box, text);
    box.setSelectionRange(text.length, text.length);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    // A browser tells the page the caret moved; without it React's next `select` reads it as new.
    document.dispatchEvent(new Event("selectionchange"));
  });
}

function press(page: HTMLElement, key: string): void {
  act(() => {
    field(page).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

function options(page: HTMLElement): string[] {
  return [...page.querySelectorAll('[role="option"]')].map(({ textContent }) => textContent);
}

describe("a part editor with mentions", () => {
  it("offers the records matching what follows @, and saves the one picked as a link", () => {
    const onSave = vi.fn<(text: string) => void>();
    const page = editorWith(onSave);

    type(page, "Like @sign");
    expect(options(page)).toEqual(["Sign-in keeps the pageTask"]);

    press(page, "Enter");
    expect(field(page).value).toBe("Like @Sign-in keeps the page ");
    expect(options(page)).toEqual([]);

    type(page, "Like @Sign-in keeps the page here.");
    act(() => page.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());

    expect(onSave).toHaveBeenCalledWith(
      `Like [@Sign-in keeps the page](/tasks/${MENTIONED_TASK.id}) here.`,
    );
  });

  it("closes only the picker on Escape", () => {
    const page = editorWith(() => undefined);
    const heardOutside = vi.fn<(event: Event) => void>();
    document.addEventListener("keydown", heardOutside);

    type(page, "@");
    expect(options(page)).toHaveLength(1);
    press(page, "Escape");

    expect(options(page)).toEqual([]);
    expect(heardOutside).not.toHaveBeenCalled();
    document.removeEventListener("keydown", heardOutside);
  });
});

describe("a part editor mentioning files", () => {
  it("offers the files whose names match under Files, the work's Project space first", () => {
    const page = editorWith(() => undefined, {
      filesSpaces: [DESIGN_DOCS],
      found: { sign: [ARCHIVED_PLAN, PROJECT_PLAN] },
      projectIds: ["firmware"],
    });

    type(page, "Like @sign");

    expect(page.querySelector(".mention-picker-title")?.textContent).toBe(
      "Mention a record or file",
    );
    const group = page.querySelector('[role="listbox"] [role="group"]');
    const heading = group?.querySelector(':scope > [role="presentation"]');
    expect(heading?.textContent).toBe("Files");
    expect(group?.getAttribute("aria-labelledby")).toBe(heading?.id);
    expect(options(page)).toEqual([
      "Sign-in keeps the pageTask",
      "sign-in.mdDesign docs › Projects › firmware",
      "sign-plan.mdDesign docs › Archive",
    ]);
  });

  it("puts @<name> in the text, and saves it as a link to the file's page", () => {
    const onSave = vi.fn<(text: string) => void>();
    const page = editorWith(onSave, {
      filesSpaces: [DESIGN_DOCS],
      found: { sign: [ARCHIVED_PLAN] },
    });

    type(page, "Like @sign");
    press(page, "ArrowDown");
    press(page, "Enter");
    expect(field(page).value).toBe("Like @sign-plan.md ");

    act(() => page.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());

    expect(onSave).toHaveBeenCalledWith(
      `Like [@sign-plan.md](/files-spaces/${FILES_SPACE_ID}/files/${ARCHIVED_PLAN.entry.id}) `,
    );
  });

  it("leaves the group out while The Office has no Files space", () => {
    const page = editorWith(() => undefined, {
      filesSpaces: [],
      found: { sign: [ARCHIVED_PLAN] },
    });

    type(page, "Like @sign");

    expect(options(page)).toEqual(["Sign-in keeps the pageTask"]);
    expect(page.querySelector('[role="group"]')).toBeNull();
  });

  it("reads on, rather than saying nothing matches, while the first files found are read", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    const page = editorWith(() => undefined, { filesSpaces: [DESIGN_DOCS] });

    type(page, "Like @plan");

    expect(page.querySelector('[role="status"]')?.textContent).toBe(
      "Reading The Office's records…",
    );
  });
});
