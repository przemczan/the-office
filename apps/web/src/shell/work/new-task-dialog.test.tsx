import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type {
  Attachment,
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  Project,
  Task,
} from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectQueries } from "../../api/projects.ts";
import {
  type addFile,
  type addFilesSpaceLinks,
  type createTask,
  taskQueries,
} from "../../api/work.ts";
import { paste, screenshot } from "../attachments/pasted-files.fixtures.ts";
import { buttonNamed, shownText, typed, until } from "../page.fixtures.tsx";
import { ToastProvider } from "../toasts.tsx";
import { NewTaskDialog } from "./new-task-dialog.tsx";
import { BUG_DESCRIPTION_OUTLINE } from "./work-words.ts";

const api = vi.hoisted(() => ({
  createTask: vi.fn<typeof createTask>(),
  addFile: vi.fn<typeof addFile>(),
  addFilesSpaceLinks: vi.fn<typeof addFilesSpaceLinks>(),
}));
vi.mock("../../api/work.ts", async (original) => ({
  ...(await original<typeof import("../../api/work.ts")>()),
  createTask: api.createTask,
  addFile: api.addFile,
  addFilesSpaceLinks: api.addFilesSpaceLinks,
}));

// jsdom has no ResizeObserver; Find a Project's list only needs it to exist.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const PROJECT = { id: "api-service", name: "API service", mark: { label: "AP", colour: "teal" } };
const TASK = {
  id: "7a1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  title: "Fix the login",
  state: "backlog",
};

const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const NOTES: FilesSpaceEntry = {
  id: "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02",
  filesSpaceId: DESIGN,
  name: "notes.md",
  path: "notes.md",
  kind: "file",
  size: 2400,
  modifiedAt: null,
  changeTag: null,
  mediaType: "text/markdown",
  text: true,
  nameProblems: [],
  itemCount: null,
};
const DESIGN_DOCS: FilesSpace = {
  id: DESIGN,
  name: "Design docs",
  storage: { kind: "local-disk", folder: null },
  credentials: {},
  unreachable: null,
  lastAnsweredAt: null,
  copy: null,
  lastCopy: null,
  projectSpaces: [],
  addedAt: "2026-12-01T09:00:00.000Z",
};
const ROOT_PAGE: FilesSpaceFolderPage = {
  folder: {
    ...NOTES,
    id: "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b00",
    name: "",
    path: "",
    kind: "folder",
  },
  ancestors: [],
  entries: [NOTES],
  next: null,
};

/** The service as the Files space picker reads it: one Files space holding notes.md. */
function filesSpaceAnswers(input: RequestInfo | URL): Promise<Response> {
  const path = String(input);
  if (path === "/api/files-spaces") return Promise.resolve(Response.json([DESIGN_DOCS]));
  if (path === `/api/files-spaces/${DESIGN}/folders/root`) {
    return Promise.resolve(Response.json(ROOT_PAGE));
  }
  return Promise.resolve(Response.json([]));
}

let root: Root | undefined;

/** Fifty Projects, the first `PROJECT`, the 37th Lantern. */
const FIFTY_PROJECTS = [
  PROJECT,
  ...Array.from({ length: 49 }, (_, index) => {
    const number = index + 2;
    return number === 37
      ? { id: "lantern", name: "Lantern", mark: { label: "LA", colour: "violet" } }
      : { id: `p${number}`, name: `Project ${number}`, mark: { label: "PR", colour: "gray" } };
  }),
];

async function openNewTask(projects: readonly object[] = [PROJECT]): Promise<void> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(projectQueries.list().queryKey, projects as Project[]);
  queryClient.setQueryData(taskQueries.list().queryKey, [] as Task[]);
  const rootRoute = createRootRoute({
    component: () => <NewTaskDialog projectId={PROJECT.id} onClose={() => undefined} />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/tasks/$taskId",
        component: () => null,
      }),
    ]),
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
}

function chipNames(): string[] {
  return [...document.querySelectorAll(".pending-attachments .attachment-open")].map(shownText);
}

/** The link mark on a held pick, which tells a Files space link from a copy. */
function heldLinkMark(): Element | null {
  return document.querySelector(
    '.pending-attachments [aria-label="A link to a file in a Files space"]',
  );
}

/** As a browser sends a press that starts and ends on the window's dimmed backdrop. */
function pressOutside(): void {
  const backdrop = document.body.querySelector(".dialog-backdrop");
  if (!backdrop) throw new Error("There is no window open.");
  for (const type of ["pointerdown", "pointerup", "click"]) {
    act(() => backdrop.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })));
  }
}

async function addTheTask(): Promise<void> {
  await act(async () => buttonNamed(document.body, "Add the Task")?.click());
}

describe("New Task", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json([])));
    api.createTask.mockResolvedValue(TASK as Task);
    api.addFile.mockImplementation((_owner, file) =>
      Promise.resolve({ name: file.name } as Attachment),
    );
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    document.body.replaceChildren();
  });

  it("lists a pasted image and attaches it, in order, once the Task is added", async () => {
    await openNewTask();
    typed(document.body, "Title", TASK.title);
    expect(paste(document.body, [screenshot("first.png")])).toBe(true);
    paste(document.body, [screenshot("second.png")]);
    expect(chipNames()).toEqual(["first.png", "second.png"]);

    await addTheTask();

    await until(() => expect(api.addFile).toHaveBeenCalledTimes(2));
    expect(api.createTask).toHaveBeenCalledOnce();
    expect(api.addFile.mock.calls.map(([owner, file]) => [owner, file.name])).toEqual([
      [{ kind: "task", taskId: TASK.id }, "first.png"],
      [{ kind: "task", taskId: TASK.id }, "second.png"],
    ]);
  });

  it("tries again only the Attachments left, never adding the Task twice", async () => {
    await openNewTask();
    typed(document.body, "Title", TASK.title);
    paste(document.body, [screenshot("first.png")]);
    paste(document.body, [screenshot("second.png")]);
    api.addFile
      .mockResolvedValueOnce({ name: "first.png" } as Attachment)
      .mockRejectedValueOnce(new Error("The disk is full."));

    await addTheTask();

    await until(() =>
      expect(shownText(document.body)).toContain("The Task is added, but not every Attachment yet"),
    );
    expect(chipNames()).toEqual(["second.png"]);

    await addTheTask();

    await until(() => expect(api.addFile).toHaveBeenCalledTimes(3));
    expect(api.createTask).toHaveBeenCalledOnce();
    expect(api.addFile.mock.calls[2]?.[1].name).toBe("second.png");
  });

  it("holds a Files space pick until the Task is added, then attaches it as a link", async () => {
    vi.stubGlobal("fetch", filesSpaceAnswers);
    api.addFilesSpaceLinks.mockResolvedValue([{ name: "notes.md" } as Attachment]);
    await openNewTask();
    typed(document.body, "Title", TASK.title);

    act(() => buttonNamed(document.body, "Add")?.click());
    act(() => buttonNamed(document.body, "From a Files space")?.click());
    await until(() => expect(buttonNamed(document.body, "Pick notes.md")).toBeDefined());
    act(() => buttonNamed(document.body, "Pick notes.md")?.click());
    act(() => buttonNamed(document.body, "Attach 1 link")?.click());

    await until(() => expect(chipNames()).toEqual(["notes.md"]));
    expect(heldLinkMark()).not.toBeNull();
    expect(api.addFilesSpaceLinks).not.toHaveBeenCalled();
    expect(shownText(document.body)).not.toContain("1 link attached");

    await addTheTask();

    await until(() => expect(api.addFilesSpaceLinks).toHaveBeenCalledOnce());
    expect(api.addFilesSpaceLinks).toHaveBeenCalledWith({ kind: "task", taskId: TASK.id }, [
      { filesSpaceId: DESIGN, entryId: NOTES.id },
    ]);
    await until(() => expect(chipNames()).toEqual([]));
    expect(shownText(document.body)).not.toContain("not every Attachment yet");
  });

  it("takes a link the Task has already as attached, as when a lost answer is tried again", async () => {
    vi.stubGlobal("fetch", filesSpaceAnswers);
    api.addFilesSpaceLinks.mockResolvedValue([]);
    await openNewTask();
    typed(document.body, "Title", TASK.title);
    act(() => buttonNamed(document.body, "Add")?.click());
    act(() => buttonNamed(document.body, "From a Files space")?.click());
    await until(() => expect(buttonNamed(document.body, "Pick notes.md")).toBeDefined());
    act(() => buttonNamed(document.body, "Pick notes.md")?.click());
    act(() => buttonNamed(document.body, "Attach 1 link")?.click());
    await until(() => expect(chipNames()).toEqual(["notes.md"]));

    await addTheTask();

    await until(() => expect(api.addFilesSpaceLinks).toHaveBeenCalledOnce());
    await until(() => expect(chipNames()).toEqual([]));
    expect(shownText(document.body)).not.toContain("not every Attachment yet");
    expect(shownText(document.body)).not.toContain("wasn't attached");
  });

  it("leaves a paste of text to the field, attaching nothing", async () => {
    await openNewTask();
    const title = document.body.querySelector("input");
    if (!title) throw new Error("There is no Title field.");

    expect(paste(title, [screenshot()], "Fix the login")).toBe(false);

    expect(chipNames()).toEqual([]);
  });

  it("asks before a press outside closes it with a title typed", async () => {
    await openNewTask();
    typed(document.body, "Title", TASK.title);

    pressOutside();

    expect(shownText(document.body)).toContain(
      "Close without saving? What you entered here will be lost.",
    );
    expect(buttonNamed(document.body, "Close without saving")).toBeDefined();
  });

  it("fills the Bug outline into an empty Description, and empties it again while untouched", async () => {
    await openNewTask();

    chooseKind("Bug");
    expect(description().value).toBe(BUG_DESCRIPTION_OUTLINE);
    // The Kind's tabs carry inline styles jsdom can't clone, so the text is read as it is.
    expect(document.body.textContent).toContain("Choosing Bug filled in this outline");

    chooseKind("Chore");
    expect(description().value).toBe("");
  });

  it("keeps a Description with words whatever the Kind, and sends the Kind", async () => {
    await openNewTask();
    typed(document.body, "Title", TASK.title);
    typedDescription("It fails after a reset.");

    chooseKind("Bug");
    expect(description().value).toBe("It fails after a reset.");
    const add = [...document.body.querySelectorAll("button")].find((button) =>
      button.textContent.includes("Add the Task"),
    );
    await act(async () => add?.click());

    await until(() => expect(api.createTask).toHaveBeenCalledOnce());
    expect(api.createTask.mock.calls[0]?.[0]).toMatchObject({ kind: "bug" });
  });

  it("lists Attachments last, below Project and Tags", async () => {
    await openNewTask();

    const form = document.body.querySelector("form");
    const fields = [...(form?.children ?? [])].map((field) => shownText(field));
    expect(fields.at(-1)).toMatch(/^Attachments/);
    expect(fields.findIndex((field) => field.startsWith("Project"))).toBeLessThan(
      fields.length - 1,
    );
    expect(fields.findIndex((field) => field.startsWith("Tags"))).toBeLessThan(fields.length - 1);
  });

  it("adds the Task in the Project found by search among many", async () => {
    await openNewTask(FIFTY_PROJECTS);
    typed(document.body, "Title", TASK.title);
    const box = document.body.querySelector<HTMLInputElement>('input[aria-label="Find a Project"]');
    if (!box) throw new Error("There is no Find a Project box.");

    act(() => {
      box.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(box, "lant");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await addTheTask();

    await until(() => expect(api.createTask).toHaveBeenCalledOnce());
    expect(api.createTask.mock.calls[0]?.[0]).toMatchObject({ projectId: "lantern" });
  });

  it("starts in its Project, one press away among many", async () => {
    await openNewTask(FIFTY_PROJECTS);

    const checked = document.body.querySelector<HTMLInputElement>("input[type=radio]:checked");
    expect(checked?.value).toBe(PROJECT.id);
  });

  it("counts a changed Kind as unsaved input", async () => {
    await openNewTask();
    chooseKind("Chore");

    pressOutside();

    expect(document.body.textContent).toContain("Close without saving?");
  });
});

function kindTab(name: string): HTMLButtonElement | undefined {
  return [
    ...document.body.querySelectorAll<HTMLButtonElement>(
      '[role="group"][aria-label="Kind"] button',
    ),
  ].find((button) => button.textContent === name);
}

function chooseKind(name: string): void {
  act(() => kindTab(name)?.click());
}

function description(): HTMLTextAreaElement {
  const field = document.body.querySelector("textarea");
  if (!field) throw new Error("There is no Description field.");
  return field;
}

function typedDescription(text: string): void {
  const field = description();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
