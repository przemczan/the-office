import { useQuery } from "@tanstack/react-query";
import type {
  FilesSpace,
  FilesSpaceFolderPage,
  Project,
  ProjectSpace,
} from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { projectQueries } from "../../api/projects.ts";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import { aProject } from "../../shell/work/publish-a-branch.fixtures.ts";
import { ProjectSpaceBlock } from "./project-space-block.tsx";

const DESIGN = "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";
const ROOT_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b00";
const SHOP_FOLDER_ID = "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01";

const PROJECT = aProject("shop", "Shop");

const SPACE: ProjectSpace = {
  filesSpaceId: DESIGN,
  filesSpaceName: "Design docs",
  folderId: SHOP_FOLDER_ID,
  path: "Projects/Shop",
  state: "there",
};

const FILES_SPACE: FilesSpace = {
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

const ROOT_PAGE: FilesSpaceFolderPage = {
  folder: {
    id: ROOT_ID,
    filesSpaceId: DESIGN,
    name: "",
    path: "",
    kind: "folder",
    size: 0,
    modifiedAt: null,
    changeTag: null,
    mediaType: null,
    text: null,
    nameProblems: [],
    itemCount: 0,
  },
  ancestors: [],
  entries: [],
  next: null,
};

/** The block as the page shows it: reading the Project, so a change read again redraws it. */
function Shown(): ReactNode {
  const project = useQuery(projectQueries.one(PROJECT.id)).data;
  return project ? <ProjectSpaceBlock project={project} /> : null;
}

/** The service holding `project`, which a set or unset changes, as the next read shows. */
function serving(
  first: Project,
  filesSpaces: readonly FilesSpace[] = [FILES_SPACE],
  more: Answers = {},
): Answers {
  let project = first;
  return {
    [`GET /api/projects/${PROJECT.id}`]: () => ({ status: 200, body: project }),
    "GET /api/projects": () => ({ status: 200, body: [project] }),
    "GET /api/files-spaces": () => ({ status: 200, body: filesSpaces }),
    [`GET /api/files-spaces/${DESIGN}/folders/root`]: () => ({ status: 200, body: ROOT_PAGE }),
    [`PUT /api/projects/${PROJECT.id}/project-space`]: (body) => {
      const asked = (body as { projectSpace: unknown }).projectSpace;
      project = { ...project, projectSpace: asked === null ? null : SPACE };
      return {
        status: 200,
        body: { projectId: PROJECT.id, projectSpace: project.projectSpace },
      };
    },
    ...more,
  };
}

async function shown(
  check: (page: HTMLElement) => void,
): Promise<{ readonly page: HTMLElement; readonly path: () => string }> {
  const { page, router } = await openPage("/", {
    "/": () => <Shown />,
    "/files-spaces/$filesSpaceId/folders/$folderId": () => <p>The folder</p>,
  });
  await until(() => check(page));
  return { page, path: () => router.state.location.pathname };
}

function button(scope: ParentNode, name: string): HTMLButtonElement {
  const found = buttonNamed(scope, name);
  if (found === undefined) throw new Error(`There is no ${name}.`);
  return found;
}

function dialog(): HTMLElement {
  const found = document.querySelector<HTMLElement>("[role='dialog']");
  if (found === null) throw new Error("No window is open.");
  return found;
}

function rowText(page: HTMLElement, name: string): string {
  const row = page.querySelector(`[role='group'][aria-label='${name}']`);
  if (row === null) throw new Error(`There is no ${name} row.`);
  return shownText(row);
}

describe("the Project space section", () => {
  afterEach(closePage);

  it("says none is set, and sets one in the picker, a new folder at first", async () => {
    const sent = stubService(serving(PROJECT));
    const { page } = await shown((shownPage) =>
      expect(buttonNamed(shownPage, "Set Project space")?.disabled).toBe(false),
    );

    expect(shownText(page)).toContain(
      "No Project space yet. Set one so The Office and Agents keep Shop's own files there first.",
    );
    act(() => button(page, "Set Project space").click());
    await until(() =>
      expect(buttonNamed(dialog(), "Make the folder and set it")?.disabled).toBe(false),
    );
    expect(dialog().querySelector("h2")?.textContent).toBe("Set the Project space");
    act(() => button(dialog(), "Make the folder and set it").click());

    await until(() => expect(rowText(page, "Folder")).toContain("/Projects/Shop"));
    expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual({
      projectSpace: { filesSpaceId: DESIGN, newFolderIn: ROOT_ID },
    });
    expect(document.body.textContent).toContain(
      "Shop's Project space is Design docs › Projects › Shop now.",
    );
    expect(document.querySelector("[role='dialog']")).toBeNull();
  });

  it("says to add a Files space first while there is none, with no Set Project space", async () => {
    stubService(serving(PROJECT, []));
    const { page } = await shown((shownPage) =>
      expect(shownText(shownPage)).toContain(
        "No Files space yet. Add one in Settings › Files spaces first.",
      ),
    );

    expect(page.querySelector("a")?.getAttribute("href")).toBe("/settings/files-spaces");
    expect(buttonNamed(page, "Set Project space")).toBeUndefined();
  });

  it("shows the Files space, the folder and Reachable, and opens it in Files spaces", async () => {
    stubService(serving({ ...PROJECT, projectSpace: SPACE }));
    const { page, path } = await shown((shownPage) =>
      expect(shownPage.querySelector("[aria-label='State']")).not.toBeNull(),
    );

    expect(rowText(page, "Files space")).toContain("Design docs");
    expect(rowText(page, "Folder")).toContain("/Projects/Shop");
    expect(rowText(page, "State")).toContain("Reachable");
    act(() => button(page, "Open in Files spaces").click());

    await until(() => expect(path()).toBe(`/files-spaces/${DESIGN}/folders/${SHOP_FOLDER_ID}`));
  });

  it("shows an Unreachable Files space's error with Try again", async () => {
    const sent = stubService(
      serving(
        { ...PROJECT, projectSpace: { ...SPACE, state: "unreachable" } },
        [
          {
            ...FILES_SPACE,
            unreachable: { error: "The disk isn't mounted.", since: "2026-12-01T09:00:00.000Z" },
          },
        ],
        {
          [`POST /api/files-spaces/${DESIGN}/connection-check`]: () => ({
            status: 200,
            body: FILES_SPACE,
          }),
        },
      ),
    );
    const { page } = await shown((shownPage) =>
      expect(shownText(shownPage)).toContain("The disk isn't mounted."),
    );

    expect(rowText(page, "State")).toContain("Unreachable");
    act(() => button(page, "Try again").click());

    await until(() =>
      expect(sent.some(({ request }) => request.endsWith("/connection-check"))).toBe(true),
    );
  });

  it("holds Open in Files spaces while the folder is in the bin, saying so", async () => {
    stubService(serving({ ...PROJECT, projectSpace: { ...SPACE, state: "in-the-bin" } }));
    const { page } = await shown((shownPage) =>
      expect(shownPage.querySelector("[aria-label='State']")).not.toBeNull(),
    );

    expect(rowText(page, "State")).toContain("In the bin");
    expect(button(page, "Open in Files spaces").disabled).toBe(true);
    expect(button(page, "Open in Files spaces").title).toBe("Shop is in the bin of Design docs.");
  });

  it("unsets it after asking, the folder staying", async () => {
    const sent = stubService(serving({ ...PROJECT, projectSpace: SPACE }));
    const { page } = await shown((shownPage) =>
      expect(buttonNamed(shownPage, "Unset")).toBeDefined(),
    );

    act(() => button(page, "Unset").click());
    expect(dialog().querySelector("h2")?.textContent).toBe("Unset the Project space?");
    expect(shownText(dialog())).toContain(
      "Shop and its files stay in Design docs as an ordinary folder. Agents' work no longer writes there without asking.",
    );
    act(() => button(dialog(), "Unset").click());

    await until(() => expect(buttonNamed(page, "Set Project space")).toBeDefined());
    expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual({
      projectSpace: null,
    });
    expect(document.body.textContent).toContain("Shop's Project space is unset.");
  });

  it("changes it in the picker, starting at the folder set", async () => {
    const sent = stubService(
      serving({ ...PROJECT, projectSpace: SPACE }, [FILES_SPACE], {
        [`GET /api/files-spaces/${DESIGN}/folders/${SHOP_FOLDER_ID}`]: () => ({
          status: 200,
          body: {
            ...ROOT_PAGE,
            folder: {
              ...ROOT_PAGE.folder,
              id: SHOP_FOLDER_ID,
              name: "Shop",
              path: "Projects/Shop",
            },
            ancestors: [ROOT_PAGE.folder],
          },
        }),
      }),
    );
    const { page } = await shown((shownPage) =>
      expect(buttonNamed(shownPage, "Change")).toBeDefined(),
    );

    act(() => button(page, "Change").click());

    await until(() =>
      expect(dialog().querySelector("[aria-current='page']")?.textContent).toBe("Shop"),
    );
    expect(sent.some(({ request }) => request.endsWith(`/folders/${SHOP_FOLDER_ID}`))).toBe(true);
  });
});
