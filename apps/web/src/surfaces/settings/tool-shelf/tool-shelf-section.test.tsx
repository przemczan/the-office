import type { FilesSpaceEntry, ShelfToolsFolder } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../../../shell/page.fixtures.tsx";
import { PageHeadingProvider } from "../../../shell/page-heading.tsx";
import { LOCAL_FILES_SPACE } from "../files-spaces/files-spaces-settings.fixtures.ts";
import { ToolShelfSection } from "./tool-shelf-section.tsx";
import type { ToolWithFolder } from "./tool-shelf-words.ts";

afterEach(closePage);

const NAS = { ...LOCAL_FILES_SPACE, id: "7c1e2a00-0000-4000-8000-0000000000a1", name: "NAS" };
const CLOUD = { ...LOCAL_FILES_SPACE, id: "7c1e2a00-0000-4000-8000-0000000000a2", name: "Cloud" };
const NAS_TOOLS_ID = "7c1e2a00-0000-4000-8000-0000000000b1";
const CLOUD_ROOT_ID = "7c1e2a00-0000-4000-8000-0000000000b2";
const CLOUD_TOOLS_ID = "7c1e2a00-0000-4000-8000-0000000000b3";
const LEFTOVER_ID = "7c1e2a00-0000-4000-8000-0000000000c1";

const NAS_TOOLS: NonNullable<ShelfToolsFolder["folder"]> = {
  filesSpaceId: NAS.id,
  filesSpaceName: "NAS",
  folderId: NAS_TOOLS_ID,
  path: "tools",
  unreachable: null,
  lastAnsweredAt: null,
};
const CLOUD_TOOLS = {
  ...NAS_TOOLS,
  filesSpaceId: CLOUD.id,
  filesSpaceName: "Cloud",
  folderId: CLOUD_TOOLS_ID,
};
const NONE: ShelfToolsFolder = { folder: null, tools: [], move: null, leftovers: [] };

let nextTool = 0;

function aTool(name: string, changes: Partial<ToolWithFolder> = {}): ToolWithFolder {
  nextTool += 1;
  const id = `8d2f3b00-0000-4000-8000-${String(nextTool).padStart(12, "0")}`;
  return {
    toolId: id,
    name,
    icon: "rocket",
    colour: "blue",
    removed: false,
    setting: "read-and-write",
    folder: {
      filesSpaceId: NAS.id,
      filesSpaceName: "NAS",
      folderId: id,
      path: `tools/${name}`,
      files: 3,
      bytes: 100_000_000,
      binBytes: 0,
      asOf: null,
    },
    trouble: null,
    move: null,
    ...changes,
  };
}

function movedTool(name: string, move: ToolWithFolder["move"]): ToolWithFolder {
  return aTool(name, { move });
}

/** A tool whose folder was deleted outside The Office. */
const GONE: Partial<ToolWithFolder> = {
  folder: { ...aTool("Gone").folder, path: null },
  trouble: { kind: "gone" },
};

function aFolder(id: string, path: string): FilesSpaceEntry {
  return {
    id,
    filesSpaceId: CLOUD.id,
    name: path,
    path,
    kind: "folder",
    size: 0,
    modifiedAt: null,
    changeTag: null,
    mediaType: null,
    text: null,
    nameProblems: [],
    itemCount: 0,
  };
}

const PICKER: Answers = {
  "GET /api/files-spaces": () => ({ status: 200, body: [CLOUD, NAS] }),
  "GET /api/projects": () => ({ status: 200, body: [] }),
  [`GET /api/files-spaces/${CLOUD.id}/folders/root`]: () => ({
    status: 200,
    body: {
      folder: aFolder(CLOUD_ROOT_ID, ""),
      ancestors: [],
      entries: [aFolder(CLOUD_TOOLS_ID, "tools")],
      next: null,
    },
  }),
  [`GET /api/files-spaces/${CLOUD.id}/folders/${CLOUD_TOOLS_ID}`]: () => ({
    status: 200,
    body: {
      folder: aFolder(CLOUD_TOOLS_ID, "tools"),
      ancestors: [aFolder(CLOUD_ROOT_ID, "")],
      entries: [],
      next: null,
    },
  }),
};

function Section(): ReactNode {
  return (
    <PageHeadingProvider setPageHeading={() => undefined}>
      <ToolShelfSection />
    </PageHeadingProvider>
  );
}

async function opened(
  shown: ShelfToolsFolder,
  answers: Answers = {},
): Promise<{ readonly page: HTMLElement; readonly sent: Sent[] }> {
  let now: unknown = shown;
  const sent = stubService({
    ...PICKER,
    "GET /api/shelf-tools-folder": () => ({ status: 200, body: now }),
    ...Object.fromEntries(
      Object.entries(answers).map(([request, answer]): [string, Answers[string]] => [
        request,
        async (...given) => {
          const answered = await answer(...given);
          // What a change answers is what the service reads from then on.
          if (/^(?:PUT|POST) \/api\/shelf-tools-folder/.test(request) && answered.status === 200) {
            now = answered.body;
          }
          return answered;
        },
      ]),
    ),
  });
  const { page } = await openPage("/", { "/": Section });
  await until(() => expect(page.textContent).toContain("The tools' folder"));
  return { page, sent };
}

function dialog(): HTMLElement {
  const found = document.body.querySelector<HTMLElement>('[role="dialog"]');
  if (found === null) throw new Error("There is no window open.");
  return found;
}

function press(scope: ParentNode, name: string): void {
  const button = buttonNamed(scope, name);
  if (button === undefined) throw new Error(`There is no button ${name}.`);
  act(() => button.click());
}

/** Opens Cloud › tools in the picker and takes it. */
async function pickCloudTools(): Promise<void> {
  await until(() => expect(buttonNamed(dialog(), "Cloud")).toBeDefined());
  press(dialog(), "Cloud");
  await until(() => expect(buttonNamed(dialog(), "tools")).toBeDefined());
  press(dialog(), "tools");
  await until(() =>
    expect(dialog().querySelector("[aria-current='page']")?.textContent).toBe("tools"),
  );
  press(dialog(), "Use as the tools' folder");
}

const CHOSEN = {
  request: "PUT /api/shelf-tools-folder",
  body: { filesSpaceId: CLOUD.id, folderId: CLOUD_TOOLS_ID },
};

describe("Settings › Tool shelf", () => {
  it("chooses the first folder without asking, while no tool has a folder", async () => {
    const { page, sent } = await opened(NONE, {
      "PUT /api/shelf-tools-folder": () => ({
        status: 200,
        body: { ...NONE, folder: CLOUD_TOOLS },
      }),
    });
    expect(page.textContent).toContain("No folder is chosen, so no tool keeps files.");
    expect(page.textContent).toContain("No tool keeps files yet.");

    press(page, "Choose a folder");
    await until(() => expect(buttonNamed(dialog(), "New folder")).toBeDefined());
    await until(() => expect(buttonNamed(dialog(), "Cloud")).toBeDefined());
    press(dialog(), "Cloud");
    await until(() => expect(buttonNamed(dialog(), "tools")).toBeDefined());
    press(dialog(), "Use as the tools' folder");
    await until(() =>
      expect(dialog().textContent).toContain(
        "The tools' folder is a folder in Cloud, never its root folder.",
      ),
    );
    await pickCloudTools();

    await until(() => expect(sent).toContainEqual(CHOSEN));
    await until(() => expect(document.body.querySelector('[role="dialog"]')).toBeNull());
    expect(
      page.querySelector(`a[href="/files-spaces/${CLOUD.id}/folders/${CLOUD_TOOLS_ID}"]`)
        ?.textContent,
    ).toBe("Cloud › tools");
    expect(document.body.textContent).toContain("Cloud › tools is the tools' folder.");
  });

  it("asks before moving every tool's folder, and says when nothing was changed", async () => {
    let answers = false;
    const tools = [aTool("Release radar"), aTool("Price watch"), aTool("Gone", GONE)];
    const { page, sent } = await opened(
      { ...NONE, folder: NAS_TOOLS, tools },
      {
        "PUT /api/shelf-tools-folder": () =>
          answers
            ? {
                status: 200,
                body: {
                  ...NONE,
                  folder: CLOUD_TOOLS,
                  tools,
                  move: { state: "moving", moved: 0, total: 2 },
                },
              }
            : { status: 409, body: { message: "Cloud can't be reached: connect ETIMEDOUT." } },
        [`GET /api/files-spaces/${NAS.id}/folders/${NAS_TOOLS_ID}`]: () => ({
          status: 200,
          body: {
            folder: { ...aFolder(NAS_TOOLS_ID, "tools"), filesSpaceId: NAS.id },
            ancestors: [],
            entries: [],
            next: null,
          },
        }),
      },
    );
    press(page, "Choose another");
    await until(() =>
      expect(dialog().textContent).toContain("NAS › tools is the tools' folder already."),
    );
    await pickCloudTools();

    await until(() => expect(dialog().textContent).toContain("Move 2 tools' folders?"));
    expect(dialog().textContent).toContain(
      "200 MB moves from NAS › tools to Cloud › tools, one tool after another. While its folder is moved a tool can read its files but not write.",
    );
    expect(sent).not.toContainEqual(CHOSEN);

    press(dialog(), "Move them");
    await until(() => expect(dialog().textContent).toContain("Nothing was changed"));
    expect(dialog().textContent).toContain("Cloud can't be reached: connect ETIMEDOUT.");

    answers = true;
    press(dialog(), "Move them");
    await until(() => expect(document.body.querySelector('[role="dialog"]')).toBeNull());
    expect(page.textContent).toContain("Moving the tools' folders: 0 of 2");
  });

  it("lists each tool's folder with what it may do, its size and what is wrong with it", async () => {
    const { page } = await opened({
      ...NONE,
      folder: NAS_TOOLS,
      tools: [
        aTool("Release radar", { setting: "read-only" }),
        aTool("Gone", GONE),
        aTool("Removed", { ...GONE, removed: true }),
      ],
    });
    expect(page.textContent).toContain("3 · 300 MB");
    const [radar, gone, removed] = [
      ...page.querySelectorAll('ul[aria-label="Tools\' folders"] > li'),
    ];
    expect(radar?.textContent).toContain("Read only · Release radar");
    expect(radar?.textContent).toContain("100 MB");
    expect(gone?.textContent).toContain("Its folder is gone. Make a new one");
    expect(removed?.textContent).toContain("Its folder is gone.");
    expect(removed?.textContent).not.toContain("Make a new one");
    expect(gone?.querySelector("a")).toBeNull();
    expect(page.textContent).toContain("Reachable");
  });

  it("tries an Unreachable storage again and reads the folder again", async () => {
    const unreachable = { error: "The connection was refused.", since: "2026-12-10T14:05:00.000Z" };
    let answersAgain = false;
    const { page } = await opened(NONE, {
      "GET /api/shelf-tools-folder": () => ({
        status: 200,
        body: {
          ...NONE,
          folder: { ...NAS_TOOLS, unreachable: answersAgain ? null : unreachable },
        },
      }),
      [`POST /api/files-spaces/${NAS.id}/connection-check`]: () => {
        answersAgain = true;
        return { status: 200, body: NAS };
      },
    });
    expect(page.textContent).toContain("Unreachable");
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      "The connection was refused.",
    );

    press(page, "Try again");
    await until(() => expect(page.textContent).toContain("Reachable"));
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it("shows the move while it runs, and Cancel ends it with some left, each saying why", async () => {
    const { page } = await opened(
      {
        ...NONE,
        folder: CLOUD_TOOLS,
        move: { state: "moving", moved: 1, total: 3 },
        tools: [
          movedTool("Release radar", { state: "moved", why: null }),
          movedTool("Price watch", { state: "moving", why: null }),
          movedTool("Week in numbers", { state: "waiting", why: null }),
        ],
      },
      {
        "POST /api/shelf-tools-folder/cancel-move": () => ({
          status: 200,
          body: {
            ...NONE,
            folder: CLOUD_TOOLS,
            move: { state: "ended", moved: 1, total: 4 },
            tools: [
              movedTool("Release radar", { state: "moved", why: null }),
              movedTool("Price watch", { state: "left", why: "NAS closed the connection." }),
              movedTool("Week in numbers", { state: "left", why: "The move was cancelled." }),
              aTool("Lost", { ...GONE, move: { state: "left", why: "Its folder is gone." } }),
            ],
          },
        }),
        "POST /api/shelf-tools-folder/move-the-rest": () => ({
          status: 200,
          body: { ...NONE, folder: CLOUD_TOOLS },
        }),
      },
    );
    expect(page.textContent).toContain("Moving the tools' folders: 1 of 3");
    expect(page.textContent).toContain("Now Price watch.");
    const states = (): (string | undefined)[] =>
      [...page.querySelectorAll(".tool-folder-row")].map((row) => row.lastChild?.textContent ?? "");
    expect(states()).toEqual(["Moved", "Moving", "Waiting"]);
    expect(buttonNamed(page, "Choose another")).toBeUndefined();

    press(page, "Cancel");
    await until(() => expect(page.textContent).toContain("1 of 4 tools' folders moved"));
    expect(page.textContent).toContain("2 stay where they were, and go on working there.");
    expect(page.textContent).toContain("Price watch: NAS closed the connection.");
    expect(page.textContent).toContain("The folder of Lost is gone, so it was left out.");
    expect(states().slice(0, 3)).toEqual(["Moved", "On NAS", "On NAS"]);

    press(page, "Move the rest");
    await until(() => expect(page.textContent).not.toContain("tools' folders moved"));
  });

  it("lists what a failed copy left, until Try again removes it", async () => {
    const { page } = await opened(
      {
        ...NONE,
        folder: NAS_TOOLS,
        leftovers: [
          {
            id: LEFTOVER_ID,
            toolName: "Price watch",
            filesSpaceId: CLOUD.id,
            filesSpaceName: "Cloud",
            path: "tools/Price watch",
            error: "Cloud can't be reached.",
          },
        ],
      },
      {
        [`POST /api/shelf-tools-folder/leftovers/${LEFTOVER_ID}/remove`]: () => ({
          status: 200,
          body: { ...NONE, folder: NAS_TOOLS },
        }),
      },
    );
    expect(page.textContent).toContain("Cloud › tools › Price watch");
    expect(page.textContent).toContain("Cloud can't be reached.");

    press(page, "Try again");
    await until(() => expect(page.textContent).not.toContain("Left to remove"));
  });
});
