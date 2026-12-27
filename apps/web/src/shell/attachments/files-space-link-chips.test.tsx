import type { Attachment, FilesSpaceEntry, FilesSpaceLinkState } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../page.fixtures.tsx";
import { dayOf } from "../time.ts";
import { BY_YOU, SIGNED_IN } from "../user.fixtures.ts";
import { AttachmentChips } from "./attachment-chips.tsx";
import type { AttachmentRemoval } from "./remove-attachment-step.tsx";

const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const ENTRY_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const TASK_ID = "2c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const LINK_ID = "3c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";

function anEntry(changes: Partial<FilesSpaceEntry> = {}): FilesSpaceEntry {
  return {
    id: ENTRY_ID,
    filesSpaceId: DESIGN,
    name: "notes.txt",
    path: "Specs/2026/notes.txt",
    kind: "file",
    size: 11,
    modifiedAt: null,
    changeTag: "tag-1",
    mediaType: "text/plain",
    text: true,
    nameProblems: [],
    itemCount: null,
    ...changes,
  };
}

function aLink(link: FilesSpaceLinkState, name = "notes.txt"): Attachment {
  return {
    kind: "files-space-link",
    id: LINK_ID,
    owner: { kind: "task", taskId: TASK_ID },
    name,
    addedBy: { kind: "user", user: BY_YOU },
    addedAt: "2026-12-01T10:00:00.000Z",
    filesSpaceId: DESIGN,
    entryId: ENTRY_ID,
    link,
  };
}

const THERE: FilesSpaceLinkState = {
  state: "there",
  filesSpaceName: "Design docs",
  entry: anEntry(),
};

const CONTENT = `GET /api/files-spaces/${DESIGN}/entries/${ENTRY_ID}/content`;

const SIGNED_IN_ANSWERS: Answers = {
  "GET /api/account": () => ({ status: 200, body: SIGNED_IN }),
  "GET /api/roles": () => ({ status: 200, body: [] }),
};

/** The requests the page sent. */
let sent: Sent[] = [];

/** The chips on a page, the service answering `answers`. */
async function show(
  attachments: readonly Attachment[],
  answers: Answers = {},
  removal?: AttachmentRemoval,
): Promise<HTMLElement> {
  sent = stubService({ ...SIGNED_IN_ANSWERS, ...answers });
  const { page } = await openPage("/", {
    "/": () => (
      <AttachmentChips attachments={attachments} {...(removal !== undefined && { removal })} />
    ),
  });
  return page;
}

function chip(page: HTMLElement): HTMLElement {
  const found = page.querySelector<HTMLElement>(".attachment-chip");
  if (!found) throw new Error("No chip.");
  return found;
}

function opener(page: HTMLElement): HTMLElement {
  const found = chip(page).querySelector<HTMLElement>(".attachment-open");
  if (!found) throw new Error("No opener.");
  return found;
}

afterEach(closePage);

describe("a Files space link's chip", () => {
  it("shows a file's name, its Files space and folder, and the link mark", async () => {
    const page = await show([aLink(THERE)]);

    expect(shownText(opener(page))).toBe("notes.txtDesign docs › Specs › 2026");
    expect(chip(page).querySelector('[aria-label="A link to a file in a Files space"]')).not.toBe(
      null,
    );
    expect(chip(page).querySelector(".files-space-link-state")).toBeNull();
  });

  it("opens a text file in the document window, read from the Files space", async () => {
    const page = await show([aLink(THERE)], {
      [CONTENT]: () => ({ status: 200, body: "first line" }),
    });

    act(() => opener(page).click());

    // The stub answers in JSON.
    await until(() =>
      expect(document.querySelector(".plain-text-file-lines")?.textContent).toBe('"first line"'),
    );
    const download = [...document.querySelectorAll(".dialog-frame a")].find((link) =>
      link.textContent?.includes("Download"),
    );
    expect(download?.getAttribute("href")).toBe(
      `/api/files-spaces/${DESIGN}/entries/${ENTRY_ID}/content?download=true`,
    );
  });

  it.each([
    ["in the preview", LINK_ID],
    ["as text in a tool's folder", TASK_ID],
    ["as text while the tools' folders can't be read", undefined],
  ])("opens an HTML file %s", async (_, parentId) => {
    const report = anEntry({ name: "a.html", path: "radar/a.html", mediaType: "text/html" });
    const link: FilesSpaceLinkState = { ...THERE, entry: report };
    const parent = anEntry({
      id: parentId ?? LINK_ID,
      name: "radar",
      path: "radar",
      kind: "folder",
    });
    const tool = { toolId: LINK_ID, name: "Radar", filesSpaceId: DESIGN, folderId: TASK_ID };
    const page = await show([aLink(link, "a.html")], {
      [CONTENT]: () => ({ status: 200, body: "<script>" }),
      [`GET /api/files-spaces/${DESIGN}/entries/${ENTRY_ID}`]: () => ({
        status: 200,
        body: { entry: report, ancestors: [parent], versions: [] },
      }),
      "GET /api/shelf-tools-folder/marks": () =>
        parentId === undefined
          ? { status: 403, body: { message: "No." } }
          : { status: 200, body: { toolsFolder: null, tools: [tool] } },
    });

    act(() => opener(page).click());

    await until(() => expect(document.querySelector(".dialog-frame")).not.toBeNull());
    expect(document.querySelector(".dialog-frame iframe") !== null).toBe(parentId === LINK_ID);
  });

  it("opens a picture in the viewer from the Files space", async () => {
    const picture = anEntry({ name: "shot.png", path: "shot.png", mediaType: "image/png" });
    const page = await show([
      aLink({ state: "there", filesSpaceName: "Design docs", entry: picture }, "shot.png"),
    ]);

    act(() => opener(page).click());

    expect(document.querySelector(".attachment-viewer-image")?.getAttribute("src")).toBe(
      `/api/files-spaces/${DESIGN}/entries/${ENTRY_ID}/content`,
    );
    expect(document.querySelector(".attachment-viewer-caption")?.textContent).toContain(
      "Design docs › shot.png",
    );
  });

  it("downloads a file that opens in no window", async () => {
    const zip = anEntry({ name: "export.zip", path: "export.zip", mediaType: "application/zip" });
    const page = await show([
      aLink({ state: "there", filesSpaceName: "Design docs", entry: zip }, "export.zip"),
    ]);

    expect(opener(page).getAttribute("download")).toBe("export.zip");
  });

  it("shows a folder's item count and opens the folder in Files spaces", async () => {
    const folder = anEntry({
      name: "Specs",
      path: "Specs",
      kind: "folder",
      size: 0,
      mediaType: null,
      text: null,
      changeTag: null,
      itemCount: 12,
    });
    const page = await show([
      aLink({ state: "there", filesSpaceName: "Design docs", entry: folder }, "Specs"),
    ]);

    expect(shownText(opener(page))).toBe("SpecsDesign docs · 12 items");
    expect(opener(page).getAttribute("href")).toBe(`/files-spaces/${DESIGN}/folders/${ENTRY_ID}`);
    expect(
      chip(page).querySelector('[aria-label="A link to a folder in a Files space"]'),
    ).not.toBeNull();
  });

  it("says In the bin until the day it is deleted for good, where it was, and doesn't open", async () => {
    const deleteForGoodAt = "2027-01-09T10:00:00.000Z";
    const page = await show([
      aLink({
        state: "in-bin",
        filesSpaceName: "Design docs",
        kind: "file",
        name: "notes.txt",
        wasAt: "Specs/notes.txt",
        deleteForGoodAt,
      }),
    ]);

    expect(chip(page).querySelector(".files-space-link-state")?.textContent).toBe(
      `In the bin until ${dayOf(deleteForGoodAt)}`,
    );
    expect(shownText(opener(page))).toBe("notes.txtDesign docs › Specs");
    expect(opener(page).tagName).toBe("SPAN");
  });

  it.each([
    [{ state: "deleted", name: "notes.txt" }, "Deleted"],
    [{ state: "gone", name: null }, "Gone"],
    [{ state: "files-space-removed" }, "Files space removed"],
  ] as const)("says what is missing: %j", async (link, words) => {
    const page = await show([aLink(link)]);

    expect(chip(page).querySelector(".files-space-link-state")?.textContent).toBe(words);
    expect(shownText(opener(page))).toBe("notes.txt");
    expect(opener(page).tagName).toBe("SPAN");
    expect(chip(page).querySelector('[aria-label="A link to a Files space"]')).not.toBeNull();
  });

  it("says Unreachable with its error, and Try again checks the connection", async () => {
    const page = await show(
      [
        aLink({
          state: "unreachable",
          filesSpaceName: "Studio share",
          unreachable: { error: "The share doesn't answer.", since: "2026-12-01T09:00:00Z" },
        }),
      ],
      { [`POST /api/files-spaces/${DESIGN}/connection-check`]: () => ({ status: 500 }) },
    );

    expect(chip(page).querySelector(".files-space-link-state")?.textContent).toBe("Unreachable");
    expect(
      chip(page).querySelector('[aria-label="Studio share: The share doesn\'t answer."]'),
    ).not.toBeNull();
    act(() => buttonNamed(chip(page), "Try again")?.click());

    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(
        `POST /api/files-spaces/${DESIGN}/connection-check`,
      ),
    );
  });

  it("removes only the link, its Remove window saying the file stays in its Files space", async () => {
    const page = await show(
      [aLink(THERE)],
      { [CONTENT]: () => ({ status: 200, body: "first line" }) },
      { owner: "Task" },
    );
    act(() => opener(page).click());
    await until(() => expect(buttonNamed(document, "Remove")?.disabled).toBe(false));

    act(() => buttonNamed(document, "Remove")?.click());

    expect(document.querySelector(".dialog-step")?.textContent).toContain(
      "It leaves this Task for everyone. The file stays in its Files space. This can't be undone.",
    );
    expect(buttonNamed(document, "Remove the link")).toBeDefined();
    expect(buttonNamed(document, "Save to a Files space")).toBeUndefined();
  });
});

describe("a Files space copy's chip", () => {
  it("shows where it was copied from under its name", async () => {
    const copy: Attachment = {
      kind: "file",
      id: LINK_ID,
      owner: { kind: "task", taskId: TASK_ID },
      name: "export.zip",
      addedBy: { kind: "user", user: BY_YOU },
      addedAt: "2026-12-01T10:00:00.000Z",
      mediaType: "application/zip",
      size: 64,
      text: false,
      copiedFrom: { filesSpaceId: DESIGN, filesSpaceName: "Design docs", path: "Out/export.zip" },
    };
    const page = await show([copy]);

    expect(shownText(opener(page))).toBe("export.zipCopied from Design docs › Out › export.zip");
  });
});
