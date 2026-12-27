import type {
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceEntryPage,
  FilesSpaceHistoryPage,
  FilesSpaceLinkedFrom,
} from "@the-office/contracts";
import { DEFAULT_FILES_SPACE_SETTINGS } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  FilesSpaceProgressContext,
  type FilesSpaceProgress,
} from "../../../shell/files-spaces/files-space-progress-context.ts";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import {
  downloadVersionLabel,
  inTheBinWords,
  LINKED_FROM_EMPTY,
  linkedByWords,
  openVersionLabel,
} from "../files-spaces-words.ts";
import { OpenFilesSpaceContext } from "../open-files-space.tsx";
import { FilePage } from "./file-page.tsx";

const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const OTHER = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";
const ROOT_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b00";
const SPECS_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const LOGO_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";
const NEWER_VERSION = "2c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const OLDER_VERSION = "2c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";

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

function anEntry(
  id: string,
  name: string,
  path: string,
  kind: "file" | "folder",
  changes: Partial<FilesSpaceEntry> = {},
): FilesSpaceEntry {
  return {
    id,
    filesSpaceId: DESIGN,
    name,
    path,
    kind,
    size: kind === "file" ? 48_000 : 0,
    modifiedAt: "2026-12-03T10:05:00.000Z",
    changeTag: kind === "file" ? "tag-1" : null,
    mediaType: kind === "file" ? "image/png" : null,
    text: kind === "file" ? false : null,
    nameProblems: [],
    itemCount: kind === "folder" ? 1 : null,
    ...changes,
  };
}

const LOGO = anEntry(LOGO_ID, "logo.png", "Specs/logo.png", "file");

const LOGO_PAGE: FilesSpaceEntryPage = {
  entry: LOGO,
  ancestors: [anEntry(ROOT_ID, "", "", "folder"), anEntry(SPECS_ID, "Specs", "Specs", "folder")],
  versions: [
    {
      binItemId: NEWER_VERSION,
      replacedAt: "2026-12-08T11:00:00.000Z",
      by: "the user Ann Lee",
      size: 46_000,
      deleteForGoodAt: "2027-01-07T11:00:00.000Z",
    },
    {
      binItemId: OLDER_VERSION,
      replacedAt: "2026-12-05T11:00:00.000Z",
      by: "the user Ben Ode",
      size: 40_000,
      deleteForGoodAt: "2027-01-04T11:00:00.000Z",
    },
  ],
};

const NO_LINKS: FilesSpaceLinkedFrom = { places: [], total: 0 };

const LOGO_HISTORY: FilesSpaceHistoryPage = {
  rows: [
    {
      id: 7,
      change: "upload",
      entryId: LOGO_ID,
      path: "Specs/logo.png",
      toPath: null,
      folderId: SPECS_ID,
      toFolderId: null,
      toFilesSpaceId: null,
      toStorageKind: null,
      by: "the user Ann Lee",
      askedBy: null,
      at: "2026-12-03T10:05:00.000Z",
    },
  ],
  next: null,
  total: 1,
};

const ENTRY_PATH = `/api/files-spaces/${DESIGN}/entries/${LOGO_ID}`;
const WHEREABOUTS_PATH = `/api/files-space-entries/${LOGO_ID}`;

function answers(page: FilesSpaceEntryPage = LOGO_PAGE): Answers {
  return {
    [`GET ${ENTRY_PATH}`]: () => ({ status: 200, body: page }),
    [`GET ${ENTRY_PATH}/linked-from`]: () => ({ status: 200, body: NO_LINKS }),
    [`GET /api/files-spaces/${DESIGN}/history?entryId=${LOGO_ID}`]: () => ({
      status: 200,
      body: LOGO_HISTORY,
    }),
    "GET /api/settings/files-spaces": () => ({ status: 200, body: DEFAULT_FILES_SPACE_SETTINGS }),
  };
}

const PROGRESS: FilesSpaceProgress = {
  upload: () => undefined,
  trackTransfer: () => ({ transferId: "t", finish: () => undefined, fail: () => undefined }),
  askClash: async () => null,
};

function ShownFilePage() {
  return (
    <FilesSpaceProgressContext value={PROGRESS}>
      <OpenFilesSpaceContext value={DESIGN_DOCS}>
        <FilePage />
      </OpenFilesSpaceContext>
    </FilesSpaceProgressContext>
  );
}

async function openLogo(): Promise<HTMLElement> {
  const { page } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
    "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
  });
  await until(() => expect(page.querySelector("h2")?.textContent).toBe("logo.png"));
  return page;
}

/** Opens the file's page while its Files space doesn't hold it: the entry's read answers 404. */
async function openMissingLogo(): Promise<HTMLElement> {
  const { page } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
    "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
  });
  return page;
}

function section(page: HTMLElement, name: string): HTMLElement {
  const found = page.querySelector<HTMLElement>(`section[aria-label="${name}"]`);
  if (found === null) throw new Error(`There is no section ${name}.`);
  return found;
}

afterEach(closePage);

describe("a file's page", () => {
  it("shows its head, its actions and its five sections", async () => {
    stubService(answers());
    const page = await openLogo();
    expect(shownText(page.querySelector(".files-file-meta") ?? page)).toContain("Picture · 48 KB");
    expect(page.querySelector('nav[aria-label="Folder path"]')?.textContent).toContain("Specs");
    expect(buttonNamed(page, "Open")).toBeDefined();
    expect(buttonNamed(page, "More")).toBeDefined();
    expect(page.querySelector(`a[href="${ENTRY_PATH}/content?download=true"]`)).not.toBeNull();
    for (const name of ["Preview", "Details", "Linked from", "Versions", "History"]) {
      expect(section(page, name)).toBeDefined();
    }
    expect(buttonNamed(section(page, "Preview"), "Open logo.png")).toBeDefined();
    expect(shownText(section(page, "Details"))).toContain("Specs/logo.png");
  });

  it("lists its versions newest first, each with Restore this version", async () => {
    stubService(answers());
    const page = await openLogo();
    const versions = section(page, "Versions");
    expect(shownText(versions)).toContain("Versions · 2");
    const rows = [...versions.querySelectorAll("li")].map((row) => shownText(row));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("by the user Ann Lee");
    expect(rows[1]).toContain("by the user Ben Ode");
    expect(
      [...versions.querySelectorAll("button")].filter(
        (button) => shownText(button) === "Restore this version",
      ),
    ).toHaveLength(2);
  });

  it("says nothing links it yet, and shows its History with a way to all of it", async () => {
    stubService(answers());
    const page = await openLogo();
    await until(() => expect(shownText(section(page, "Linked from"))).toContain(LINKED_FROM_EMPTY));
    expect(shownText(section(page, "Linked from"))).toContain("Linked from · 0");
    const history = section(page, "History");
    await until(() => expect(shownText(history)).toContain("the user Ann Lee uploaded logo.png"));
    expect(history.querySelector("a[href$='?file=" + LOGO_ID + "']")?.textContent).toContain(
      "All of its History",
    );
  });

  it("asks before restoring a version", async () => {
    stubService(answers());
    const page = await openLogo();
    const restore = [...section(page, "Versions").querySelectorAll("button")].find(
      (button) => shownText(button) === "Restore this version",
    );
    act(() => restore?.click());
    await until(() => expect(document.body.textContent).toContain("Restore this version?"));
  });

  it("previews an empty text file as empty, without reading its content", async () => {
    const empty = { ...LOGO, mediaType: "text/plain", text: true, size: 0 };
    const sent = stubService(answers({ ...LOGO_PAGE, entry: empty }));
    const page = await openLogo();
    const preview = section(page, "Preview");
    await until(() => expect(preview.querySelector("[role='region']")).not.toBeNull());
    expect(preview.querySelector("[role='alert']")).toBeNull();
    expect(sent.filter(({ request }) => request.includes("/content"))).toEqual([]);
  });

  it("shows a file no Files space holds any more as not found", async () => {
    stubService({
      [`GET ${WHEREABOUTS_PATH}`]: () => ({ status: 200, body: { state: "gone" } }),
    });
    const page = await openMissingLogo();
    await until(() =>
      expect(page.textContent).toContain("This file isn't in Design docs any more."),
    );
    expect(page.querySelector(`a[href="/files-spaces/${DESIGN}"]`)?.textContent).toBe(
      "Open Design docs",
    );
  });

  it("replaces its address with where it is now when it moved to another Files space", async () => {
    stubService({
      [`GET ${WHEREABOUTS_PATH}`]: () => ({
        status: 200,
        body: { state: "there", filesSpaceId: OTHER, entry: { ...LOGO, filesSpaceId: OTHER } },
      }),
    });
    const { router } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
      "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
    });
    await until(() =>
      expect(router.state.location.pathname).toBe(`/files-spaces/${OTHER}/files/${LOGO_ID}`),
    );
  });

  it("says a file below a deleted folder is in the bin, with the day and that bin's tab", async () => {
    stubService({
      [`GET ${WHEREABOUTS_PATH}`]: () => ({
        status: 200,
        body: {
          state: "in-bin",
          filesSpaceId: OTHER,
          binItemId: NEWER_VERSION,
          kind: "folder",
          name: "Specs",
          wasAt: "Specs",
          deleteForGoodAt: "2027-01-07T11:00:00.000Z",
        },
      }),
      "GET /api/files-spaces": () => ({
        status: 200,
        body: [DESIGN_DOCS, { ...DESIGN_DOCS, id: OTHER, name: "Archive" }],
      }),
    });
    const page = await openMissingLogo();
    await until(() =>
      expect(page.textContent).toContain(inTheBinWords("file", "2027-01-07T11:00:00.000Z")),
    );
    await until(() =>
      expect(page.querySelector(`a[href="/files-spaces/${OTHER}/bin"]`)?.textContent).toBe(
        "Open the Bin of Archive",
      ),
    );
  });
});

const VERSION_CONTENT = `/api/files-spaces/${DESIGN}/bin/${NEWER_VERSION}/content`;

/** A version row's Open or Download, by its label. */
function versionAction(page: HTMLElement, label: string): HTMLElement | undefined {
  return (
    section(page, "Versions").querySelector<HTMLElement>(`[aria-label="${label}"]`) ?? undefined
  );
}

describe("a file's page: versions, links and History", () => {
  it("opens a picture's version in the viewer, read from the bin", async () => {
    stubService(answers());
    const page = await openLogo();
    const open = versionAction(page, openVersionLabel(LOGO_PAGE.versions[0]?.replacedAt ?? ""));
    expect(shownText(open ?? page)).toBe("Open");
    act(() => open?.click());
    await until(() =>
      expect(
        document.querySelector(`[role="dialog"] img[src="${VERSION_CONTENT}"]`),
      ).not.toBeNull(),
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "logo.png · version of",
    );
  });

  it("opens a text file's version in the document window, read from the bin", async () => {
    const notes = { ...LOGO, name: "notes.md", mediaType: "text/markdown", text: true };
    const sent = stubService({
      ...answers({ ...LOGO_PAGE, entry: notes }),
      [`GET ${VERSION_CONTENT}`]: () => ({ status: 206, body: "The earlier notes" }),
    });
    const { page } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
      "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
    });
    await until(() => expect(page.querySelector("h2")?.textContent).toBe("notes.md"));
    act(() =>
      versionAction(page, openVersionLabel(LOGO_PAGE.versions[0]?.replacedAt ?? ""))?.click(),
    );
    await until(() =>
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("The earlier notes"),
    );
    expect(sent.some(({ request }) => request === `GET ${VERSION_CONTENT}`)).toBe(true);
  });

  it.each([
    ["in the preview", OTHER, "Opens in the sandboxed preview."],
    ["as text in a tool's folder", SPECS_ID, "Opens as text, as it is in a tool's folder."],
  ])("opens an HTML file %s", async (_, folderId, words) => {
    const report = { ...LOGO, name: "report.html", mediaType: "text/html", text: true };
    stubService({
      ...answers({ ...LOGO_PAGE, entry: report }),
      "GET /api/shelf-tools-folder/marks": () => ({
        status: 200,
        body: {
          toolsFolder: null,
          tools: [{ toolId: OTHER, name: "Release radar", filesSpaceId: DESIGN, folderId }],
        },
      }),
      [`GET /api/files-spaces/${DESIGN}/entries/${LOGO_ID}/content`]: () => ({
        status: 206,
        body: "<script>",
      }),
    });
    const { page } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
      "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
    });
    await until(() => expect(shownText(page)).toContain(words));
    act(() => buttonNamed(page, "Open")?.click());
    await until(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull());
    expect(document.querySelector('[role="dialog"] iframe') === null).toBe(folderId === SPECS_ID);
  });

  it("offers a Download in place of Open for a kind that only downloads", async () => {
    const bundle = { ...LOGO, name: "bundle.bin", mediaType: "application/octet-stream" };
    stubService(answers({ ...LOGO_PAGE, entry: bundle }));
    const { page } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
      "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
    });
    await until(() => expect(page.querySelector("h2")?.textContent).toBe("bundle.bin"));
    const replacedAt = LOGO_PAGE.versions[0]?.replacedAt ?? "";
    expect(versionAction(page, openVersionLabel(replacedAt))).toBeUndefined();
    const download = versionAction(page, downloadVersionLabel(replacedAt));
    expect(download?.getAttribute("href")).toBe(VERSION_CONTENT);
    expect(download?.getAttribute("download")).toBe("bundle.bin");
  });

  it("shows each place linking it with its kind, its link, how, who and when", async () => {
    const linked: FilesSpaceLinkedFrom = {
      places: [
        {
          kind: "task",
          id: "task-1",
          title: "Draw the logo",
          as: "attachment",
          by: "the user Ann Lee",
          at: "2026-12-03T10:05:00.000Z",
        },
        {
          kind: "thread",
          id: "thread-1",
          title: "Brand chat",
          as: "mention",
          by: "the person in the Role designer",
          at: "2026-12-04T09:00:00.000Z",
        },
      ],
      total: 2,
    };
    stubService({
      ...answers(),
      [`GET ${ENTRY_PATH}/linked-from`]: () => ({ status: 200, body: linked }),
    });
    const page = await openLogo();
    const card = section(page, "Linked from");
    await until(() => expect(card.querySelectorAll("li")).toHaveLength(2));
    const [task, thread] = [...card.querySelectorAll("li")];
    expect(task?.querySelector("svg, [data-icon], i")).not.toBeNull();
    expect(task?.querySelector('a[href="/tasks/task-1"]')?.textContent).toBe("Draw the logo");
    expect(shownText(task ?? card)).toContain("Attachment");
    expect(shownText(task ?? card)).toContain(
      linkedByWords("the user Ann Lee", "2026-12-03T10:05:00.000Z"),
    );
    expect(thread?.querySelector("a")).toBeNull();
    expect(shownText(thread ?? card)).toContain("A message in Brand chat");
    expect(shownText(thread ?? card)).toContain("Mention");
    expect(shownText(thread ?? card)).toContain(
      linkedByWords("the person in the Role designer", "2026-12-04T09:00:00.000Z"),
    );
  });

  it("links a move's folders, the root to its Files space, and names a new storage", async () => {
    const at = "2026-12-03T10:05:00.000Z";
    const base = LOGO_HISTORY.rows[0];
    if (base === undefined) throw new Error("No History entry.");
    const history: FilesSpaceHistoryPage = {
      rows: [
        { ...base, id: 9, change: "move", toPath: "logo.png", toFolderId: ROOT_ID, at },
        {
          ...base,
          id: 8,
          change: "move",
          path: "Drafts/logo.png",
          toPath: "Specs/logo.png",
          folderId: null,
          toFolderId: null,
          by: "the user Ben Ode",
          at,
        },
        {
          ...base,
          id: 7,
          change: "storage-changed",
          entryId: null,
          path: null,
          folderId: null,
          toStorageKind: "smb",
          by: "the user Cy Doe",
          at,
        },
      ],
      next: null,
      total: 3,
    };
    stubService({
      ...answers(),
      [`GET /api/files-spaces/${DESIGN}/history?entryId=${LOGO_ID}`]: () => ({
        status: 200,
        body: history,
      }),
    });
    const page = await openLogo();
    const card = section(page, "History");
    await until(() => expect(card.querySelectorAll("li")).toHaveLength(3));
    const [linked, older, storage] = [...card.querySelectorAll("li")];
    expect(shownText(linked ?? card)).toContain("moved logo.png from Specs to Design docs");
    expect(
      linked?.querySelector(`a[href="/files-spaces/${DESIGN}/folders/${SPECS_ID}"]`)?.textContent,
    ).toBe("Specs");
    expect(linked?.querySelector(`a[href="/files-spaces/${DESIGN}"]`)?.textContent).toBe(
      "Design docs",
    );
    expect(shownText(older ?? card)).toContain("moved logo.png from Drafts to Specs");
    expect(older?.querySelectorAll("a")).toHaveLength(1);
    expect(shownText(storage ?? card)).toContain("the user Cy Doe changed the storage to SMB");
  });

  it("links the folder a History entry names", async () => {
    stubService(answers());
    const page = await openLogo();
    const history = section(page, "History");
    await until(() =>
      expect(
        history.querySelector(`a[href="/files-spaces/${DESIGN}/folders/${SPECS_ID}"]`)?.textContent,
      ).toBe("Specs"),
    );
  });
});

const NOTES = {
  ...LOGO,
  name: "notes.txt",
  path: "Specs/notes.txt",
  mediaType: "text/plain",
  text: true,
  size: 13,
};
const NOTES_PAGE: FilesSpaceEntryPage = { ...LOGO_PAGE, entry: NOTES };
const CONTENT_PATH = `${ENTRY_PATH}/content`;
const WRITE_PATH = `POST /api/files-spaces/${DESIGN}/files`;
const CHANGED_WORDS =
  "Not done: Specs/notes.txt in Design docs changed since you read it (modified 2026-12-09 10:00). Read it again, then repeat the call with its new change tag.";

/** The file's text as the stub serves it: its answers are JSON, so the text is quoted. */
const SERVED = JSON.stringify("first words");

async function openNotes(extra: Answers = {}, page: FilesSpaceEntryPage = NOTES_PAGE) {
  const sent = stubService({
    ...answers(page),
    [`GET ${CONTENT_PATH}`]: () => ({ status: 206, body: "first words" }),
    ...extra,
  });
  const { page: shown } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
    "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
  });
  await until(() => expect(shown.querySelector("h2")?.textContent).toBe(page.entry.name));
  act(() => buttonNamed(shown, "Open")?.click());
  await until(() => expect(dialog().textContent).toContain(SERVED));
  return sent;
}

function dialog(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[role="dialog"]');
  if (found === null) throw new Error("No window is open.");
  return found;
}

function bar(): string[] {
  return [...dialog().querySelectorAll(".dialog-bar button, .dialog-bar a")].map((element) =>
    shownText(element),
  );
}

function editor(): HTMLTextAreaElement {
  const found = dialog().querySelector("textarea");
  if (found === null) throw new Error("No editor is open.");
  return found;
}

function typeInEditor(text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(editor(), text);
    editor().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(name: string): void {
  const button = buttonNamed(dialog(), name);
  if (button === undefined) throw new Error(`There is no button ${name}.`);
  act(() => button.click());
}

function written(): { readonly status: number; readonly body: unknown } {
  return { status: 200, body: { entry: { ...NOTES, changeTag: "tag-2", size: 14 } } };
}

describe("a file's page: Edit in the document window", () => {
  it("saves the edit whole with the change tag it read, and reads Versions and History again", async () => {
    let content = "first words";
    const sent = await openNotes({
      [`GET ${CONTENT_PATH}`]: () => ({ status: 206, body: content }),
      [WRITE_PATH]: (body) => {
        content = (body as { content: string }).content;
        return written();
      },
    });
    expect(bar()).toEqual(["Edit", "Download", "Close"]);

    press("Edit");
    expect(editor().value).toBe(SERVED);
    expect(bar()).toEqual(["Save", "Discard", "Close"]);
    typeInEditor("second words");
    const readsBefore = sent.filter(({ request }) => request === `GET ${ENTRY_PATH}`).length;
    press("Save");

    await until(() =>
      expect(document.body.textContent).toContain(
        "notes.txt saved. The earlier copy is one of its versions.",
      ),
    );
    expect(sent.find(({ request }) => request === WRITE_PATH)?.body).toMatchObject({
      folderId: SPECS_ID,
      name: "notes.txt",
      content: "second words",
      changeTag: "tag-1",
    });
    await until(() => expect(dialog().querySelector("textarea")).toBeNull());
    expect(dialog().textContent).toContain("second words");
    expect(bar()).toEqual(["Edit", "Download", "Close"]);
    // The save's own read of where the file is, then Versions read again.
    expect(sent.filter(({ request }) => request === `GET ${ENTRY_PATH}`).length).toBeGreaterThan(
      readsBefore + 1,
    );
    expect(
      sent.filter(
        ({ request }) => request === `GET /api/files-spaces/${DESIGN}/history?entryId=${LOGO_ID}`,
      ).length,
    ).toBeGreaterThan(1);
  });

  it("keeps the edit and says so when the file changed meanwhile", async () => {
    await openNotes({
      [WRITE_PATH]: () => ({
        status: 409,
        body: { kind: "changed-since-read", message: CHANGED_WORDS, path: "Specs/notes.txt" },
      }),
    });
    press("Edit");
    typeInEditor("my edit");
    press("Save");

    await until(() => expect(dialog().textContent).toContain("notes.txt wasn't saved"));
    expect(dialog().textContent).toContain("changed since you read it");
    expect(editor().value).toBe("my edit");
    expect(bar()).toEqual(["Save", "Read it again", "Discard", "Close"]);
  });

  it("reads the file again after asking, and saves over it with its new change tag", async () => {
    let entryReads = 0;
    const sent = await openNotes({
      [`GET ${ENTRY_PATH}`]: () => {
        entryReads += 1;
        // The file as another writer left it, from the save's read on.
        return {
          status: 200,
          body:
            entryReads > 1
              ? { ...NOTES_PAGE, entry: { ...NOTES, changeTag: "tag-9" } }
              : NOTES_PAGE,
        };
      },
      [WRITE_PATH]: (body) =>
        (body as { changeTag?: string }).changeTag === "tag-9"
          ? written()
          : {
              status: 409,
              body: { kind: "changed-since-read", message: CHANGED_WORDS, path: "Specs/notes.txt" },
            },
    });
    press("Edit");
    typeInEditor("my edit");
    press("Save");
    await until(() => expect(bar()).toContain("Read it again"));

    press("Read it again");
    expect(dialog().querySelector(".dialog-step")?.textContent).toContain("Read it again?");
    expect(editor().value).toBe("my edit");
    const step = dialog().querySelector<HTMLElement>(".dialog-bar");
    act(() => (step && buttonNamed(step, "Read it again"))?.click());

    await until(() => expect(editor().value).toBe(SERVED));
    expect(dialog().textContent).not.toContain("wasn't saved");
    expect(bar()).toEqual(["Save", "Discard", "Close"]);
    typeInEditor("after reading again");
    press("Save");
    await until(() => expect(document.body.textContent).toContain("notes.txt saved."));
    expect(sent.filter(({ request }) => request === WRITE_PATH).at(-1)?.body).toMatchObject({
      changeTag: "tag-9",
      content: "after reading again",
    });
  });

  it("closes at once on a press outside while the edit changes nothing", async () => {
    await openNotes();
    press("Edit");
    const backdrop = dialog().parentElement;
    const pressOutside = (): void => {
      for (const type of ["pointerdown", "pointerup", "click"]) {
        act(() =>
          backdrop?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })),
        );
      }
    };
    // Nothing edited yet: it closes at once.
    typeInEditor(SERVED);
    pressOutside();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("asks before a press outside closes an edit that isn't saved", async () => {
    await openNotes();
    press("Edit");
    typeInEditor("unsaved");
    const backdrop = dialog().parentElement;
    for (const type of ["pointerdown", "pointerup", "click"]) {
      act(() => backdrop?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })));
    }
    expect(dialog().querySelector(".dialog-step")?.textContent).toContain("Close without saving?");
    press("Cancel");
    expect(editor().value).toBe("unsaved");
  });

  it("opens a text file over 1 MB read-only, with its first 1 MB", async () => {
    await openNotes({}, { ...NOTES_PAGE, entry: { ...NOTES, size: 2 * 1024 * 1024 } });
    expect(bar()).toEqual(["Download", "Close"]);
    expect(dialog().textContent).toContain(
      "Only its first 1 MB shows here. The rest is in the download.",
    );
  });

  it("offers no Edit on a version", async () => {
    stubService({
      ...answers(NOTES_PAGE),
      [`GET /api/files-spaces/${DESIGN}/bin/${NEWER_VERSION}/content`]: () => ({
        status: 206,
        body: "older words",
      }),
    });
    const { page } = await openPage(`/files-spaces/${DESIGN}/files/${LOGO_ID}`, {
      "/files-spaces/$filesSpaceId/files/$fileId": ShownFilePage,
    });
    await until(() => expect(page.querySelector("h2")?.textContent).toBe("notes.txt"));
    act(() =>
      versionAction(page, openVersionLabel(LOGO_PAGE.versions[0]?.replacedAt ?? ""))?.click(),
    );
    await until(() => expect(dialog().textContent).toContain("older words"));
    expect(bar()).toEqual(["Download", "Close"]);
  });
});
