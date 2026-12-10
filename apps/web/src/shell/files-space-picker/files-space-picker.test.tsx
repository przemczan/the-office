import type {
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  FilesSpaceOnClash,
} from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import { act, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { saveAttachmentToFilesSpace } from "../../api/files.ts";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  typed,
  until,
  type Answers,
} from "../page.fixtures.tsx";
import {
  FilesSpacePicker,
  READING_WORK,
  useFilesSpacePickerStep,
  type AttachedAs,
  type FilesSpacePickerUse,
  type FilesSpacePickerWorkOrReading,
  type PickedEntry,
  type PickedFolder,
  type PickedFolderAt,
} from "./files-space-picker.tsx";
import { lastFolderStorageKey } from "./picker-start.ts";

const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const STUDIO = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";
const ROOT_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b00";
const SPECS_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const NOTES_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";
const PLAN_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b03";
const SAVED_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b04";
const PROJECT_ID = "2c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const ATTACHMENT_ID = "3c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";

function aFilesSpace(id: string, name: string, changes: Partial<FilesSpace> = {}): FilesSpace {
  return {
    id,
    name,
    storage: { kind: "local-disk", folder: null },
    credentials: {},
    unreachable: null,
    lastAnsweredAt: null,
    copy: null,
    lastCopy: null,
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
const PLAN = anEntry(PLAN_ID, "plan.md", "Specs/plan.md", "file");

const ROOT_PAGE: FilesSpaceFolderPage = {
  folder: ROOT,
  ancestors: [],
  entries: [NOTES, SPECS],
  next: null,
};
const SPECS_PAGE: FilesSpaceFolderPage = {
  folder: SPECS,
  ancestors: [ROOT],
  entries: [PLAN],
  next: null,
};

function answers(filesSpaces: readonly FilesSpace[] = DEFAULT_SPACES): Answers {
  return {
    "GET /api/files-spaces": () => ({ status: 200, body: filesSpaces }),
    "GET /api/projects": () => ({ status: 200, body: [] }),
    [`GET /api/files-spaces/${DESIGN}/folders/root`]: () => ({ status: 200, body: ROOT_PAGE }),
    [`GET /api/files-spaces/${DESIGN}/folders/${SPECS_ID}`]: () => ({
      status: 200,
      body: SPECS_PAGE,
    }),
  };
}

const DEFAULT_SPACES = [
  aFilesSpace(DESIGN, "Design docs"),
  aFilesSpace(STUDIO, "Studio share", {
    unreachable: { error: "The share doesn't answer.", since: "2026-12-01T09:00:00.000Z" },
  }),
];

const WITH_PROJECT_SPACE = [
  aFilesSpace(DESIGN, "Design docs", {
    projectSpaces: [{ projectId: PROJECT_ID, projectName: "The Office", folderId: SPECS_ID }],
  }),
  aFilesSpace(STUDIO, "Studio share"),
];

/** A page holding the picker in a window of its own until it closes. */
function PickerPage({
  makeUse,
  onClosed,
}: {
  readonly makeUse: (close: () => void) => FilesSpacePickerUse;
  readonly onClosed: () => void;
}): ReactNode {
  const [open, setOpen] = useState(true);
  const close = (): void => {
    onClosed();
    setOpen(false);
  };
  return open ? <FilesSpacePicker use={makeUse(close)} onClose={close} /> : null;
}

/** Opens the picker in a window of its own for the use `makeUse` makes, closing it on Close. */
async function openPicker(
  makeUse: (close: () => void) => FilesSpacePickerUse,
): Promise<{ readonly closed: () => number }> {
  let closes = 0;
  await openPage("/", {
    "/": () => <PickerPage makeUse={makeUse} onClosed={() => (closes += 1)} />,
  });
  return { closed: () => closes };
}

function moveUse(
  chosen: PickedFolder[],
  refuse?: (folder: PickedFolderAt) => string | undefined,
): FilesSpacePickerUse {
  return {
    kind: "move",
    title: "Move notes.md to…",
    chooseLabel: "Move here",
    startAt: { filesSpaceId: DESIGN, folderId: null },
    refuse,
    onChoose: (folder) => chosen.push(folder),
  };
}

function picker(): HTMLElement {
  const dialog = document.querySelector<HTMLElement>("[role='dialog']");
  if (dialog === null) throw new Error("The picker isn't open.");
  return dialog;
}

function button(name: string): HTMLButtonElement {
  const found = buttonNamed(picker(), name);
  if (found === undefined) throw new Error(`There is no ${name}.`);
  return found;
}

function title(): string {
  return picker().querySelector("h2")?.textContent ?? "";
}

function shownFolder(): string | null | undefined {
  return picker().querySelector("[aria-current='page']")?.textContent;
}

function findByName(text: string): void {
  const input = picker().querySelector<HTMLInputElement>("input[aria-label='Find by name']");
  if (input === null) throw new Error("There is no Find by name.");
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function attachUse(
  attached: { picked: readonly PickedEntry[]; as: AttachedAs }[],
  changes: Partial<Extract<FilesSpacePickerUse, { kind: "attach" }>> = {},
): FilesSpacePickerUse {
  return {
    kind: "attach",
    onAttach: async (picked, as) => {
      attached.push({ picked, as });
      return picked.length;
    },
    ...changes,
  };
}

function Host({ onChosen }: { readonly onChosen: (folder: PickedFolder) => void }): ReactNode {
  const [picking, setPicking] = useState(false);
  const step = useFilesSpacePickerStep(
    picking
      ? {
          kind: "copy",
          title: "Copy notes.md to…",
          chooseLabel: "Copy here",
          startAt: { filesSpaceId: DESIGN, folderId: null },
          onChoose: (folder) => {
            setPicking(false);
            onChosen(folder);
          },
        }
      : undefined,
    () => setPicking(false),
  );
  return (
    <Dialog
      size="large"
      title="notes.md"
      step={step}
      onClose={() => undefined}
      actions={<Button onClick={() => setPicking(true)}>Pick a folder</Button>}
    >
      <p>The viewer</p>
    </Dialog>
  );
}

/** Attach whose work is read after the picker opened, as a window opened from an Attachment. */
function WorkReadLate(): ReactNode {
  const [work, setWork] = useState<FilesSpacePickerWorkOrReading>(READING_WORK);
  return (
    <>
      <button type="button" onClick={() => setWork({ projectIds: [PROJECT_ID] })}>
        The work is read
      </button>
      <FilesSpacePicker use={attachUse([], { work })} onClose={() => undefined} />
    </>
  );
}

describe("the Files space picker", () => {
  afterEach(() => {
    closePage();
    localStorage.clear();
  });

  describe("choosing a folder to move or copy to", () => {
    it("shows the Places and the folder's folders, its files dimmed", async () => {
      stubService(answers());
      await openPicker(() => moveUse([]));

      await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());
      expect(title()).toBe("Move notes.md to…");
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
      expect(picker().querySelector("[role='checkbox']")).toBeNull();
    });

    it("opens a folder and chooses the folder shown", async () => {
      stubService(answers());
      const chosen: PickedFolder[] = [];
      await openPicker(() => moveUse(chosen));
      await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());

      act(() => button("Specs").click());
      await until(() => expect(shownFolder()).toBe("Specs"));
      act(() => button("Move here").click());

      expect(chosen).toEqual([
        {
          filesSpaceId: DESIGN,
          filesSpaceName: "Design docs",
          folderId: SPECS_ID,
          folderName: "Specs",
        },
      ]);
    });

    it("opens the focused row's folder on Enter and the parent on Backspace", async () => {
      stubService(answers());
      await openPicker(() => moveUse([]));
      await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());

      act(() => {
        button("Specs").dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      });
      await until(() => expect(shownFolder()).toBe("Specs"));
      act(() => {
        picker()
          .querySelector(".files-space-picker-row")
          ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
      });

      await until(() => expect(shownFolder()).toBe("Design docs"));
    });

    it("chooses a Files space's root as no folder, named by the Files space", async () => {
      stubService(answers());
      const chosen: PickedFolder[] = [];
      await openPicker(() => moveUse(chosen));
      await until(() => expect(button("Move here").disabled).toBe(false));

      act(() => button("Move here").click());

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
      stubService(answers());
      const chosen: PickedFolder[] = [];
      await openPicker(() =>
        moveUse(chosen, (folder) =>
          folder.path === "" ? "They are already in this folder." : undefined,
        ),
      );
      await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());

      expect(button("Move here").disabled).toBe(true);
      expect(button("Move here").title).toBe("They are already in this folder.");
      act(() => button("Specs").click());
      await until(() => expect(button("Move here").disabled).toBe(false));
      expect(chosen).toEqual([]);
    });

    it("can't choose in an Unreachable Files space, and says so", async () => {
      stubService(answers());
      await openPicker(() => moveUse([]));
      await until(() => expect(buttonNamed(picker(), "Studio share")).toBeDefined());

      act(() => button("Studio share").click());

      await until(() => expect(picker().textContent).toContain("The share doesn't answer."));
      expect(button("Move here").disabled).toBe(true);
      expect(button("Move here").title).toBe("Studio share is unreachable.");
    });

    it("can't choose in a Files space being copied, nor make a folder there, and says so", async () => {
      stubService(
        answers([
          aFilesSpace(DESIGN, "Design docs", {
            copy: { files: { done: 1, total: 4 }, bytes: { done: 10, total: 40 } },
          }),
        ]),
      );
      await openPicker(() => moveUse([]));
      await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());

      expect(button("Move here").disabled).toBe(true);
      expect(button("Move here").title).toBe("Design docs is read-only while it is copied.");
      expect(button("New folder").disabled).toBe(true);
      expect(button("New folder").title).toBe("Design docs is read-only while it is copied.");
    });

    it("lists every Project space", async () => {
      stubService(answers(WITH_PROJECT_SPACE));
      await openPicker(() => moveUse([]));

      await until(() =>
        expect(picker().querySelector("nav[aria-label='Places']")?.textContent).toContain(
          "Project spaces",
        ),
      );
      expect(picker().textContent).not.toContain("For this work");
    });

    it("makes a new folder and opens it, or says a name is already there", async () => {
      const sent = stubService({
        ...answers(),
        [`POST /api/files-spaces/${DESIGN}/folders`]: (body) =>
          (body as { name: string }).name === "Specs"
            ? {
                status: 409,
                body: { kind: "name-already-there", message: "Specs is there.", path: "Specs" },
              }
            : { status: 201, body: { entry: SPECS } },
      });
      await openPicker(() => moveUse([]));
      await until(() => expect(buttonNamed(picker(), "New folder")?.disabled).toBe(false));

      act(() => button("New folder").click());
      typed(picker(), "Name", "Specs");
      act(() => button("Make folder").click());
      await until(() => expect(picker().textContent).toContain("Specs is already in Design docs."));
      typed(picker(), "Name", "Specs 2");
      act(() => button("Make folder").click());

      await until(() => expect(shownFolder()).toBe("Specs"));
      expect(
        sent.filter(({ request }) => request.startsWith("POST")).map(({ body }) => body),
      ).toEqual([
        { folderId: null, name: "Specs", onClash: "ask" },
        { folderId: null, name: "Specs 2", onClash: "ask" },
      ]);
    });

    it("finds by name in the Files space shown, a folder found opening", async () => {
      stubService({
        ...answers(),
        [`GET /api/files-space-entries/search?q=spe&filesSpaceId=${DESIGN}`]: () => ({
          status: 200,
          body: [
            { filesSpaceName: "Design docs", entry: SPECS },
            { filesSpaceName: "Design docs", entry: PLAN },
          ],
        }),
      });
      await openPicker(() => moveUse([]));
      await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());

      findByName("spe");

      await until(() =>
        expect(picker().querySelector("ul[aria-label='Matches for spe']")).not.toBeNull(),
      );
      const rows = [...picker().querySelectorAll("li.files-space-picker-row")];
      expect(rows[1]?.textContent).toContain("plan.md");
      expect(rows[1]?.textContent).toContain("Design docs › Specs");
      act(() => button("Specs").click());
      await until(() => expect(shownFolder()).toBe("Specs"));
      expect(picker().querySelector("ul[aria-label='Matches for spe']")).toBeNull();
    });

    it("closes on Close", async () => {
      stubService(answers());
      const { closed } = await openPicker(() => moveUse([]));

      act(() => button("Close").click());

      expect(closed()).toBe(1);
    });

    it("says there is no Files space yet, with the way to Settings", async () => {
      stubService(answers([]));
      await openPicker(() => moveUse([]));

      await until(() => expect(picker().textContent).toContain("No Files space yet."));
      expect(picker().querySelector("a")?.getAttribute("href")).toBe("/settings/files-spaces");
      expect(buttonNamed(picker(), "Move here")).toBeUndefined();
    });
  });

  describe("attaching", () => {
    it("picks across folders, lists the picks and attaches them as links", async () => {
      stubService(answers());
      const attached: { picked: readonly PickedEntry[]; as: AttachedAs }[] = [];
      const { closed } = await openPicker(() => attachUse(attached));
      await until(() => expect(buttonNamed(picker(), "Pick notes.md")).toBeDefined());
      expect(title()).toBe("Attach from a Files space");
      expect(buttonNamed(picker(), "New folder")).toBeUndefined();

      act(() => button("Pick notes.md").click());
      act(() => button("Specs").click());
      await until(() => expect(buttonNamed(picker(), "Pick plan.md")).toBeDefined());
      act(() => button("Pick plan.md").click());

      const strip = picker().querySelector("[aria-label='Picked']");
      expect(strip?.textContent).toContain("notes.md");
      expect(strip?.textContent).toContain("plan.md");
      expect(strip?.textContent).toContain("2 picked");
      act(() => button("Attach 2 links").click());

      await until(() => expect(closed()).toBe(1));
      expect(attached).toEqual([
        {
          picked: [
            { filesSpaceName: "Design docs", entry: NOTES },
            { filesSpaceName: "Design docs", entry: PLAN },
          ],
          as: "links",
        },
      ]);
      await until(() => expect(document.body.textContent).toContain("2 links attached"));
      expect(JSON.parse(localStorage.getItem(lastFolderStorageKey("attach")) ?? "null")).toEqual({
        filesSpaceId: DESIGN,
        folderId: SPECS_ID,
      });
    });

    it("counts in its toast only the links the work didn't have already", async () => {
      stubService(answers());
      const { closed } = await openPicker(() =>
        attachUse([], { onAttach: async (picked) => picked.length - 1 }),
      );
      await until(() => expect(buttonNamed(picker(), "Pick notes.md")).toBeDefined());
      act(() => button("Pick notes.md").click());
      act(() => button("Pick Specs").click());

      act(() => button("Attach 2 links").click());

      await until(() => expect(closed()).toBe(1));
      await until(() => expect(document.body.textContent).toContain("1 link attached"));
    });

    it("picks a file on Space or a press of its box, never on Enter", async () => {
      stubService(answers());
      await openPicker(() => attachUse([]));
      await until(() => expect(buttonNamed(picker(), "Pick notes.md")).toBeDefined());
      const box = button("Pick notes.md");

      const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
      act(() => {
        box.dispatchEvent(enter);
      });

      expect(enter.defaultPrevented).toBe(true);
      expect(box.getAttribute("aria-checked")).toBe("false");
    });

    it("holds both actions while nothing is picked, and copies while a folder is", async () => {
      stubService(answers());
      await openPicker(() => attachUse([]));
      await until(() => expect(buttonNamed(picker(), "Pick Specs")).toBeDefined());

      expect(button("Attach links").disabled).toBe(true);
      expect(button("Attach links").title).toBe("Pick a file or folder first.");
      expect(button("Attach copies").disabled).toBe(true);
      expect(button("Attach copies").title).toBe("Pick a file or folder first.");
      act(() => button("Pick Specs").click());

      expect(button("Attach 1 link").disabled).toBe(false);
      expect(button("Attach copies").disabled).toBe(true);
      expect(button("Attach copies").title).toBe("A folder is always attached as a link.");
      act(() => button("Leave out Specs").click());

      expect(picker().querySelector("[aria-label='Picked']")).toBeNull();
      expect(button("Attach links").disabled).toBe(true);
    });

    it("attaches copies of files, and shows a refusal without closing", async () => {
      stubService(answers());
      let refuse = true;
      const attached: { picked: readonly PickedEntry[]; as: AttachedAs }[] = [];
      const { closed } = await openPicker(() =>
        attachUse(attached, {
          onAttach: async (picked, as) => {
            if (refuse) throw new Error("notes.md can't be read.");
            attached.push({ picked, as });
            return picked.length;
          },
        }),
      );
      await until(() => expect(buttonNamed(picker(), "Pick notes.md")).toBeDefined());
      act(() => button("Pick notes.md").click());

      act(() => button("Attach copies").click());
      await until(() => expect(picker().textContent).toContain("notes.md can't be read."));
      expect(closed()).toBe(0);
      refuse = false;
      act(() => button("Attach copies").click());

      await until(() => expect(closed()).toBe(1));
      expect(attached.map(({ as }) => as)).toEqual(["copies"]);
      await until(() => expect(document.body.textContent).toContain("1 copy attached"));
    });

    it("says nothing is attached yet while its window holds the picks until the work is added", async () => {
      stubService(answers());
      const attached: { picked: readonly PickedEntry[]; as: AttachedAs }[] = [];
      const { closed } = await openPicker(() => attachUse(attached, { heldUntilAdded: true }));
      await until(() => expect(buttonNamed(picker(), "Pick notes.md")).toBeDefined());
      act(() => button("Pick notes.md").click());

      act(() => button("Attach 1 link").click());

      await until(() => expect(closed()).toBe(1));
      expect(attached.map(({ as }) => as)).toEqual(["links"]);
      expect(document.body.textContent).not.toContain("1 link attached");
    });

    it("starts in the work's Project space, listed first For this work", async () => {
      stubService(answers(WITH_PROJECT_SPACE));
      await openPicker(() => attachUse([], { work: { projectIds: [PROJECT_ID] } }));

      await until(() => expect(shownFolder()).toBe("Specs"));
      const places = picker().querySelector("nav[aria-label='Places']");
      const groups = [...(places?.querySelectorAll("h3") ?? [])].map((group) => group.textContent);
      expect(groups).toEqual(["For this work", "Files spaces"]);
      expect(places?.querySelector("[aria-current='location']")?.textContent).toContain(
        "The Office",
      );
    });

    it("starts in the folder this browser used last, or the first root once it is gone", async () => {
      localStorage.setItem(
        lastFolderStorageKey("attach"),
        JSON.stringify({ filesSpaceId: DESIGN, folderId: SPECS_ID }),
      );
      stubService(answers());
      await openPicker(() => attachUse([]));
      await until(() => expect(shownFolder()).toBe("Specs"));
      closePage();

      localStorage.setItem(
        lastFolderStorageKey("attach"),
        JSON.stringify({ filesSpaceId: DESIGN, folderId: NOTES_ID }),
      );
      stubService(answers());
      await openPicker(() => attachUse([]));

      await until(() => expect(shownFolder()).toBe("Design docs"));
      expect(localStorage.getItem(lastFolderStorageKey("attach"))).toBeNull();
    });

    it("waits for the work being read before it starts, never showing another folder first", async () => {
      localStorage.setItem(
        lastFolderStorageKey("attach"),
        JSON.stringify({ filesSpaceId: DESIGN, folderId: null }),
      );
      const sent = stubService(answers(WITH_PROJECT_SPACE));
      await openPage("/", { "/": () => <WorkReadLate /> });
      await until(() =>
        expect(sent.some(({ request }) => request === "GET /api/files-spaces")).toBe(true),
      );
      await until(() => expect(title()).toBe("Attach from a Files space"));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });

      expect(shownFolder()).toBeUndefined();
      act(() => buttonNamed(document.body, "The work is read")?.click());

      await until(() => expect(shownFolder()).toBe("Specs"));
      expect(sent.some(({ request }) => request.endsWith("/folders/root"))).toBe(false);
    });

    it("keeps the folder this browser used last when it fails to read but isn't gone", async () => {
      localStorage.setItem(
        lastFolderStorageKey("attach"),
        JSON.stringify({ filesSpaceId: DESIGN, folderId: SPECS_ID }),
      );
      stubService({
        ...answers(),
        [`GET /api/files-spaces/${DESIGN}/folders/${SPECS_ID}`]: () => ({
          status: 503,
          body: { message: "Design docs doesn't answer." },
        }),
      });
      await openPicker(() => attachUse([]));

      await until(() => expect(picker().textContent).toContain("Design docs doesn't answer."));
      expect(buttonNamed(picker(), "Try again")).toBeDefined();
      expect(localStorage.getItem(lastFolderStorageKey("attach"))).not.toBeNull();
    });

    it("picks a match found by name", async () => {
      stubService({
        ...answers(),
        [`GET /api/files-space-entries/search?q=plan&filesSpaceId=${DESIGN}`]: () => ({
          status: 200,
          body: [{ filesSpaceName: "Design docs", entry: PLAN }],
        }),
      });
      await openPicker(() => attachUse([]));
      await until(() => expect(buttonNamed(picker(), "Pick notes.md")).toBeDefined());

      findByName("plan");
      await until(() => expect(buttonNamed(picker(), "Pick plan.md")).toBeDefined());
      act(() => button("Pick plan.md").click());

      expect(picker().querySelector("[aria-label='Picked']")?.textContent).toContain("plan.md");
    });
  });

  describe("saving", () => {
    const SAVE_PATH = `POST /api/attachments/${ATTACHMENT_ID}/files-space-saves`;

    function saveUse(clashes: FilesSpaceOnClash[]): FilesSpacePickerUse {
      return {
        kind: "save",
        name: "notes.md",
        onSave: (folder, onClash) => {
          clashes.push(onClash);
          return saveAttachmentToFilesSpace(
            ATTACHMENT_ID,
            folder.filesSpaceId,
            folder.folderId,
            onClash,
          );
        },
      };
    }

    it("saves here, asks when the name is already there, and saves again with the answer", async () => {
      const sent = stubService({
        ...answers(),
        [SAVE_PATH]: (body) =>
          (body as { onClash: FilesSpaceOnClash }).onClash === "ask"
            ? {
                status: 409,
                body: {
                  kind: "name-already-there",
                  message: "notes.md is there.",
                  path: "notes.md",
                },
              }
            : {
                status: 201,
                body: { entry: { ...NOTES, id: SAVED_ID, name: "notes (2).md" } },
              },
      });
      const clashes: FilesSpaceOnClash[] = [];
      const { closed } = await openPicker(() => saveUse(clashes));
      await until(() => expect(buttonNamed(picker(), "Save here")?.disabled).toBe(false));
      expect(title()).toBe("Save to a Files space");

      act(() => button("Save here").click());
      await until(() =>
        expect(picker().textContent).toContain("notes.md is already in Design docs"),
      );
      expect(picker().textContent).toContain("The new one is named notes (2).md.");
      act(() => button("Continue").click());

      await until(() => expect(closed()).toBe(1));
      expect(clashes).toEqual(["ask", "keep-both"]);
      expect(sent.filter(({ request }) => request === SAVE_PATH).map(({ body }) => body)).toEqual([
        { id: DESIGN, folderId: null, onClash: "ask" },
        { id: DESIGN, folderId: null, onClash: "keep-both" },
      ]);
      await until(() =>
        expect(document.body.textContent).toContain("notes (2).md saved to Design docs."),
      );
      const open = [...document.querySelectorAll("a")].find(
        ({ textContent }) => textContent === "Open",
      );
      expect(open?.getAttribute("href")).toBe(`/files-spaces/${DESIGN}/files/${SAVED_ID}`);
    });

    it("starts in the folder this browser saved to last, and saves there", async () => {
      localStorage.setItem(
        lastFolderStorageKey("save"),
        JSON.stringify({ filesSpaceId: DESIGN, folderId: SPECS_ID }),
      );
      const sent = stubService({
        ...answers(),
        [SAVE_PATH]: () => ({ status: 201, body: { entry: { ...PLAN, id: SAVED_ID } } }),
      });
      const { closed } = await openPicker(() => saveUse([]));

      await until(() => expect(shownFolder()).toBe("Specs"));
      await until(() => expect(button("Save here").disabled).toBe(false));
      act(() => button("Save here").click());

      await until(() => expect(closed()).toBe(1));
      expect(sent.filter(({ request }) => request === SAVE_PATH).map(({ body }) => body)).toEqual([
        { id: DESIGN, folderId: SPECS_ID, onClash: "ask" },
      ]);
    });

    it("saves nothing on Skip when the name is already there, and closes", async () => {
      const sent = stubService({
        ...answers(),
        [SAVE_PATH]: () => ({
          status: 409,
          body: { kind: "name-already-there", message: "notes.md is there.", path: "notes.md" },
        }),
      });
      const clashes: FilesSpaceOnClash[] = [];
      const { closed } = await openPicker(() => saveUse(clashes));
      await until(() => expect(buttonNamed(picker(), "Save here")?.disabled).toBe(false));

      act(() => button("Save here").click());
      await until(() => expect(buttonNamed(picker(), "Continue")).toBeDefined());
      const skip = [...picker().querySelectorAll<HTMLInputElement>("input[type='radio']")].find(
        ({ value }) => value === "skip",
      );
      act(() => skip?.click());
      act(() => button("Continue").click());

      await until(() => expect(closed()).toBe(1));
      expect(clashes).toEqual(["ask"]);
      expect(sent.filter(({ request }) => request === SAVE_PATH)).toHaveLength(1);
    });

    it("replaces with Replace, and Cancel goes back to the folder", async () => {
      stubService({
        ...answers(),
        [SAVE_PATH]: (body) =>
          (body as { onClash: FilesSpaceOnClash }).onClash === "ask"
            ? {
                status: 409,
                body: {
                  kind: "name-already-there",
                  message: "notes.md is there.",
                  path: "notes.md",
                },
              }
            : { status: 201, body: { entry: { ...NOTES, id: SAVED_ID } } },
      });
      const clashes: FilesSpaceOnClash[] = [];
      const { closed } = await openPicker(() => saveUse(clashes));
      await until(() => expect(buttonNamed(picker(), "Save here")?.disabled).toBe(false));

      act(() => button("Save here").click());
      await until(() => expect(buttonNamed(picker(), "Continue")).toBeDefined());
      act(() => button("Cancel").click());
      expect(buttonNamed(picker(), "Continue")).toBeUndefined();
      act(() => button("Save here").click());
      await until(() => expect(buttonNamed(picker(), "Continue")).toBeDefined());
      const replace = [...picker().querySelectorAll<HTMLInputElement>("input[type='radio']")].find(
        ({ value }) => value === "replace",
      );
      act(() => replace?.click());
      act(() => button("Continue").click());

      await until(() => expect(closed()).toBe(1));
      expect(clashes).toEqual(["ask", "ask", "replace"]);
    });
  });

  describe("as a step of a host window", () => {
    it("takes the window's title, body and bar, and Cancel goes back", async () => {
      stubService(answers());
      const chosen: PickedFolder[] = [];
      await openPage("/", { "/": () => <Host onChosen={(folder) => chosen.push(folder)} /> });

      act(() => button("Pick a folder").click());
      await until(() => expect(buttonNamed(picker(), "Specs")).toBeDefined());
      expect(title()).toBe("Copy notes.md to…");
      expect(buttonNamed(picker(), "Close")).toBeUndefined();
      act(() => button("Cancel").click());

      expect(title()).toBe("notes.md");
      expect(buttonNamed(picker(), "Pick a folder")).toBeDefined();
      act(() => button("Pick a folder").click());
      await until(() => expect(buttonNamed(picker(), "Copy here")?.disabled).toBe(false));
      act(() => button("Copy here").click());

      expect(chosen.map(({ folderName }) => folderName)).toEqual(["Design docs"]);
      expect(title()).toBe("notes.md");
    });

    it("opens New folder at the foot of its body, Cancel going back from it first", async () => {
      stubService(answers());
      await openPage("/", { "/": () => <Host onChosen={() => undefined} /> });
      act(() => button("Pick a folder").click());
      await until(() => expect(buttonNamed(picker(), "New folder")?.disabled).toBe(false));

      act(() => button("New folder").click());
      expect(picker().querySelector(".files-space-picker-inner-step")?.textContent).toContain(
        "New folder in Design docs",
      );
      expect(buttonNamed(picker(), "Make folder")).toBeDefined();
      act(() => button("Cancel").click());

      expect(picker().querySelector(".files-space-picker-inner-step")).toBeNull();
      expect(title()).toBe("Copy notes.md to…");
    });
  });
});
