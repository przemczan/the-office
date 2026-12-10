import type { FilesSpace, FilesSpaceBinItem, FilesSpaceBinPage } from "@the-office/contracts";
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
  binFindEmptyWords,
  binRowMoreLabel,
  deletedForGoodLinkedWords,
  FIND_IN_BIN,
} from "../files-spaces-words.ts";
import { OpenFilesSpaceContext } from "../open-files-space.tsx";
import { BinTab } from "./bin-tab.tsx";

const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const LOGO_ITEM = "3c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const NOTES_ITEM = "3c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b02";
const BIN_PATH = `/api/files-spaces/${DESIGN}/bin`;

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

function anItem(id: string, name: string, changes: Partial<FilesSpaceBinItem> = {}) {
  return {
    id,
    entryId: crypto.randomUUID(),
    kind: "file",
    name,
    wasAt: `Specs/${name}`,
    size: 1200,
    reason: "deleted",
    by: "the user Ann Lee",
    askedBy: null,
    deletedAt: "2026-12-08T11:00:00.000Z",
    deleteForGoodAt: "2027-01-07T11:00:00.000Z",
    ...changes,
  } satisfies FilesSpaceBinItem;
}

const LOGO = anItem(LOGO_ITEM, "logo.png", {
  by: "the person in the Role designer",
  askedBy: { kind: "task", id: "task-1", title: "Draw the logo" },
});
const NOTES = anItem(NOTES_ITEM, "notes.md");

function pageOf(...rows: FilesSpaceBinItem[]): FilesSpaceBinPage {
  return { rows, next: null, total: rows.length };
}

function answers(more: Answers = {}): Answers {
  return {
    [`GET ${BIN_PATH}`]: () => ({ status: 200, body: pageOf(LOGO, NOTES) }),
    ...more,
  };
}

const PROGRESS: FilesSpaceProgress = {
  upload: () => undefined,
  trackTransfer: () => ({ transferId: "t", finish: () => undefined, fail: () => undefined }),
  askClash: async () => null,
};

function ShownBin() {
  return (
    <FilesSpaceProgressContext value={PROGRESS}>
      <OpenFilesSpaceContext value={DESIGN_DOCS}>
        <BinTab />
      </OpenFilesSpaceContext>
    </FilesSpaceProgressContext>
  );
}

async function openBin(): Promise<HTMLElement> {
  const { page } = await openPage(`/files-spaces/${DESIGN}/bin`, {
    "/files-spaces/$filesSpaceId/bin": ShownBin,
  });
  await until(() => expect(page.querySelector('section[aria-label="Bin"]')).not.toBeNull());
  return page;
}

function rowNames(page: HTMLElement): string[] {
  return [...page.querySelectorAll(".files-bin-name")].map((name) => shownText(name));
}

function find(page: HTMLElement, text: string): void {
  const input = page.querySelector<HTMLInputElement>(`input[aria-label="${FIND_IN_BIN}"]`);
  if (input === null) throw new Error("There is no Find in the bin.");
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

afterEach(closePage);

describe("the Bin tab", () => {
  it("asks the service for the names holding what Find has, once typing rests", async () => {
    const sent = stubService(
      answers({
        [`GET ${BIN_PATH}?name=logo`]: () => ({ status: 200, body: pageOf(LOGO) }),
      }),
    );
    const page = await openBin();
    expect(rowNames(page)).toEqual(["logo.png", "notes.md"]);
    find(page, "lo");
    find(page, "logo");
    await until(() => expect(rowNames(page)).toEqual(["logo.png"]));
    const asked = sent.filter(({ request }) => request.startsWith(`GET ${BIN_PATH}?`));
    expect(asked.map(({ request }) => request)).toEqual([`GET ${BIN_PATH}?name=logo`]);
  });

  it("says nothing matches when Find finds nothing", async () => {
    stubService(
      answers({ [`GET ${BIN_PATH}?name=zebra`]: () => ({ status: 200, body: pageOf() }) }),
    );
    const page = await openBin();
    find(page, "zebra");
    await until(() => expect(page.textContent).toContain(binFindEmptyWords("zebra")));
  });

  it("shows who deleted each, and the record whose work did it as a link", async () => {
    stubService(answers());
    const page = await openBin();
    const by = [...page.querySelectorAll(".files-bin-by")];
    expect(shownText(by[0] ?? page)).toContain("the person in the Role designer");
    expect(by[0]?.querySelector('a[href="/tasks/task-1"]')?.textContent).toBe("Draw the logo");
    expect(shownText(by[1] ?? page)).toBe("the user Ann Lee");
    expect(by[1]?.querySelector("a")).toBeNull();
  });

  it("says how many places link what Delete for good deletes", async () => {
    stubService(
      answers({
        [`GET ${BIN_PATH}/linked-counts?binItems=${LOGO_ITEM}`]: () => ({
          status: 200,
          body: { total: 2 },
        }),
      }),
    );
    const page = await openBin();
    act(() => buttonNamed(page, binRowMoreLabel("logo.png"))?.click());
    // Drawn on the page's body, so the table's scroll box doesn't clip it.
    const menu = document.body.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    expect(page.contains(menu)).toBe(false);
    act(() => buttonNamed(document.body, "Delete for good")?.click());
    await until(() =>
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        deletedForGoodLinkedWords(2),
      ),
    );
  });

  it("leaves the linked line out of Empty the bin when nothing links what it holds", async () => {
    const sent = stubService(
      answers({ [`GET ${BIN_PATH}/linked-counts`]: () => ({ status: 200, body: { total: 0 } }) }),
    );
    const page = await openBin();
    act(() => buttonNamed(page, "Empty the bin")?.click());
    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(`GET ${BIN_PATH}/linked-counts`),
    );
    await until(() => undefined);
    const window = document.querySelector('[role="dialog"]');
    expect(window?.textContent).toContain("Its 2 items are deleted for good");
    expect(window?.textContent).not.toContain("link");
  });

  it("says how many places link what Empty the bin deletes", async () => {
    stubService(
      answers({ [`GET ${BIN_PATH}/linked-counts`]: () => ({ status: 200, body: { total: 1 } }) }),
    );
    const page = await openBin();
    act(() => buttonNamed(page, "Empty the bin")?.click());
    await until(() =>
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        deletedForGoodLinkedWords(1),
      ),
    );
  });
});
