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
