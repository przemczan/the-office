import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  type AnyRouter,
} from "@tanstack/react-router";
import type {
  Attachment,
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  Idea,
  Project,
  Task,
} from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectQueries } from "../../api/projects.ts";
import {
  type addFilesSpaceCopies,
  type captureIdea,
  type createTask,
  taskQueries,
} from "../../api/work.ts";
import { shownText, typed, until } from "../page.fixtures.tsx";
import { ToastProvider } from "../toasts.tsx";
import { CreateDialog } from "./create-dialog.tsx";

const api = vi.hoisted(() => ({
  createTask: vi.fn<typeof createTask>(),
  captureIdea: vi.fn<typeof captureIdea>(),
  addFilesSpaceCopies: vi.fn<typeof addFilesSpaceCopies>(),
}));
vi.mock("../../api/work.ts", async (original) => ({
  ...(await original<typeof import("../../api/work.ts")>()),
  createTask: api.createTask,
  captureIdea: api.captureIdea,
  addFilesSpaceCopies: api.addFilesSpaceCopies,
}));

// jsdom has no ResizeObserver; Find a Project's list only needs it to exist.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const API = { id: "api-service", name: "API service", mark: { label: "AP", colour: "teal" } };
const WEB = { id: "web-app", name: "Web app", mark: { label: "WE", colour: "blue" } };
const TASK = {
  id: "7a1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  title: "Fix the login",
  state: "backlog",
};
const IDEA = { id: "0b6c1d2e-3f4a-4b5c-8d6e-7f8a9b0c1d2e", title: "Fix the login" };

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

function pickNotes(): HTMLButtonElement | null {
  return document.body.querySelector("button[aria-label='Pick notes.md']");
}

let root: Root | undefined;
let router: AnyRouter | undefined;
const onClose = vi.fn<() => void>();

/** Fifty Projects: `API`, then `WEB` as the 37th. */
const FIFTY_PROJECTS = [
  API,
  ...Array.from({ length: 49 }, (_, index) =>
    index === 35
      ? WEB
      : {
          id: `p${index + 2}`,
          name: `Project ${index + 2}`,
          mark: { label: "PR", colour: "gray" },
        },
  ),
];

async function openCreate(projects: readonly object[] = [API, WEB]): Promise<void> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(projectQueries.list().queryKey, projects as Project[]);
  queryClient.setQueryData(taskQueries.list().queryKey, [] as Task[]);
  const rootRoute = createRootRoute({
    component: () => <CreateDialog projectId={API.id} onClose={onClose} />,
  });
  router = createRouter({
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
          <RouterProvider router={router as AnyRouter} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router?.load();
  });
}

/**
 * An element's words, leaving out the design system's styles. Read without cloning, as `shownText`
 * does: jsdom can't clone the chosen tab's inline background.
 */
function wordsOf(element: Element): string {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let words = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest("style") === null) words += node.textContent ?? "";
  }
  return words.trim();
}

function pageText(): string {
  return wordsOf(document.body);
}

function buttonNamed(name: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll("button")].find((button) => wordsOf(button) === name);
}

function tab(name: "Task" | "Idea"): HTMLElement {
  const found = [...document.body.querySelectorAll<HTMLElement>("[role=tab]")].find(
    (candidate) => wordsOf(candidate) === name,
  );
  if (!found) throw new Error(`There is no ${name} to choose.`);
  return found;
}

function choose(name: "Task" | "Idea"): void {
  act(() => tab(name).click());
}

function field(label: string): HTMLInputElement | HTMLTextAreaElement {
  const labelElement = [...document.body.querySelectorAll("label")].find(
    (candidate) => candidate.textContent?.replace("*", "").trim() === label,
  );
  const element = labelElement && document.getElementById(labelElement.htmlFor);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error(`There is no field labelled ${label}.`);
  }
  return element;
}

function written(label: string, text: string): void {
  const textarea = field(label);
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(textarea, text);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** The Project chosen, by the name its tile shows, or the box's when it is found by search. */
function chosenProject(): string {
  const label = document.body.querySelector("input[type=radio]:checked")?.closest("label");
  return label ? shownText(label) : (findAProject()?.value ?? "");
}

function findAProject(): HTMLInputElement | null {
  return document.body.querySelector<HTMLInputElement>('input[aria-label="Find a Project"]');
}

function foundProject(text: string): void {
  const box = findAProject();
  if (!box) throw new Error("There is no Find a Project box.");
  act(() => {
    box.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
}

/** As a browser sends a press that starts and ends on the window's dimmed backdrop. */
function pressOutside(): void {
  const backdrop = document.body.querySelector(".dialog-backdrop");
  if (!backdrop) throw new Error("There is no window open.");
  for (const type of ["pointerdown", "pointerup", "click"]) {
    act(() => backdrop.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })));
  }
}

/** The last field of the form shown, by its words. */
function lastField(): string {
  const form = document.body.querySelector("form");
  const last = form?.lastElementChild;
  return last ? wordsOf(last) : "";
}

function chooseProject(name: string): void {
  const label = [...document.body.querySelectorAll<HTMLElement>("[role=radiogroup] label")].find(
    (candidate) => shownText(candidate).includes(name),
  );
  if (!label) throw new Error(`There is no Project ${name} to choose.`);
  act(() => label.click());
}

async function press(name: string): Promise<void> {
  await act(async () => buttonNamed(name)?.click());
}

describe("Create", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json([])));
    api.createTask.mockResolvedValue(TASK as Task);
    api.captureIdea.mockResolvedValue(IDEA as Idea);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    router = undefined;
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    document.body.replaceChildren();
  });

  it("opens on Task, as New Task in the Project it starts in", async () => {
    await openCreate();

    expect(tab("Task").getAttribute("aria-selected")).toBe("true");
    expect(tab("Idea").getAttribute("aria-selected")).toBe("false");
    expect(pageText()).toContain("New Task");
    expect(buttonNamed("Add the Task")).toBeDefined();
    expect(chosenProject()).toContain(API.name);
  });

  it("keeps the title, the Description as notes and the Project when switching", async () => {
    await openCreate();
    typed(document.body, "Title", "Fix the login");
    written("Description", "It loops back to the sign-in page.");
    chooseProject(WEB.name);

    choose("Idea");

    expect(pageText()).toContain("Capture an Idea");
    expect(field("Idea").value).toBe("Fix the login");
    expect(field("Notes").value).toBe("It loops back to the sign-in page.");
    expect(chosenProject()).toContain(WEB.name);

    typed(document.body, "Idea", "Fix the login for good");
    choose("Task");

    expect(field("Title").value).toBe("Fix the login for good");
    expect(field("Description").value).toBe("It loops back to the sign-in page.");
    expect(chosenProject()).toContain(WEB.name);
  });

  it("adds the Task and opens its page when Task is chosen", async () => {
    await openCreate();
    typed(document.body, "Title", TASK.title);

    await press("Add the Task");

    await until(() => expect(router?.state.location.pathname).toBe(`/tasks/${TASK.id}`));
    expect(api.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ title: TASK.title, description: "", projectId: API.id }),
    );
    expect(api.captureIdea).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("captures the Idea when Idea is chosen, Office-wide if the user says so", async () => {
    await openCreate();
    choose("Idea");
    typed(document.body, "Idea", IDEA.title);
    written("Notes", "Seen twice this week.");
    chooseProject("Office-wide");

    await press("Capture");

    await until(() => expect(pageText()).toContain(`Idea captured: ${IDEA.title}.`));
    expect(api.captureIdea).toHaveBeenCalledWith({
      title: IDEA.title,
      notes: "Seen twice this week.",
      projectId: null,
    });
    expect(api.createTask).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("holds a copy picked from a Files space until the Idea is captured, then attaches it", async () => {
    vi.stubGlobal("fetch", filesSpaceAnswers);
    api.addFilesSpaceCopies.mockResolvedValue([{ name: "notes.md" } as Attachment]);
    await openCreate();
    choose("Idea");
    typed(document.body, "Idea", IDEA.title);

    await press("Add");
    await press("From a Files space");
    await until(() => expect(pickNotes()).not.toBeNull());
    act(() => pickNotes()?.click());
    await press("Attach copies");

    await until(() => expect(pageText()).toContain("Capture an Idea"));
    expect(document.querySelector(".pending-attachments .files-space-link-mark")).toBeNull();
    expect(api.addFilesSpaceCopies).not.toHaveBeenCalled();
    expect(pageText()).not.toContain("1 copy attached");

    await press("Capture");

    await until(() => expect(pageText()).toContain(`Idea captured: ${IDEA.title}.`));
    expect(api.addFilesSpaceCopies).toHaveBeenCalledWith({ kind: "idea", ideaId: IDEA.id }, [
      { filesSpaceId: DESIGN, entryId: NOTES.id },
    ]);
  });

  it("lists Attachments last in both forms", async () => {
    await openCreate();
    expect(lastField()).toMatch(/^Attachments/);

    choose("Idea");

    expect(lastField()).toMatch(/^Attachments/);
  });

  it("counts a Project chosen as unsaved input", async () => {
    await openCreate();
    chooseProject(WEB.name);

    pressOutside();

    expect(pageText()).toContain("Close without saving?");
  });

  it("keeps a Project found by search among many when switching", async () => {
    await openCreate(FIFTY_PROJECTS);
    expect(chosenProject()).toContain(API.name);

    foundProject("web");
    expect(chosenProject()).toBe(WEB.name);
    choose("Idea");

    expect(chosenProject()).toContain(WEB.name);
    choose("Task");
    expect(chosenProject()).toContain(WEB.name);
  });
});
