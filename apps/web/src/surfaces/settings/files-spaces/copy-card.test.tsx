import { FILES_SPACE_COPIED_WORDS, type FilesSpace } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
} from "../../../shell/page.fixtures.tsx";
import { FilesSpaceDetail } from "./files-space-detail.tsx";
import { LOCAL_FILES_SPACE } from "./files-spaces-settings.fixtures.ts";

afterEach(closePage);

const COPYING: FilesSpace = {
  ...LOCAL_FILES_SPACE,
  copy: {
    files: { done: 1204, total: 3880 },
    bytes: { done: 2_100_000_000, total: 6_800_000_000 },
  },
};

async function shown(filesSpace: FilesSpace): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": () => <FilesSpaceDetail filesSpace={filesSpace} /> });
  await until(() => expect(page.textContent).toContain("Storage"));
  return page;
}

describe("Settings › Files spaces' copy card", () => {
  it("shows the copy's meter and counts, with its Storage fields, Save and Remove disabled", async () => {
    stubService({ "GET /api/projects": () => ({ status: 200, body: [] }) });
    const page = await shown(COPYING);

    expect(page.textContent).toContain("Being copied to its new storage");
    expect(page.querySelector("[role=progressbar]")).not.toBeNull();
    expect(page.textContent).toContain("1,204 of 3,880 files");
    expect(page.querySelector<HTMLFieldSetElement>("fieldset.files-space-fields")?.disabled).toBe(
      true,
    );
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);
    expect(buttonNamed(page, "Remove")?.disabled).toBe(true);
  });

  it("cancels the copy", async () => {
    const sent = stubService({
      "GET /api/projects": () => ({ status: 200, body: [] }),
      [`POST /api/files-spaces/${COPYING.id}/copy/cancel`]: () => ({
        status: 200,
        body: { ...LOCAL_FILES_SPACE, lastCopy: null },
      }),
    });
    const page = await shown(COPYING);

    act(() => buttonNamed(page, "Cancel")?.click());

    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(
        `POST /api/files-spaces/${COPYING.id}/copy/cancel`,
      ),
    );
  });

  it("says how the last copy ended", async () => {
    stubService({ "GET /api/projects": () => ({ status: 200, body: [] }) });
    const copied = await shown({
      ...LOCAL_FILES_SPACE,
      lastCopy: {
        end: "copied",
        words: FILES_SPACE_COPIED_WORDS,
        endedAt: LOCAL_FILES_SPACE.addedAt,
      },
    });
    expect(copied.textContent).toContain(FILES_SPACE_COPIED_WORDS);
    expect(buttonNamed(copied, "Remove")?.disabled).toBe(false);
    closePage();

    stubService({ "GET /api/projects": () => ({ status: 200, body: [] }) });
    const failed = await shown({
      ...LOCAL_FILES_SPACE,
      lastCopy: { end: "failed", words: "The bucket is full.", endedAt: LOCAL_FILES_SPACE.addedAt },
    });
    expect(failed.textContent).toContain(
      "The copy didn't finish, so Design docs stays on its old storage",
    );
    expect(failed.textContent).toContain("The bucket is full.");
  });
});
