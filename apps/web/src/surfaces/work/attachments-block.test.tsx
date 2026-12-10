import type { FilesSpace, FilesSpaceEntry, FilesSpaceFolderPage } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { AttachmentsBlock } from "./attachments-block.tsx";

const TASK_ID = "7a1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c";
const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const ROOT_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b00";
const NOTES_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";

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

function anEntry(id: string, name: string, kind: "file" | "folder"): FilesSpaceEntry {
  return {
    id,
    filesSpaceId: DESIGN,
    name,
    path: name,
    kind,
    size: kind === "file" ? 2400 : 0,
    modifiedAt: null,
    changeTag: null,
    mediaType: kind === "file" ? "text/markdown" : null,
    text: kind === "file" ? true : null,
    nameProblems: [],
    itemCount: kind === "folder" ? 1 : null,
  };
}

const ROOT_PAGE: FilesSpaceFolderPage = {
  folder: anEntry(ROOT_ID, "", "folder"),
  ancestors: [],
  entries: [anEntry(NOTES_ID, "notes.md", "file")],
  next: null,
};

const ANSWERS: Answers = {
  [`GET /api/tasks/${TASK_ID}/attachments`]: () => ({ status: 200, body: [] }),
  "GET /api/files-spaces": () => ({ status: 200, body: [DESIGN_DOCS] }),
  "GET /api/projects": () => ({ status: 200, body: [] }),
  [`GET /api/files-spaces/${DESIGN}/folders/root`]: () => ({ status: 200, body: ROOT_PAGE }),
  [`POST /api/tasks/${TASK_ID}/attachments/files-space-links`]: () => ({ status: 201, body: [] }),
};

function pressed(name: string): void {
  const button = buttonNamed(document.body, name);
  if (button === undefined) throw new Error(`There is no ${name}.`);
  act(() => button.click());
}

describe("a Task's Attachments block", () => {
  afterEach(() => {
    closePage();
    localStorage.clear();
  });

  it("offers Upload files and From a Files space under Add, and attaches picks as links", async () => {
    const sent = stubService(ANSWERS);
    await openPage("/", {
      "/": () => (
        <AttachmentsBlock
          owner={{ kind: "task", taskId: TASK_ID }}
          ownerTitle="Fix the login"
          projectIds={["api-service"]}
        />
      ),
    });

    pressed("Add");
    expect(buttonNamed(document.body, "Upload files")).toBeDefined();
    pressed("From a Files space");

    await until(() => expect(buttonNamed(document.body, "Pick notes.md")).toBeDefined());
    expect(document.querySelector("[role='dialog'] h2")?.textContent).toBe(
      "Attach from a Files space",
    );
    pressed("Pick notes.md");
    pressed("Attach 1 link");

    await until(() => expect(document.querySelector("[role='dialog']")).toBeNull());
    expect(
      sent.find(({ request }) => request.endsWith("/attachments/files-space-links"))?.body,
    ).toEqual({ entries: [{ filesSpaceId: DESIGN, entryId: NOTES_ID }] });
  });
});
