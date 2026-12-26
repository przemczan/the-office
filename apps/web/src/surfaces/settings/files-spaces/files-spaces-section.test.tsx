import type { ShelfToolFolderMarks } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  typed,
  until,
} from "../../../shell/page.fixtures.tsx";
import { PageHeadingProvider } from "../../../shell/page-heading.tsx";
import { FilesSpacesSection } from "./files-spaces-section.tsx";
import { S3_FILES_SPACE } from "./files-spaces-settings.fixtures.ts";

afterEach(closePage);

function Section(): ReactNode {
  return (
    <PageHeadingProvider setPageHeading={() => undefined}>
      <FilesSpacesSection />
    </PageHeadingProvider>
  );
}

const STORAGE_PUT = `PUT /api/files-spaces/${S3_FILES_SPACE.id}/storage`;

async function shown(): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": Section });
  await until(() => expect(page.querySelector("h2")?.textContent).toBe("Assets"));
  return page;
}

const ANOTHER_FILES_SPACE_ID = "7c1e2a00-0000-4000-8000-000000000009";

function toolIn(at: number, filesSpaceId: string): ShelfToolFolderMarks["tools"][number] {
  const id = `8d2f3b00-0000-4000-8000-00000000000${at}`;
  return { toolId: id, name: `Tool ${at}`, filesSpaceId, folderId: id };
}

function dialogOpen(): HTMLElement | null {
  return document.body.querySelector('[role="dialog"]');
}

/** The Remove window of Assets, once it knows which tools keep files where. */
async function openedRemove(tools: ShelfToolFolderMarks["tools"]): Promise<HTMLElement> {
  stubService({
    "GET /api/files-spaces": () => ({ status: 200, body: [S3_FILES_SPACE] }),
    "GET /api/projects": () => ({ status: 200, body: [] }),
    "GET /api/shelf-tools-folder/marks": () => ({
      status: 200,
      body: { toolsFolder: null, tools },
    }),
  });
  const page = await shown();
  act(() => buttonNamed(page, "Remove")?.click());
  await until(() => expect(buttonNamed(dialogOpen() ?? page, "Remove")?.disabled).toBe(false));
  const opened = dialogOpen();
  if (opened === null) throw new Error("The Remove window didn't open.");
  return opened;
}

describe("Settings › Files spaces", () => {
  it("opens the new form with the list's empty words while there is no Files space", async () => {
    stubService({ "GET /api/files-spaces": () => ({ status: 200, body: [] }) });
    const { page } = await openPage("/", { "/": Section });

    await until(() =>
      expect(page.textContent).toContain(
        "No Files space yet. Add one to keep files for your Projects in a folder, a bucket or a share.",
      ),
    );
    expect(page.textContent).toContain("A new folder in the Office data directory");
  });

  it("asks what happens to the files before a new root folder is sent, then copies", async () => {
    const sent = stubService({
      "GET /api/files-spaces": () => ({ status: 200, body: [S3_FILES_SPACE] }),
      "GET /api/projects": () => ({ status: 200, body: [] }),
      [STORAGE_PUT]: () => ({
        status: 200,
        body: {
          ...S3_FILES_SPACE,
          copy: { files: { done: 0, total: 3 }, bytes: { done: 0, total: 30 } },
        },
      }),
    });
    const page = await shown();
    expect(page.textContent).toContain("Set");

    typed(page, "Root folder", "media/");
    act(() => buttonNamed(page, "Save")?.click());
    await until(() => expect(document.body.textContent).toContain("Change Assets's storage"));
    expect(sent.some(({ request }) => request === STORAGE_PUT)).toBe(false);
    act(() => buttonNamed(document.body, "Change the storage")?.click());

    await until(() =>
      expect(sent.find(({ request }) => request === STORAGE_PUT)?.body).toEqual({
        storage: { ...S3_FILES_SPACE.storage, rootFolder: "media/" },
        files: "copy",
      }),
    );
  });

  it("shows a failed check on the Storage card and closes the window", async () => {
    stubService({
      "GET /api/files-spaces": () => ({ status: 200, body: [S3_FILES_SPACE] }),
      "GET /api/projects": () => ({ status: 200, body: [] }),
      [STORAGE_PUT]: () => ({
        status: 422,
        body: { message: "The bucket office-media doesn't exist." },
      }),
    });
    const page = await shown();

    typed(page, "Bucket", "office-media");
    act(() => buttonNamed(page, "Save")?.click());
    await until(() => expect(buttonNamed(document.body, "Change the storage")).toBeDefined());
    act(() => buttonNamed(document.body, "Change the storage")?.click());

    await until(() => expect(page.textContent).toContain("The storage didn't pass the check"));
    expect(page.textContent).toContain("The bucket office-media doesn't exist.");
    expect(buttonNamed(document.body, "Change the storage")).toBeUndefined();
  });

  it("says in the Remove window how many tools keep files there", async () => {
    const dialog = await openedRemove([
      toolIn(1, S3_FILES_SPACE.id),
      toolIn(2, S3_FILES_SPACE.id),
      toolIn(3, ANOTHER_FILES_SPACE_ID),
    ]);
    expect(dialog.textContent).toContain(
      "2 tools keep their files there. The files stay in the storage, and each tool's new folder starts empty.",
    );
  });

  it("says nothing of tools in the Remove window when none keeps files there", async () => {
    const dialog = await openedRemove([toolIn(1, ANOTHER_FILES_SPACE_ID)]);
    expect(dialog.textContent).not.toContain("tool");
  });
});
