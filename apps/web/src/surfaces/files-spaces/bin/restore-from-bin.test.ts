import type { FilesSpaceWritten } from "@the-office/contracts";
import { describe, expect, it, vi } from "vitest";
import { RefusedAs } from "../../../api/api-client.ts";
import type { restoreFromBin } from "../../../api/files.ts";
import type {
  Clash,
  ClashAnswer,
} from "../../../shell/files-spaces/files-space-progress-context.ts";
import { restoreEach } from "./restore-from-bin.ts";

const FILES_SPACE = { id: "fs-1", name: "Docs" };
const WRITTEN: FilesSpaceWritten = { entry: null };

function clashOn(path: string): RefusedAs<unknown> {
  return new RefusedAs(409, `${path} is there`, {
    kind: "name-already-there",
    message: `${path} is there`,
    path,
  });
}

/** A restore that refuses each bin item named in `clashing` until it is asked with an answer. */
function restoreClashingOn(clashing: Readonly<Record<string, string>>) {
  return vi.fn<typeof restoreFromBin>(async (_filesSpaceId, binItemId, options) => {
    const path = clashing[binItemId];
    if (path !== undefined && (options?.onClash ?? "ask") === "ask") throw clashOn(path);
    return WRITTEN;
  });
}

describe("restoring from the bin", () => {
  it("asks on a name already there and restores with the choice", async () => {
    const restore = restoreClashingOn({ a: "Specs/a.md" });
    const asked: Clash[] = [];
    const askClash = async (clash: Clash): Promise<ClashAnswer> => {
      asked.push(clash);
      return { choice: "keep-both", forTheRest: false };
    };
    const restored = await restoreEach(
      FILES_SPACE,
      [{ binItemId: "a" }, { binItemId: "b" }],
      askClash,
      restore,
    );
    expect(restored).toEqual({ written: [WRITTEN, WRITTEN], cancelled: false });
    expect(asked).toEqual([{ name: "a.md", folderName: "Specs", write: "restore", moreCount: 1 }]);
    expect(restore.mock.calls.map(([, id, options]) => [id, options?.onClash])).toEqual([
      ["a", "ask"],
      ["a", "keep-both"],
      ["b", "ask"],
    ]);
  });

  it("holds the answer for the rest when the user says so", async () => {
    const restore = restoreClashingOn({ a: "a.md", b: "b.md" });
    const askClash = vi.fn<(clash: Clash) => Promise<ClashAnswer>>(async () => ({
      choice: "skip",
      forTheRest: true,
    }));
    await restoreEach(FILES_SPACE, [{ binItemId: "a" }, { binItemId: "b" }], askClash, restore);
    expect(askClash).toHaveBeenCalledOnce();
    expect(askClash.mock.calls[0]).toEqual([
      { name: "a.md", folderName: "Docs", write: "restore", moreCount: 1 },
    ]);
    expect(restore.mock.calls.at(-1)?.[2]?.onClash).toBe("skip");
  });

  it("stops what is still to go when the window is closed", async () => {
    const restore = restoreClashingOn({ a: "a.md" });
    const restored = await restoreEach(
      FILES_SPACE,
      [{ binItemId: "a" }, { binItemId: "b" }],
      async () => null,
      restore,
    );
    expect(restored).toEqual({ written: [], cancelled: true });
    expect(restore).toHaveBeenCalledOnce();
  });

  it("stops on any other refusal, answering what it restored before it", async () => {
    const changed = new RefusedAs(409, "changed", {
      kind: "changed-since-read",
      message: "changed",
      path: "b.md",
    });
    const restore = vi.fn<typeof restoreFromBin>(async (_filesSpaceId, binItemId) => {
      if (binItemId === "b") throw changed;
      return WRITTEN;
    });
    const restored = await restoreEach(
      FILES_SPACE,
      [{ binItemId: "a" }, { binItemId: "b" }, { binItemId: "c" }],
      async () => null,
      restore,
    );
    expect(restored).toEqual({ written: [WRITTEN], cancelled: false, failed: changed });
    expect(restore).toHaveBeenCalledTimes(2);
  });
});
