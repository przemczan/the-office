import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FilesSpace, FilesSpaceEntry, FilesSpaceFolderPage } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  stubService,
  typed,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import { FilesSpacePicker, type PickedFolder } from "./files-space-picker.tsx";

const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const STUDIO = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";
const ROOT_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b00";
const SPECS_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const NOTES_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";

function aFilesSpace(id: string, name: string, changes: Partial<FilesSpace> = {}): FilesSpace {
  return {
    id,
    name,
    storage: { kind: "local-disk", folder: null },
    credentials: {},
    unreachable: null,
    lastAnsweredAt: null,
    copy: null,
    projectSpaces: [],
    addedAt: "2026-12-01T09:00:00.000Z",
    ...changes,
  };
}

function anEntry(id: string, name: string, path: string, kind: "file" | "folder"): FilesSpaceEntry {
  return {
    id,
    filesSpaceId: DESIGN,
    name,
    path,
    kind,
    size: kind === "file" ? 2400 : 0,
    modifiedAt: null,
    changeTag: null,
    mediaType: kind === "file" ? "text/markdown" : null,
    text: kind === "file" ? true : null,
    nameProblems: [],
    itemCount: kind === "folder" ? 2 : null,
  };
}

const ROOT = anEntry(ROOT_ID, "", "", "folder");
const SPECS = anEntry(SPECS_ID, "Specs", "Specs", "folder");
const NOTES = anEntry(NOTES_ID, "notes.md", "notes.md", "file");

const ROOT_PAGE: FilesSpaceFolderPage = {
  folder: ROOT,
  ancestors: [],
  entries: [NOTES, SPECS],
  next: null,
};
const SPECS_PAGE: FilesSpaceFolderPage = {
  folder: SPECS,
  ancestors: [ROOT],
  entries: [],
  next: null,
};

const ANSWERS: Answers = {
  "GET /api/files-spaces": () => ({
    status: 200,
    body: [
      aFilesSpace(DESIGN, "Design docs"),
      aFilesSpace(STUDIO, "Studio share", {
        unreachable: { error: "The share doesn't answer.", since: "2026-12-01T09:00:00.000Z" },
      }),
    ],
  }),
  "GET /api/projects": () => ({ status: 200, body: [] }),
  [`GET /api/files-spaces/${DESIGN}/folders/root`]: () => ({ status: 200, body: ROOT_PAGE }),
  [`GET /api/files-spaces/${DESIGN}/folders/${SPECS_ID}`]: () => ({
    status: 200,
    body: SPECS_PAGE,
  }),
};

let root: Root | undefined;

function openPicker(
  refuse?: (folder: PickedFolder & { readonly path: string }) => string | undefined,
): { readonly chosen: PickedFolder[]; readonly closed: () => number } {
  const chosen: PickedFolder[] = [];
  let closes = 0;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <FilesSpacePicker
          title="Move notes.md to…"
          chooseLabel="Move here"
          startAt={{ filesSpaceId: DESIGN, folderId: null }}
          refuse={refuse}
          onChoose={(folder) => chosen.push(folder)}
          onClose={() => (closes += 1)}
        />
      </QueryClientProvider>,
    );
  });
  return { chosen, closed: () => closes };
}

function picker(): HTMLElement {
  const dialog = document.querySelector<HTMLElement>("[role='dialog']");
  if (dialog === null) throw new Error("The picker isn't open.");
  return dialog;
}

function choose(): HTMLButtonElement {
  const button = buttonNamed(picker(), "Move here");
  if (button === undefined) throw new Error("There is no Move here.");
  return button;
}

describe("the Files space picker", () => {
  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("shows the Places and the folder's folders, its files dimmed", async () => {
    stubService(ANSWERS);
    openPicker();

    await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());
    const places = picker().querySelector("nav[aria-label='Places']");
    expect(places?.textContent).toContain("Design docs");
    expect(places?.textContent).toContain("Studio share");
    expect(places?.querySelector("[aria-current='location']")?.textContent).toBe("Design docs");
    const rows = [...picker().querySelectorAll("li.files-space-picker-row")];
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Specs"),
      expect.stringContaining("notes.md"),
    ]);
    expect(rows[1]?.classList.contains("dim")).toBe(true);
    expect(buttonNamed(picker(), "notes.md")).toBeUndefined();
  });

  it("opens a folder and chooses the folder shown", async () => {
    stubService(ANSWERS);
    const { chosen } = openPicker();
    await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());

    act(() => buttonNamed(picker(), "Specs")?.click());
    await until(() =>
      expect(picker().querySelector("[aria-current='page']")?.textContent).toBe("Specs"),
    );
    expect(picker().textContent).toContain("This folder is empty.");
    act(() => choose().click());

    expect(chosen).toEqual([
      {
        filesSpaceId: DESIGN,
        filesSpaceName: "Design docs",
        folderId: SPECS_ID,
        folderName: "Specs",
      },
    ]);
  });

  it("chooses a Files space's root as no folder, named by the Files space", async () => {
    stubService(ANSWERS);
    const { chosen } = openPicker();
    await until(() => expect(choose().disabled).toBe(false));

    act(() => choose().click());

    expect(chosen).toEqual([
      {
        filesSpaceId: DESIGN,
        filesSpaceName: "Design docs",
        folderId: null,
        folderName: "Design docs",
      },
    ]);
  });

  it("holds choosing with the words refuse gives", async () => {
    stubService(ANSWERS);
    const { chosen } = openPicker((folder) =>
      folder.path === "" ? "They are already in this folder." : undefined,
    );
    await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());

    expect(choose().disabled).toBe(true);
    expect(choose().title).toBe("They are already in this folder.");
    act(() => buttonNamed(picker(), "Specs")?.click());
    await until(() => expect(choose().disabled).toBe(false));
    expect(chosen).toEqual([]);
  });

  it("can't choose in an Unreachable Files space, and says so", async () => {
    stubService(ANSWERS);
    openPicker();
    await until(() => expect(buttonNamed(picker(), "Studio share")).toBeDefined());

    act(() => buttonNamed(picker(), "Studio share")?.click());

    await until(() => expect(picker().textContent).toContain("The share doesn't answer."));
    expect(choose().disabled).toBe(true);
    expect(choose().title).toBe("Studio share is unreachable.");
  });

  it("makes a new folder and opens it, or says a name is already there", async () => {
    const answers: Answers = {
      ...ANSWERS,
      [`POST /api/files-spaces/${DESIGN}/folders`]: (body) =>
        (body as { name: string }).name === "Specs"
          ? {
              status: 409,
              body: { kind: "name-already-there", message: "Specs is there.", path: "Specs" },
            }
          : { status: 201, body: { entry: SPECS } },
    };
    const sent = stubService(answers);
    openPicker();
    await until(() => expect(buttonNamed(picker(), "New folder")?.disabled).toBe(false));

    act(() => buttonNamed(picker(), "New folder")?.click());
    typed(picker(), "Name", "Specs");
    act(() => buttonNamed(picker(), "Make folder")?.click());
    await until(() => expect(picker().textContent).toContain("Specs is already in Design docs."));
    typed(picker(), "Name", "Specs 2");
    act(() => buttonNamed(picker(), "Make folder")?.click());

    await until(() =>
      expect(picker().querySelector("[aria-current='page']")?.textContent).toBe("Specs"),
    );
    expect(
      sent.filter(({ request }) => request.startsWith("POST")).map(({ body }) => body),
    ).toEqual([
      { folderId: null, name: "Specs", onClash: "ask" },
      { folderId: null, name: "Specs 2", onClash: "ask" },
    ]);
  });

  it("closes on Close", async () => {
    stubService(ANSWERS);
    const { closed } = openPicker();

    act(() => buttonNamed(picker(), "Close")?.click());

    expect(closed()).toBe(1);
  });
});
