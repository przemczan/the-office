import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { IssueLink, Project, SavedDropReason, Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectQueries } from "../../api/projects.ts";
import {
  type addDropReason,
  type dropTask,
  dropReasonQueries,
  taskQueries,
} from "../../api/work.ts";
import { buttonNamed, until } from "../page.fixtures.tsx";
import { ToastProvider } from "../toasts.tsx";
import { dropReasonOf, dropReasonWords, NO_DROP_REASON } from "./drop-reason-field.tsx";
import { DropTaskDialog } from "./drop-task-dialog.tsx";

// jsdom has no layout, so the select's list, placed by its size, never resizes.
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const api = vi.hoisted(() => ({
  dropTask: vi.fn<typeof dropTask>(),
  addDropReason: vi.fn<typeof addDropReason>(),
}));
vi.mock("../../api/work.ts", async (original) => ({
  ...(await original<typeof import("../../api/work.ts")>()),
  dropTask: api.dropTask,
  addDropReason: api.addDropReason,
}));

const TASK = {
  id: "7a1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  title: "Login fails after a reset",
  projectId: "the-office",
  state: "backlog",
} as Task;
const OTHER = {
  id: "1b2c3d4e-5f60-4718-9a0b-c1d2e3f4a5b6",
  title: "Password reset leaves an old session",
  projectId: "the-office",
  state: "done",
} as Task;
const PROJECT = {
  id: "the-office",
  name: "the-office",
  issueSettings: { closeOnDrop: true },
  ciFailureSettings: { createTasks: false, autoMode: false },
} as unknown as Project;
const ISSUE = { number: 7 } as IssueLink;
const OUT_OF_SCOPE: SavedDropReason = {
  id: "0f1e2d3c-4b5a-4968-8776-655443322110",
  words: "Out of scope",
  addedAt: "2026-11-01T09:00:00.000Z",
  lastUsedAt: "2026-11-27T09:00:00.000Z",
};
const TOO_COSTLY: SavedDropReason = {
  id: "aa1e2d3c-4b5a-4968-8776-655443322111",
  words: "Too costly for now",
  addedAt: "2026-11-02T09:00:00.000Z",
  lastUsedAt: null,
};

let root: Root | undefined;
let queryClient: QueryClient;

function open(issue: IssueLink | null = null, saved: SavedDropReason[] = []): void {
  queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(taskQueries.list().queryKey, [TASK, OTHER]);
  queryClient.setQueryData(projectQueries.list().queryKey, [PROJECT]);
  queryClient.setQueryData(projectQueries.issueLink(TASK.id).queryKey, issue);
  queryClient.setQueryData(dropReasonQueries.list().queryKey, saved);
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <DropTaskDialog task={TASK} onClose={() => undefined} />
        </ToastProvider>
      </QueryClientProvider>,
    );
  });
}

function radio(name: string): HTMLInputElement {
  const label = [...document.body.querySelectorAll(".radio-list-item")].find(
    (item) => item.querySelector(".radio-list-label")?.textContent === name,
  );
  const input = label?.querySelector("input");
  if (!input) throw new Error(`There is no reason ${name}.`);
  return input;
}

function dropButton(): HTMLButtonElement {
  return buttonNamed(document.body, "Drop the Task") ?? fail("There is no Drop the Task.");
}

function shownText(): string {
  return document.body.textContent ?? "";
}

function fail(message: string): never {
  throw new Error(message);
}

/** The text field named `label`, by its aria-label or its visible label. */
function fieldNamed(label: string): HTMLInputElement | null {
  const labelled = document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (labelled) return labelled;
  const visible = [...document.body.querySelectorAll("label")].find(
    (each) => each.textContent === label,
  );
  const input = visible && document.getElementById(visible.htmlFor);
  return input instanceof HTMLInputElement ? input : null;
}

function typeInto(label: string, text: string): void {
  const input = fieldNamed(label);
  if (!input) throw new Error(`There is no field ${label}.`);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(label: string): void {
  act(() => (buttonNamed(document.body, label) ?? fail(`There is no button ${label}.`)).click());
}

/** Picks a saved reason from the select's list, by its words. */
function pickSaved(words: string): void {
  const box = document.body.querySelector<HTMLInputElement>('input[aria-label="Saved reason"]');
  act(() => box?.click());
  const option = [...document.body.querySelectorAll('[role="option"]')].find((each) =>
    each.textContent.includes(words),
  );
  if (!(option instanceof HTMLElement)) throw new Error(`There is no saved reason ${words}.`);
  act(() => option.click());
}

describe("Drop's reason", () => {
  beforeEach(() => api.dropTask.mockResolvedValue({ ...TASK, state: "dropped" }));

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    vi.clearAllMocks();
    document.body.replaceChildren();
  });

  it("starts on None, and drops with no reason", async () => {
    open();
    expect(radio("None").checked).toBe(true);

    await act(async () => dropButton().click());

    await until(() => expect(api.dropTask).toHaveBeenCalledWith(TASK.id, undefined));
  });

  it("offers None, Reason, Custom reason and Duplicate of a Task, none to clear", () => {
    open();

    const names = [...document.body.querySelectorAll(".radio-list-label")].map(
      (label) => label.textContent,
    );
    expect(names).toEqual(["None", "Reason", "Custom reason", "Duplicate of a Task"]);
    act(() => radio("Custom reason").click());
    act(() => radio("Custom reason").click());
    expect(radio("Custom reason").checked).toBe(true);
  });

  it("waits for a saved reason to be picked, then sends its words with the last used shown", async () => {
    open(null, [OUT_OF_SCOPE, TOO_COSTLY]);
    expect(document.body.textContent).toContain("2 saved");

    act(() => radio("Reason").click());
    expect(dropButton().title).toBe("Pick a saved reason first");
    const box = document.body.querySelector<HTMLInputElement>('input[aria-label="Saved reason"]');
    act(() => box?.click());
    expect(document.body.textContent).toContain("Not used yet");
    expect(document.body.textContent).toMatch(/Last used \d+ \w+/);
    act(() => box?.blur());
    pickSaved("Too costly for now");
    expect(dropButton().disabled).toBe(false);
    await act(async () => dropButton().click());

    await until(() =>
      expect(api.dropTask).toHaveBeenCalledWith(TASK.id, {
        kind: "other",
        text: "Too costly for now",
      }),
    );
  });

  it("opens New reason at once while nothing is saved, and Drop waits for it", () => {
    open();

    act(() => radio("Reason").click());

    expect(document.body.textContent).toContain("None saved yet");
    expect(fieldNamed("New reason")).not.toBeNull();
    expect(dropButton().title).toBe("Add or cancel the new reason first");
  });

  it("saves a new reason at Add and picks it", async () => {
    api.addDropReason.mockResolvedValue(OUT_OF_SCOPE);
    open();
    act(() => radio("Reason").click());

    typeInto("New reason", " Out of scope ");
    await act(async () => buttonNamed(document.body, "Add")?.click());

    await until(() => expect(api.addDropReason).toHaveBeenCalledWith("Out of scope"));
    await until(() =>
      expect(document.body.textContent).toContain("“Out of scope” saved and picked."),
    );
    expect(fieldNamed("New reason")).toBeNull();
    expect(dropButton().disabled).toBe(false);
  });

  it("picks the saved reason whose words match ignoring case, adding nothing", () => {
    open(null, [OUT_OF_SCOPE]);
    act(() => radio("Reason").click());
    press("Add a reason");

    typeInto("New reason", "out of SCOPE");
    press("Add");

    expect(api.addDropReason).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("“Out of scope” is saved already, so it's picked.");
    expect(dropButton().disabled).toBe(false);
  });

  it("refuses to add to a full list, keeping the words", () => {
    const full = Array.from({ length: 100 }, (_, index) => ({
      ...OUT_OF_SCOPE,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      words: `Reason ${index}`,
    }));
    open(null, full);
    act(() => radio("Reason").click());
    press("Add a reason");

    typeInto("New reason", "One more");
    press("Add");

    expect(api.addDropReason).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(
      "The list holds 100 reasons: remove one in Settings › Drop reasons first.",
    );
    expect(fieldNamed("New reason")?.value).toBe("One more");
  });

  it("closes New reason with Cancel, keeping what was picked", () => {
    open(null, [OUT_OF_SCOPE]);
    act(() => radio("Reason").click());
    pickSaved("Out of scope");
    press("Add a reason");
    expect(dropButton().title).toBe("Add or cancel the new reason first");

    press("Cancel");

    expect(fieldNamed("New reason")).toBeNull();
    expect(dropButton().disabled).toBe(false);
  });

  it("sends a custom reason's words, waiting while they are empty", async () => {
    open();
    act(() => radio("Custom reason").click());
    expect(dropButton().title).toBe("Write the reason first");
    expect(document.body.textContent).toContain("For this Task alone: it isn't saved.");

    typeInto("Custom reason", " Asked for by one customer ");
    await act(async () => dropButton().click());

    await until(() =>
      expect(api.dropTask).toHaveBeenCalledWith(TASK.id, {
        kind: "other",
        text: "Asked for by one customer",
      }),
    );
  });

  it("waits for the Task a Duplicate duplicates, saying so on hover", () => {
    open();

    act(() => radio("Duplicate of a Task").click());

    expect(dropButton().disabled).toBe(true);
    expect(dropButton().title).toBe("Pick the Task it duplicates");
    expect(document.body.querySelector('[role="combobox"]')).not.toBeNull();
  });

  it("says the GitHub issue closes as the reason picked says", () => {
    open(ISSUE);
    expect(shownText()).toContain("GitHub issue #7 will be closed, as the-office closes issues");

    act(() => radio("Custom reason").click());
    expect(shownText()).toContain("GitHub issue #7 will be closed with this reason, as the-office");

    act(() => radio("Duplicate of a Task").click());
    expect(shownText()).toContain("GitHub issue #7 will be closed as a duplicate, as the-office");
  });
});

describe("dropReasonOf", () => {
  it("sends none, or the reason once it has what it needs", () => {
    expect(dropReasonOf(NO_DROP_REASON)).toEqual({});
    expect(dropReasonOf({ ...NO_DROP_REASON, kind: "custom", text: "  " })).toEqual({
      missing: "Write the reason first",
    });
    expect(dropReasonOf({ ...NO_DROP_REASON, kind: "custom", text: " Too old " })).toEqual({
      reason: { kind: "other", text: "Too old" },
    });
    expect(dropReasonOf({ ...NO_DROP_REASON, kind: "saved" })).toEqual({
      missing: "Pick a saved reason first",
    });
    expect(
      dropReasonOf({
        ...NO_DROP_REASON,
        kind: "saved",
        savedId: "a",
        savedWords: "Out of scope",
        adding: true,
      }),
    ).toEqual({ missing: "Add or cancel the new reason first" });
    expect(
      dropReasonOf({ ...NO_DROP_REASON, kind: "saved", savedId: "a", savedWords: "Out of scope" }),
    ).toEqual({ reason: { kind: "other", text: "Out of scope" } });
    expect(dropReasonOf({ ...NO_DROP_REASON, kind: "duplicate" })).toEqual({
      missing: "Pick the Task it duplicates",
    });
    expect(dropReasonOf({ ...NO_DROP_REASON, kind: "duplicate", taskId: OTHER.id })).toEqual({
      reason: { kind: "duplicate", taskId: OTHER.id },
    });
  });
});

describe("dropReasonWords", () => {
  it("reads words as written and the old kinds as they were", () => {
    expect(dropReasonWords({ kind: "other", text: "out of scope" }, undefined)).toBe(
      "out of scope",
    );
    expect(dropReasonWords({ kind: "wont-fix" }, undefined)).toBe("Won't fix");
    expect(dropReasonWords({ kind: "cant-reproduce" }, undefined)).toBe("Can't reproduce");
  });
});
