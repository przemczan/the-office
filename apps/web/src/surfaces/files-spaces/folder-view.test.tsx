import type {
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  FilesSpaceLinkedCounts,
  FilesSpaceLinkedFrom,
  ShelfToolFolderMarks,
} from "@the-office/contracts";
import type { AnyRouter } from "@tanstack/react-router";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FilesSpaceProgressContext,
  type FilesSpaceProgress,
} from "../../shell/files-spaces/files-space-progress-context.ts";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import {
  cantBeRead,
  deleteLinkedWords,
  deleteToolFoldersWords,
  EMPTY_FOLDER,
  FIND_BY_NAME,
  FIND_BY_NAME_NOTE,
  FIND_SCOPE,
  findEmptyWords,
  IN_ALL_FILES_SPACES,
  linkedMarkLabel,
  LISTING_LABEL,
  nameRuleWarning,
  notDeletedToast,
  projectSpaceNotDeletedWords,
  rowMoreLabel,
  SELECT_ALL,
  selectRowLabel,
  SELECTION_BAR,
  toolFolderMarkWords,
  TOOLS_FOLDER_MARK,
  toolsFolderNotDeletedWords,
} from "./files-spaces-words.ts";
import { FilesSpaceBand } from "./files-space-states.tsx";
import { FolderView } from "./folder-view.tsx";
import { OpenFilesSpaceContext } from "./open-files-space.tsx";
import { SelectModeContext } from "./select-mode.ts";
import { LISTING_SORT_STORAGE_KEY } from "./sort.ts";

// jsdom has no layout, so a popover, placed by its size, never resizes.
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const FILES_SPACE_ID = "6f3d1c2a-1b2c-4d3e-8f4a-5b6c7d8e9f00";

const FILES_SPACE: FilesSpace = {
  id: FILES_SPACE_ID,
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

let nextId = 0;

function entry(
  name: string,
  kind: "file" | "folder",
  more: Partial<FilesSpaceEntry> = {},
): FilesSpaceEntry {
  nextId += 1;
  return {
    id: `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`,
    filesSpaceId: FILES_SPACE_ID,
    name,
    path: name,
    kind,
    size: kind === "file" ? 2_400_000 : 0,
    modifiedAt: "2026-12-03T10:05:00.000Z",
    changeTag: kind === "file" ? "tag" : null,
    mediaType: kind === "file" ? "text/markdown" : null,
    text: kind === "file" ? true : null,
    nameProblems: [],
    itemCount: kind === "folder" ? 12 : null,
    ...more,
  };
}

const ROOT = entry("", "folder", { path: "" });

function folderPage(entries: FilesSpaceEntry[]): FilesSpaceFolderPage {
  return { folder: ROOT, ancestors: [], entries, next: null };
}

const PROGRESS: FilesSpaceProgress = {
  upload: vi.fn<FilesSpaceProgress["upload"]>(),
  trackTransfer: () => ({ transferId: "t", finish: () => undefined, fail: () => undefined }),
  askClash: () => Promise.resolve(null),
};

async function opened(
  entries: FilesSpaceEntry[],
  {
    selectMode = false,
    next = null,
    linked = {},
    answers = {},
    search = "",
    filesSpace = FILES_SPACE,
  }: {
    selectMode?: boolean;
    /** The Files space shown, such as one with a Project space. */
    filesSpace?: FilesSpace;
    /** The address's search, such as `?q=notes`. */
    search?: string;
    next?: string | null;
    /** The places linking each entry, by its id; none for one left out. */
    linked?: Readonly<Record<string, FilesSpaceLinkedFrom>>;
    /** More of the service's answers, such as the Delete window's count. */
    answers?: Answers;
  } = {},
): Promise<{ readonly page: HTMLElement; readonly router: AnyRouter }> {
  const filesSpacePath = `/api/files-spaces/${FILES_SPACE_ID}`;
  const folderPath = `${filesSpacePath}/folders/root`;
  const counts: FilesSpaceLinkedCounts = {
    entries: entries.map(({ id }) => ({ entryId: id, places: linked[id]?.total ?? 0 })),
    total: Object.values(linked).reduce((sum, { total }) => sum + total, 0),
  };
  stubService({
    [`GET ${filesSpacePath}/linked-counts?entries=${entries.map(({ id }) => id).join(",")}`]:
      () => ({
        status: 200,
        body: counts,
      }),
    ...Object.fromEntries(
      Object.entries(linked).map(([entryId, places]) => [
        `GET ${filesSpacePath}/entries/${entryId}/linked-from`,
        () => ({ status: 200, body: places }),
      ]),
    ),
    [`GET ${folderPath}`]: () => ({ status: 200, body: { ...folderPage(entries), next } }),
    [`GET ${folderPath}?after=${next ?? ""}`]: () => ({
      status: 500,
      body: { message: "The share didn't answer." },
    }),
    "GET /api/projects": () => ({ status: 200, body: [] }),
    ...answers,
  });
  return openPage(`/files-spaces/${FILES_SPACE_ID}${search}`, {
    "/files-spaces/$filesSpaceId": () => (
      <FilesSpaceProgressContext value={PROGRESS}>
        <OpenFilesSpaceContext value={filesSpace}>
          <SelectModeContext value={{ on: selectMode, set: () => undefined }}>
            <FolderView />
          </SelectModeContext>
        </OpenFilesSpaceContext>
      </FilesSpaceProgressContext>
    ),
  });
}

function rowNames(page: HTMLElement): string[] {
  return [...page.querySelectorAll('[data-testid="files-space-row"] .files-name')].map(
    (name) => name.textContent ?? "",
  );
}

function box(page: HTMLElement, label: string): HTMLButtonElement {
  const found = page.querySelector<HTMLButtonElement>(`[role="checkbox"][aria-label="${label}"]`);
  if (found === null) throw new Error(`There is no box ${label}.`);
  return found;
}

function selectionBar(page: HTMLElement): HTMLElement | null {
  return page.querySelector(`[role="toolbar"][aria-label="${SELECTION_BAR}"]`);
}

/** A popover open on the page, by its name. */
function popover(label: string): HTMLElement | null {
  return document.body.querySelector(`[role="dialog"][aria-label="${label}"]`);
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[role="dialog"]');
}

function deleteIn(scope: HTMLElement | null): HTMLButtonElement | undefined {
  return [...(scope?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (button) => shownText(button) === "Delete",
  );
}

/** The Files space with `folder` as the Project space of `projectName`. */
function withProjectSpace(folder: FilesSpaceEntry, projectName: string): FilesSpace {
  return {
    ...FILES_SPACE,
    projectSpaces: [{ projectId: "project-1", projectName, folderId: folder.id }],
  };
}

/** The service's answer of which folders of the Files space are the tools'. */
function marksOf({
  toolsFolder = null,
  tools,
}: {
  readonly toolsFolder?: FilesSpaceEntry | null;
  /** Each tool's folder, by the tool's name. */
  readonly tools: Readonly<Record<string, string>>;
}): Answers {
  const body: ShelfToolFolderMarks = {
    toolsFolder: toolsFolder && { filesSpaceId: FILES_SPACE_ID, folderId: toolsFolder.id },
    tools: Object.entries(tools).map(([name, folderId], at) => ({
      toolId: `00000000-0000-4000-a000-${String(at).padStart(12, "0")}`,
      name,
      filesSpaceId: FILES_SPACE_ID,
      folderId,
    })),
  };
  return { "GET /api/shelf-tools-folder/marks": () => ({ status: 200, body }) };
}

/** An item of the menu open on the page, by its text. */
function menuItemNamed(name: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
    (item) => shownText(item) === name,
  );
}

describe("a folder's listing", () => {
  afterEach(() => {
    closePage();
    localStorage.clear();
  });

  it("lists folders first, each part by name, with their size and modified time", async () => {
    const { page } = await opened([
      entry("notes.md", "file"),
      entry("Specs", "folder"),
      entry("archive", "folder", { itemCount: 1 }),
      entry("a.md", "file", { size: 12 }),
    ]);
    await until(() => expect(rowNames(page)).toEqual(["archive", "Specs", "a.md", "notes.md"]));
    expect(page.querySelector(`[role="table"]`)?.getAttribute("aria-label")).toBe(LISTING_LABEL);
    const cells = (name: string): string[] => {
      const row = [...page.querySelectorAll('[data-testid="files-space-row"]')].find(
        (candidate) => candidate.querySelector(".files-name")?.textContent === name,
      );
      return [...(row?.querySelectorAll(".files-cell.size, .files-cell.modified") ?? [])].map(
        (cell) => cell.textContent ?? "",
      );
    };
    expect(cells("archive")[0]).toBe("1 item");
    expect(cells("a.md")[0]).toBe("12 bytes");
    expect(cells("notes.md")[0]).toBe("2.4 MB");
  });

  it("picks rows by their box and Shift, shows the selection bar, and clears on Esc", async () => {
    const { page } = await opened([
      entry("a.md", "file"),
      entry("b.md", "file"),
      entry("c.md", "file"),
    ]);
    await until(() => expect(rowNames(page)).toHaveLength(3));
    expect(selectionBar(page)).toBeNull();

    act(() => box(page, selectRowLabel("a.md")).click());
    expect(selectionBar(page)?.textContent).toContain("1 selected");
    expect(selectionBar(page)?.textContent).toContain("Download");

    act(() =>
      box(page, selectRowLabel("c.md")).dispatchEvent(
        new MouseEvent("click", { bubbles: true, shiftKey: true }),
      ),
    );
    expect(selectionBar(page)?.textContent).toContain("3 selected");
    expect(selectionBar(page)?.textContent).toContain("Download as zip");
    expect(box(page, SELECT_ALL).getAttribute("aria-checked")).toBe("true");

    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(selectionBar(page)).toBeNull();
  });

  it("sorts by a pressed column, keeps folders first, and keeps the sort in this browser", async () => {
    const { page } = await opened([
      entry("big.md", "file", { size: 900 }),
      entry("small.md", "file", { size: 10 }),
      entry("Docs", "folder"),
    ]);
    await until(() => expect(rowNames(page)).toEqual(["Docs", "big.md", "small.md"]));
    const sizeHead = [...page.querySelectorAll<HTMLButtonElement>(".files-sort")].find(
      (button) => button.textContent === "Size",
    );
    act(() => sizeHead?.click());
    expect(rowNames(page)).toEqual(["Docs", "small.md", "big.md"]);
    expect(JSON.parse(localStorage.getItem(LISTING_SORT_STORAGE_KEY) ?? "null")).toEqual({
      column: "size",
      direction: "ascending",
    });
  });

  it("marks a name that breaks the name rule with its words", async () => {
    const { page } = await opened([entry("CON.txt", "file", { nameProblems: ["reserved-name"] })]);
    await until(() => expect(rowNames(page)).toEqual(["CON.txt"]));
    expect(
      page.querySelector(`[aria-label="${nameRuleWarning(["reserved-name"])}"]`),
    ).not.toBeNull();
  });

  it("marks a linked row with its count, whose press lists the places without opening it", async () => {
    const spec = entry("spec.md", "file");
    const notes = entry("notes.md", "file");
    const { page, router } = await opened([spec, notes], {
      linked: {
        [spec.id]: {
          places: [
            {
              kind: "task",
              id: "task-1",
              title: "Write the spec",
              as: "attachment",
              by: "the user Ann Lee",
              at: "2026-12-03T10:05:00.000Z",
            },
            {
              kind: "initiative",
              id: "initiative-1",
              title: "Files spaces",
              as: "mention",
              by: "the user Ann Lee",
              at: "2026-12-04T10:05:00.000Z",
            },
          ],
          total: 2,
        },
      },
    });
    const markOf = (name: string): HTMLButtonElement | null => {
      const row = [...page.querySelectorAll('[data-testid="files-space-row"]')].find(
        (candidate) => candidate.querySelector(".files-name")?.textContent === name,
      );
      return row?.querySelector<HTMLButtonElement>(".files-linked-mark") ?? null;
    };
    await until(() => expect(markOf("spec.md")).not.toBeNull());
    expect(markOf("notes.md")).toBeNull();
    const mark = markOf("spec.md");
    expect(mark?.getAttribute("aria-label")).toBe(linkedMarkLabel(2));
    expect(mark?.textContent).toBe("2");

    act(() => mark?.click());
    await until(() => expect(popover(linkedMarkLabel(2))?.querySelectorAll("li")).toHaveLength(2));
    expect(popover(linkedMarkLabel(2))?.querySelector('a[href="/tasks/task-1"]')?.textContent).toBe(
      "Write the spec",
    );
    expect(
      popover(linkedMarkLabel(2))?.querySelector('a[href="/work/initiatives/initiative-1"]')
        ?.textContent,
    ).toBe("Files spaces");

    // A press in the popover, off its links, reaches the row through React but neither opens nor
    // picks it.
    act(() => popover(linkedMarkLabel(2))?.querySelector("li")?.click());
    expect(router.state.location.pathname).toBe(`/files-spaces/${FILES_SPACE_ID}`);
    expect(selectionBar(page)).toBeNull();
  });

  it("says in the Delete window how many places link all it deletes, and nothing when none", async () => {
    const specs = entry("Specs", "folder");
    const notes = entry("notes.md", "file");
    const plain = entry("plain.md", "file");
    const countsPath = `/api/files-spaces/${FILES_SPACE_ID}/linked-counts?entries=`;
    const { page } = await opened([specs, notes, plain], {
      answers: {
        [`GET ${countsPath}${specs.id},${notes.id}&below=true`]: () => ({
          status: 200,
          body: {
            entries: [
              { entryId: specs.id, places: 0 },
              { entryId: notes.id, places: 1 },
            ],
            total: 3,
          },
        }),
        [`GET ${countsPath}${plain.id}&below=true`]: () => ({
          status: 200,
          body: { entries: [{ entryId: plain.id, places: 0 }], total: 0 },
        }),
      },
    });
    await until(() => expect(rowNames(page)).toHaveLength(3));

    act(() => box(page, selectRowLabel("Specs")).click());
    act(() => box(page, selectRowLabel("notes.md")).click());
    act(() => deleteIn(selectionBar(page))?.click());
    await until(() => expect(dialog()?.textContent).toContain(deleteLinkedWords(3)));
  });

  it("says nothing of links in the Delete window when nothing it deletes is linked", async () => {
    const plain = entry("plain.md", "file");
    const sent = { counted: false };
    const { page } = await opened([plain], {
      answers: {
        [`GET /api/files-spaces/${FILES_SPACE_ID}/linked-counts?entries=${plain.id}&below=true`]:
          () => {
            sent.counted = true;
            return { status: 200, body: { entries: [{ entryId: plain.id, places: 0 }], total: 0 } };
          },
      },
    });
    await until(() => expect(rowNames(page)).toHaveLength(1));
    act(() => box(page, selectRowLabel("plain.md")).click());
    act(() => deleteIn(selectionBar(page))?.click());
    await until(() => expect(dialog()?.textContent).toContain("Delete plain.md?"));
    await until(() => expect(sent.counted).toBe(true));
    expect(dialog()?.textContent).not.toContain("link");
  });

  it("disables a Project space's Delete in its row's More, saying why", async () => {
    const assets = entry("Assets", "folder");
    const notes = entry("notes.md", "file");
    const { page } = await opened([assets, notes], {
      filesSpace: withProjectSpace(assets, "Website"),
    });
    await until(() => expect(rowNames(page)).toHaveLength(2));

    act(() => buttonNamed(page, rowMoreLabel("Assets"))?.click());
    const held = menuItemNamed("Delete");
    expect(held?.disabled).toBe(true);
    expect(held?.querySelector("[title]")?.getAttribute("title")).toBe(
      projectSpaceNotDeletedWords("Assets", "Website"),
    );
    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));

    act(() => buttonNamed(page, rowMoreLabel("notes.md"))?.click());
    expect(menuItemNamed("Delete")?.disabled).toBe(false);
  });

  it("disables the selection bar's Delete while a Project space is picked, saying why", async () => {
    const assets = entry("Assets", "folder");
    const notes = entry("notes.md", "file");
    const { page } = await opened([assets, notes], {
      filesSpace: withProjectSpace(assets, "Website"),
    });
    await until(() => expect(rowNames(page)).toHaveLength(2));

    act(() => box(page, selectRowLabel("notes.md")).click());
    expect(deleteIn(selectionBar(page))?.disabled).toBe(false);

    act(() => box(page, selectRowLabel("Assets")).click());
    const held = deleteIn(selectionBar(page));
    expect(held?.disabled).toBe(true);
    expect(held?.title).toBe(projectSpaceNotDeletedWords("Assets", "Website"));
  });

  it("says why the service refused to delete a folder holding a Project space deeper down", async () => {
    const design = entry("Design", "folder");
    const refusal = "Design holds the Project space of Website, so it can't be deleted.";
    const { page } = await opened([design], {
      answers: {
        [`GET /api/files-spaces/${FILES_SPACE_ID}/linked-counts?entries=${design.id}&below=true`]:
          () => ({ status: 200, body: { entries: [{ entryId: design.id, places: 0 }], total: 0 } }),
        [`POST /api/files-spaces/${FILES_SPACE_ID}/bin`]: () => ({
          status: 409,
          body: { message: refusal },
        }),
      },
    });
    await until(() => expect(rowNames(page)).toHaveLength(1));

    act(() => box(page, selectRowLabel("Design")).click());
    act(() => deleteIn(selectionBar(page))?.click());
    await until(() => expect(dialog()?.textContent).toContain("Delete Design?"));
    act(() => deleteIn(dialog())?.click());
    await until(() =>
      expect(document.body.textContent).toContain(notDeletedToast("Design", refusal)),
    );
  });

  it("marks the tools' folder and each tool's own, with the tool's name", async () => {
    const tools = entry("tools", "folder");
    const radar = entry("Release radar (2)", "folder");
    const plain = entry("Plain", "folder");
    const { page } = await opened([tools, radar, plain], {
      answers: marksOf({ toolsFolder: tools, tools: { "Release radar": radar.id } }),
    });

    await until(() =>
      expect(page.querySelector(`[aria-label="${TOOLS_FOLDER_MARK}"]`)).not.toBeNull(),
    );
    expect(
      page.querySelector(`[aria-label="${toolFolderMarkWords("Release radar")}"]`)?.textContent,
    ).toBe("Release radar");
    expect(page.querySelectorAll(".files-tool-mark")).toHaveLength(2);

    act(() => box(page, selectRowLabel("tools")).click());
    const held = deleteIn(selectionBar(page));
    expect(held?.disabled).toBe(true);
    expect(held?.title).toBe(toolsFolderNotDeletedWords("Design docs", "tools"));
    expect(held?.title).toBe(
      "Design docs › tools holds the tools' files. Choose another folder in Settings › Tool shelf first.",
    );
  });

  it("says first in the Delete window which tool keeps its files in the folder", async () => {
    const radar = entry("Release radar", "folder");
    const { page } = await opened([radar], {
      answers: marksOf({ tools: { "Release radar": radar.id } }),
    });
    await until(() => expect(page.querySelector(".files-tool-mark")).not.toBeNull());

    act(() => box(page, selectRowLabel("Release radar")).click());
    act(() => deleteIn(selectionBar(page))?.click());

    await until(() =>
      expect(dialog()?.querySelector(".files-space-window-words p")?.textContent).toBe(
        deleteToolFoldersWords(["Release radar"]),
      ),
    );
  });

  it("names the tools whose folders are deeper down in a folder it deletes, and no other", async () => {
    const old = entry("old tools", "folder");
    const radarId = "00000000-0000-4000-9000-000000000001";
    const priceId = "00000000-0000-4000-9000-000000000002";
    const pageOf = (id: string, ancestors: FilesSpaceEntry[]) => ({
      [`GET /api/files-spaces/${FILES_SPACE_ID}/entries/${id}`]: () => ({
        status: 200,
        body: { entry: { ...old, id }, ancestors, versions: [] },
      }),
    });
    const { page } = await opened([old], {
      answers: {
        ...marksOf({ tools: { "Release radar": radarId, "Price watch": priceId } }),
        ...pageOf(radarId, [ROOT, old]),
        ...pageOf(priceId, [ROOT]),
      },
    });
    await until(() => expect(rowNames(page)).toHaveLength(1));

    act(() => box(page, selectRowLabel("old tools")).click());
    act(() => deleteIn(selectionBar(page))?.click());

    await until(() =>
      expect(dialog()?.textContent).toContain(deleteToolFoldersWords(["Release radar"])),
    );
    expect(dialog()?.textContent).not.toContain("Price watch");
    expect(deleteIn(dialog())?.disabled).toBe(false);
  });

  it("says how to fill an empty folder", async () => {
    const { page } = await opened([]);
    await until(() => expect(page.textContent).toContain(EMPTY_FOLDER));
  });

  it("keeps the rows read when a later page can't be read, saying so under them", async () => {
    const { page } = await opened([entry("a.md", "file")], { next: "a.md" });
    await until(() => expect(page.querySelector('[role="alert"]')).not.toBeNull());
    expect(rowNames(page)).toEqual(["a.md"]);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(cantBeRead("Design docs"));
  });

  it("on a phone in Select mode, picks a row pressed by its name instead of opening it", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { page, router } = await opened([entry("a.md", "file"), entry("Specs", "folder")], {
      selectMode: true,
    });
    await until(() => expect(rowNames(page)).toHaveLength(2));
    const name = [...page.querySelectorAll<HTMLAnchorElement>(".files-name")].find(
      (link) => link.textContent === "a.md",
    );
    act(() => name?.click());
    expect(selectionBar(page)?.textContent).toContain("1 selected");
    expect(router.state.location.pathname).toBe(`/files-spaces/${FILES_SPACE_ID}`);
  });
});

const OTHER_SPACE_ID = "7a4e2d3b-2c3d-4e5f-9a0b-6c7d8e9f0a11";

function searchPath(q: string, filesSpaceId?: string): string {
  const narrowed = filesSpaceId === undefined ? "" : `&filesSpaceId=${filesSpaceId}`;
  return `GET /api/files-space-entries/search?q=${q}${narrowed}`;
}

function field(page: HTMLElement): HTMLInputElement {
  const found = page.querySelector<HTMLInputElement>(`input[aria-label="${FIND_BY_NAME}"]`);
  if (found === null) throw new Error("There is no Find by name field.");
  return found;
}

function typedIn(page: HTMLElement, text: string): void {
  const input = field(page);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function whereOf(page: HTMLElement): string[] {
  return [...page.querySelectorAll('[data-testid="files-space-row"] .files-cell.where')].map(
    (cell) => cell.textContent ?? "",
  );
}

describe("Find by name", () => {
  afterEach(() => {
    closePage();
    localStorage.clear();
  });

  it("shows the matches in the Files space shown in place of the folder, and Esc brings it back", async () => {
    const found = entry("notes.md", "file", { path: "Specs/2026/notes.md" });
    const { page, router } = await opened([entry("a.md", "file"), entry("Specs", "folder")], {
      answers: {
        [searchPath("notes", FILES_SPACE_ID)]: () => ({
          status: 200,
          body: [{ filesSpaceName: "Design docs", entry: found }],
        }),
      },
    });
    await until(() => expect(rowNames(page)).toEqual(["Specs", "a.md"]));

    typedIn(page, "notes");

    await until(() => expect(rowNames(page)).toEqual(["notes.md"]));
    expect(whereOf(page)).toEqual(["Design docs › Specs › 2026"]);
    expect(page.textContent).toContain(FIND_BY_NAME_NOTE);
    expect(page.querySelector('[role="columnheader"].where')?.textContent).toBe("Where");
    expect(router.state.location.search).toEqual({ q: "notes" });

    act(() => {
      field(page).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    await until(() => expect(rowNames(page)).toEqual(["Specs", "a.md"]));
    expect(field(page).value).toBe("");
    expect(page.textContent).not.toContain(FIND_BY_NAME_NOTE);
    expect(router.state.location.search).toEqual({});
  });

  it("finds in all Files spaces from the address, another's match opened by a press, never picked", async () => {
    const elsewhere = entry("plan.md", "file", { filesSpaceId: OTHER_SPACE_ID, path: "plan.md" });
    const { page, router } = await opened([entry("a.md", "file")], {
      search: "?q=plan&all=1",
      answers: {
        [searchPath("plan")]: () => ({
          status: 200,
          body: [{ filesSpaceName: "Handbook", entry: elsewhere }],
        }),
      },
    });

    await until(() => expect(rowNames(page)).toEqual(["plan.md"]));
    expect(field(page).value).toBe("plan");
    const scope = page.querySelector<HTMLSelectElement>(`select[aria-label="${FIND_SCOPE}"]`);
    expect(scope?.selectedOptions[0]?.textContent).toBe(IN_ALL_FILES_SPACES);
    expect(whereOf(page)).toEqual(["Handbook"]);
    expect(page.querySelector(`[aria-label="${selectRowLabel("plan.md")}"]`)).toBeNull();

    const row = page.querySelector<HTMLElement>('[data-testid="files-space-row"]');
    act(() => row?.click());

    await until(() =>
      expect(router.state.location.pathname).toBe(
        `/files-spaces/${OTHER_SPACE_ID}/files/${elsewhere.id}`,
      ),
    );
  });

  it("widens to all Files spaces from the scope's select, keeping it in the address", async () => {
    const { page, router } = await opened([entry("a.md", "file")], {
      search: "?q=plan",
      answers: {
        [searchPath("plan", FILES_SPACE_ID)]: () => ({ status: 200, body: [] }),
        [searchPath("plan")]: () => ({ status: 200, body: [] }),
      },
    });
    await until(() => expect(page.textContent).toContain(findEmptyWords("plan")));
    const scope = page.querySelector<HTMLSelectElement>(`select[aria-label="${FIND_SCOPE}"]`);
    if (scope === null) throw new Error("There is no scope select.");

    act(() => {
      scope.value = "all";
      scope.dispatchEvent(new Event("change", { bubbles: true }));
    });

    await until(() => expect(router.state.location.search).toEqual({ q: "plan", all: 1 }));
  });

  it("says when nothing matches", async () => {
    const { page } = await opened([entry("a.md", "file")], {
      answers: { [searchPath("zzz", FILES_SPACE_ID)]: () => ({ status: 200, body: [] }) },
    });
    await until(() => expect(rowNames(page)).toEqual(["a.md"]));

    typedIn(page, "zzz");

    await until(() => expect(page.textContent).toContain(findEmptyWords("zzz")));
    expect(rowNames(page)).toEqual([]);
  });
});

describe("the Being copied band", () => {
  afterEach(() => closePage());

  it("cancels the copy on Cancel", async () => {
    const copying: FilesSpace = {
      ...FILES_SPACE,
      copy: {
        files: { done: 1204, total: 3880 },
        bytes: { done: 2_100_000_000, total: 6_800_000_000 },
      },
    };
    const sent = stubService({
      [`POST /api/files-spaces/${FILES_SPACE_ID}/copy/cancel`]: () => ({
        status: 200,
        body: { ...copying, copy: null },
      }),
      "GET /api/files-spaces": () => ({ status: 200, body: [] }),
    });
    const { page } = await openPage(`/files-spaces/${FILES_SPACE_ID}`, {
      "/files-spaces/$filesSpaceId": () => <FilesSpaceBand filesSpace={copying} />,
    });
    expect(page.textContent).toContain("Being copied to its new storage: 1,204 of 3,880 files");
    const cancel = [...page.querySelectorAll("button")].find(
      (button) => shownText(button) === "Cancel",
    );
    expect(cancel).toBeDefined();

    await act(async () => cancel?.click());

    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(
        `POST /api/files-spaces/${FILES_SPACE_ID}/copy/cancel`,
      ),
    );
  });
});
