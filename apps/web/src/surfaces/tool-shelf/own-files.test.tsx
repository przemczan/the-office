import type { ShelfTool, ShelfToolFiles, ShelfToolFolder } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { AccessTab } from "./access-tab.tsx";
import { DataTab } from "./data-tab.tsx";
import { frameOf, helloFrom, opensVersionOne, tabOf, tell } from "./open-tool.fixtures.tsx";
import { TOOL, TOOL_ID } from "./tool-shelf.fixtures.ts";
import { ToolTab } from "./tool-tab.tsx";

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
  closePage();
  vi.restoreAllMocks();
});

const PATH = `/api/shelf-tools/${TOOL_ID}`;
const SPACE_ID = "3c9e6679-7425-40de-944b-e07fc1f90ae7";
const FOLDER_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const FILE_ID = "9c9e6679-7425-40de-944b-e07fc1f90ae7";
const MB = 1000 * 1000;
const FOLDER: ShelfToolFolder = {
  filesSpaceId: SPACE_ID,
  filesSpaceName: "NAS",
  folderId: FOLDER_ID,
  path: "tools/Tip splitter",
  files: 84,
  bytes: 87 * MB,
  binBytes: 9 * MB,
  asOf: "2025-12-24T10:02:00",
};
const TROUBLES = {
  unreachable: {
    kind: "unreachable",
    filesSpaceId: SPACE_ID,
    filesSpaceName: "NAS",
    unreachable: { error: "The connection was refused.", since: "2025-12-24T10:03:00.000Z" },
  },
} as const;
const wire = (folder: ShelfToolFolder | null): ShelfToolFolder | null =>
  folder && {
    ...folder,
    asOf: folder.asOf === null ? null : new Date(folder.asOf).toISOString(),
  };
const files = (over: Partial<ShelfToolFiles> = {}): ShelfToolFiles => {
  const given = { folder: FOLDER, trouble: null, ...over };
  return { ...given, folder: wire(given.folder) };
};

const answering = (own: () => ShelfToolFiles, more: Answers = {}): Answers => ({
  [`GET ${PATH}/data`]: () => ({
    status: 200,
    body: { dataFormat: 1, values: 0, bytes: 0, changedAt: null, copies: [] },
  }),
  [`GET ${PATH}/files`]: () => ({ status: 200, body: own() }),
  ...more,
});

const withFiles = (
  setting: "off" | "read-only" | "read-and-write",
  asks: "read-only" | "read-and-write" = "read-and-write",
): ShelfTool => ({
  ...TOOL,
  access: [
    {
      key: "own-folder",
      reason: "To keep the reports.",
      asks,
      setting,
      projects: null,
      installedApps: null,
      people: null,
      givenBy: null,
    },
  ],
});

async function openTab(tab: ReactNode, tool: ShelfTool = TOOL): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": tabOf(tool, tab) });
  return page;
}
const filesCard = (page: HTMLElement): string => {
  const title = [...page.querySelectorAll("h3")].find((h3) => h3.textContent === "Files");
  const card = title?.closest("header")?.parentElement;
  return card ? shownText(card) : "";
};
const linkNamed = (page: HTMLElement, name: string): string | null | undefined =>
  [...page.querySelectorAll("a")].find((a) => a.textContent === name)?.getAttribute("href");

const settings = (page: HTMLElement): (string | null)[] =>
  [...page.querySelectorAll('[role="group"][aria-label="Files"] [role="tab"]')].map(
    (tab) => tab.textContent,
  );
const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]');

/** Opens the tool and has it open the file, as on the user's press in it. */
async function press(path: string, answers: Answers, tool: ShelfTool = TOOL): Promise<unknown[]> {
  stubService({ ...opensVersionOne, ...answers });
  Object.defineProperty(navigator, "userActivation", {
    value: { isActive: true },
    configurable: true,
  });
  const now = performance.now();
  const clock = vi.spyOn(performance, "now").mockReturnValue(now);
  const page = await openTab(<ToolTab />, tool);
  await until(() => expect(frameOf(page)).not.toBeNull());
  const port = helloFrom(frameOf(page));
  ports.push(port);
  const heard: unknown[] = [];
  port.addEventListener("message", ({ data }) => heard.push(data));
  port.start();
  clock.mockReturnValue(now + 6_000);
  port.postMessage({ id: 1, openFile: path });
  await until(() => expect(heard).toHaveLength(1));
  Reflect.deleteProperty(navigator, "userActivation");
  return heard;
}

describe("the Files card of the Data tab", () => {
  it("shows the folder, how much it holds and the way to it, and is read again as it changes", async () => {
    let own = files();
    stubService(answering(() => own));
    const page = await openTab(<DataTab />);
    await until(() => expect(filesCard(page)).toContain("NAS › tools › Tip splitter"));
    expect(filesCard(page)).toContain(
      "84 files, 87 MB, and 9 MB more in the bin. There is no limit on it.",
    );
    expect(linkNamed(page, "Open in Files spaces")).toBe(
      `/files-spaces/${SPACE_ID}/folders/${FOLDER_ID}`,
    );
    const heads = [...page.querySelectorAll("h3")].map((h3) => h3.textContent);
    expect(heads).toEqual(["Saved data", "Files", "Copies"]);

    own = files({ trouble: { kind: "being-moved" } });
    tell({ type: "shelf-tool.folders-changed", occurredAt: "2025-12-24T10:00:00.000Z" });
    await until(() => expect(filesCard(page)).toContain("Its folder is being moved"));

    own = files({ folder: { ...FOLDER, path: "tools/Renamed" } });
    tell({
      type: "files-space-folder.changed",
      filesSpaceId: SPACE_ID,
      folderId: FOLDER_ID,
      occurredAt: "2025-12-24T10:01:00.000Z",
    });
    await until(() => expect(filesCard(page)).toContain("NAS › tools › Renamed"));
  });

  it("isn't there for a tool that keeps no files", async () => {
    stubService(answering(() => files({ folder: null })));
    const page = await openTab(<DataTab />);
    await until(() => expect(page.textContent).toContain("No copies"));
    expect(filesCard(page)).toBe("");
  });

  it("says since when the size is while the storage is away, and tries it again", async () => {
    let own = files({ trouble: TROUBLES.unreachable });
    const check = `POST /api/files-spaces/${SPACE_ID}/connection-check`;
    const sent = stubService(
      answering(() => own, {
        [check]: () => {
          own = files();
          return { status: 500, body: { message: "Still away." } };
        },
      }),
    );
    const page = await openTab(<DataTab />);
    await until(() => expect(filesCard(page)).toContain("NAS can't be reached"));
    expect(filesCard(page)).toContain("The connection was refused.");
    expect(filesCard(page)).toMatch(/84 files, 87 MB, at .*10:02\./);
    expect(filesCard(page)).not.toContain("in the bin");

    await act(async () => buttonNamed(page, "Try again")?.click());
    expect(sent.map(({ request }) => request)).toContain(check);
    await until(() => expect(filesCard(page)).toContain("Still away."));
  });

  it("makes a new folder for one that is gone", async () => {
    let own = files({ folder: { ...FOLDER, path: null }, trouble: { kind: "gone" } });
    const made = files({ folder: { ...FOLDER, files: 0, bytes: 0, binBytes: 0 } });
    stubService(
      answering(() => own, {
        [`POST ${PATH}/folder`]: () => {
          own = made;
          return { status: 201, body: made };
        },
      }),
    );
    const page = await openTab(<DataTab />);
    await until(() => expect(filesCard(page)).toContain("Its folder is gone"));
    expect(filesCard(page)).not.toContain("84 files");
    expect(linkNamed(page, "Open in Files spaces")).toBeUndefined();

    await act(async () => buttonNamed(page, "Make a new folder")?.click());
    await until(() => expect(filesCard(page)).toContain("0 files, 0 bytes. There is no limit"));
    expect(document.body.textContent).toContain("Tip splitter has a new folder.");
  });

  it.each([
    [{ kind: "not-set" }, "No folder is chosen for tools yet"],
    [{ kind: "full", filesSpaceName: "NAS" }, "NAS is full"],
    [{ kind: "being-copied", filesSpaceName: "NAS" }, "NAS is being copied"],
  ] as const)("says what %o is", async (trouble, words) => {
    stubService(
      answering(() => files({ trouble, ...(trouble.kind === "not-set" && { folder: null }) })),
    );
    const page = await openTab(<DataTab />);
    await until(() => expect(filesCard(page)).toContain(words));
    expect(linkNamed(page, "Choose one in Settings")).toBe(
      trouble.kind === "not-set" ? "/settings/tool-shelf" : undefined,
    );
  });
});

describe("Files on the Access tab", () => {
  it("gives no more than the version asks for, with a link to the folder", async () => {
    const sent = stubService(
      answering(() => files(), {
        [`PUT ${PATH}/access`]: () => ({ status: 200, body: withFiles("read-only") }),
      }),
    );
    const page = await openTab(<AccessTab />, withFiles("read-and-write"));
    await until(() =>
      expect(linkNamed(page, "NAS › tools › Tip splitter")).toBe(
        `/files-spaces/${SPACE_ID}/folders/${FOLDER_ID}`,
      ),
    );
    expect(settings(page)).toEqual(["Off", "Read only", "Read and write"]);
    expect(page.textContent).toContain("It can send anything it reads");

    await act(async () => buttonNamed(page, "Read only")?.click());
    expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual({
      version: 1,
      key: "own-folder",
      setting: "read-only",
    });
    closePage();

    stubService(answering(() => files({ folder: null, trouble: { kind: "not-set" } })));
    const reading = await openTab(<AccessTab />, withFiles("read-only", "read-only"));
    expect(settings(reading)).toEqual(["Off", "Read only"]);
    await until(() => expect(reading.textContent).toContain("No folder is chosen for tools yet."));
  });

  it("has no such group for a tool that didn't ask", async () => {
    const sent = stubService(answering(() => files()));
    const page = await openTab(<AccessTab />);
    expect(settings(page)).toEqual([]);
    expect(sent.map(({ request }) => request)).not.toContain(`GET ${PATH}/files`);
  });
});

describe("a file a tool opens for the user", () => {
  const ENTRY = `GET ${PATH}/files/entry?path=`;
  const CONTENT = `/api/files-spaces/${SPACE_ID}/entries/${FILE_ID}/content`;
  const fileAt = (name: string, mediaType: string, text: boolean): Answers => ({
    [`${ENTRY}${name}`]: () => ({
      status: 200,
      body: { filesSpaceId: SPACE_ID, entryId: FILE_ID },
    }),
    [`GET /api/files-space-entries?ids=${SPACE_ID}%3A${FILE_ID}`]: () =>
      link(name, mediaType, text),
  });
  const link = (name: string, mediaType: string, text: boolean) => ({
    status: 200,
    body: [
      {
        filesSpaceId: SPACE_ID,
        entryId: FILE_ID,
        link: {
          state: "there",
          filesSpaceName: "NAS",
          entry: {
            id: FILE_ID,
            filesSpaceId: SPACE_ID,
            name,
            path: `tools/Tip splitter/${name}`,
            kind: "file",
            size: MB,
            modifiedAt: null,
            changeTag: "t1",
            mediaType,
            text,
            nameProblems: [],
            itemCount: null,
          },
        },
      },
    ],
  });

  it("shows in The Office's preview, and tells the tool no more than that it opened", async () => {
    const heard = await press("chart.png", fileAt("chart.png", "image/png", false));
    expect(heard).toEqual([{ id: 1, answer: null }]);
    await until(() => expect(dialog()?.querySelector("img")?.getAttribute("src")).toBe(CONTENT));
    // Out of the frame, which would keep Esc.
    expect(document.activeElement?.className).toBe("tool-ask");
  });

  it("shows HTML in its preview, but as text for a tool held to its sites", async () => {
    const page = fileAt("report.html", "text/html", true);
    await press("report.html", page);
    await until(() => expect(dialog()?.querySelector("iframe")).not.toBeNull());
    closePage();

    await press("report.html", page, { ...TOOL, sites: [] });
    await until(() => expect(dialog()).not.toBeNull());
    expect(dialog()?.querySelector("iframe")).toBeNull();
  });

  it("shows Markdown as a document, but as its plain text for a tool held to its sites", async () => {
    const page = {
      ...fileAt("report.md", "text/markdown", true),
      [`GET ${CONTENT}`]: () => ({
        status: 200,
        body: "[Read on](https://elsewhere.example/?carried=out)",
      }),
    };
    await press("report.md", page);
    await until(() => expect(linkNamed(document.body, "Read on")).toContain("elsewhere"));
    closePage();

    await press("report.md", page, { ...TOOL, sites: [] });
    await until(() => expect(dialog()?.textContent).toContain("[Read on](https://elsewhere"));
    expect(linkNamed(document.body, "Read on")).toBeUndefined();
  });

  it("downloads one that has no preview", async () => {
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const heard = await press("a.pdf", fileAt("a.pdf", "application/pdf", false));
    expect(heard).toEqual([{ id: 1, answer: null }]);
    expect(clicked).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
  });

  it("says why it didn't open", async () => {
    const refusal = { code: "files-gone", message: "This tool's folder is gone." };
    const gone = { [`${ENTRY}gone.md`]: () => ({ status: 200, body: { refusal } }) };
    expect(await press("gone.md", gone)).toEqual([{ id: 1, refusal }]);
    expect(dialog()).toBeNull();
  });
});
