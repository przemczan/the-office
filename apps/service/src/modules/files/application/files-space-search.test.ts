import { describe, expect, it } from "vitest";
import { StorageFailure } from "../domain/storage-failure.js";
import { filesTestbed } from "./files-application.fixtures.js";

describe("FilesSpaceSearch", () => {
  it("finds names by the start of their words, punctuation splitting them, in one Files space or all", async () => {
    const files = filesTestbed();
    const { filesSpace: docs } = await files.addLocal("Docs", "/data/docs", (disk) => {
      disk.putFile("specs/spec.md", "spec");
      disk.putFile("specs/inspector.txt", "no");
    });
    const { filesSpace: assets, storage } = await files.addLocal(
      "Assets",
      "/data/assets",
      (disk) => {
        disk.putFile("brand-spec-2024.pdf", "pdf");
      },
    );

    const everywhere = await files.search.search("spec");
    const inDocs = await files.search.search("SPEC md", docs.id);

    expect(everywhere.map(({ entry }) => entry.name).toSorted()).toEqual([
      "brand-spec-2024.pdf",
      "spec.md",
      "specs",
    ]);
    expect(inDocs.map(({ filesSpaceName, entry }) => [filesSpaceName, entry.path])).toEqual([
      ["Docs", "specs/spec.md"],
    ]);

    // It reads the index alone, so it answers while the storage can't be reached.
    storage.fail = new StorageFailure("unreachable", "The share is gone.");
    expect((await files.search.search("2024", assets.id)).map(({ entry }) => entry.name)).toEqual([
      "brand-spec-2024.pdf",
    ]);
    expect(await files.search.search("  ...  ")).toEqual([]);
  });
});
