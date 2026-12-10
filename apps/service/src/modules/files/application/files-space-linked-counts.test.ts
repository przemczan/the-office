import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FilesSpaceNotFound } from "../domain/files-space-refused.js";
import { ANN, filesTestbed } from "./files-application.fixtures.js";
import { FilesSpaceLinkedCounts } from "./files-space-linked-counts.js";
import { FilesSpaceLinkedFrom, type PlaceLinking } from "./files-space-linked-from.js";

/** A filler answering the places linking each entry, as a module that links them would. */
function fillerOf(linking: ReadonlyMap<string, readonly PlaceLinking["place"][]>) {
  const asked: string[][] = [];
  return {
    asked,
    filler: {
      linkedFrom: () => Promise.resolve({ places: [], total: 0 }),
      placesLinking: (_filesSpaceId: string, entryIds: readonly string[]) => {
        asked.push([...entryIds]);
        return Promise.resolve(
          entryIds.flatMap((entryId) =>
            (linking.get(entryId) ?? []).map((place) => ({ entryId, place })),
          ),
        );
      },
    },
  };
}

async function setup() {
  const files = filesTestbed();
  const { filesSpace } = await files.addLocal("Docs", "/data/docs", (disk) => {
    disk.putFile("guides/deep/setup.md", "# Setup");
    disk.putFile("guides/intro.md", "# Intro");
    disk.putFile("notes.txt", "notes");
  });
  const idOf = (path: string): string => files.index.atPath(filesSpace.id, path)?.id ?? "";
  const registry = new FilesSpaceLinkedFrom();
  const counts = new FilesSpaceLinkedCounts(files.writes, files.index, files.bin, registry);
  return { files, filesSpace, idOf, registry, counts };
}

describe("FilesSpaceLinkedFrom.linkedCounts", () => {
  it("counts each place once, across fillers and across the entries it links", async () => {
    const registry = new FilesSpaceLinkedFrom();
    const task = { kind: "task", id: "t1" } as const;
    const thread = { kind: "thread", id: "th1" } as const;
    registry.add(
      "work",
      fillerOf(
        new Map([
          ["a", [task]],
          ["b", [task, { kind: "idea", id: "i1" }]],
        ]),
      ).filler,
    );
    registry.add(
      "conversations",
      fillerOf(
        new Map([
          ["a", [thread]],
          ["c", [thread]],
        ]),
      ).filler,
    );

    const counts = await registry.linkedCounts("files-space", [
      { entryId: "a", below: [] },
      { entryId: "folder", below: ["b", "c"] },
    ]);

    expect(counts).toEqual({
      entries: [
        { entryId: "a", places: 2 },
        { entryId: "folder", places: 0 },
      ],
      total: 3,
    });
    expect(await registry.linkedCounts("files-space", [])).toEqual({ entries: [], total: 0 });
  });
});

describe("FilesSpaceLinkedCounts", () => {
  it("counts an entry's own places, and in the total what is below a folder now", async () => {
    const { filesSpace, idOf, registry, counts } = await setup();
    const { filler, asked } = fillerOf(
      new Map([
        [idOf("guides/deep/setup.md"), [{ kind: "task", id: "t1" }]],
        [
          idOf("notes.txt"),
          [
            { kind: "task", id: "t1" },
            { kind: "idea", id: "i1" },
          ],
        ],
      ]),
    );
    registry.add("work", filler);

    const answered = await counts.ofEntries(filesSpace.id, [idOf("notes.txt"), idOf("guides")], {
      below: true,
    });

    expect(answered).toEqual({
      entries: [
        { entryId: idOf("notes.txt"), places: 2 },
        { entryId: idOf("guides"), places: 0 },
      ],
      total: 2,
    });
    expect(asked[0]?.toSorted()).toEqual(
      [
        idOf("notes.txt"),
        idOf("guides"),
        idOf("guides/deep"),
        idOf("guides/deep/setup.md"),
        idOf("guides/intro.md"),
      ].toSorted(),
    );
    expect(
      await counts.ofEntries(filesSpace.id, [idOf("notes.txt"), idOf("guides")], { below: false }),
    ).toEqual({ entries: answered.entries, total: 2 });
    expect(asked[1]?.toSorted()).toEqual([idOf("notes.txt"), idOf("guides")].toSorted());
    await expect(
      counts.ofEntries(filesSpace.id, [randomUUID()], { below: false }),
    ).rejects.toBeInstanceOf(FilesSpaceNotFound);
  });

  it("counts the places linking what bin items keep, a deleted folder's entries below it too", async () => {
    const { files, filesSpace, idOf, registry, counts } = await setup();
    registry.add(
      "work",
      fillerOf(
        new Map([
          [idOf("guides/deep/setup.md"), [{ kind: "task", id: "t1" }]],
          [
            idOf("notes.txt"),
            [
              { kind: "task", id: "t1" },
              { kind: "idea", id: "i1" },
            ],
          ],
        ]),
      ).filler,
    );
    const guides = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("guides") },
      ANN,
    );
    const notes = await files.binService.delete(
      { filesSpaceId: filesSpace.id, entryId: idOf("notes.txt") },
      ANN,
    );

    expect(await counts.ofBinItems(filesSpace.id, [guides.id])).toBe(1);
    expect(await counts.ofBinItems(filesSpace.id, [notes.id, guides.id])).toBe(2);
    expect(await counts.ofBinItems(filesSpace.id, undefined)).toBe(2);
    await files.binService.deleteForGood(filesSpace.id, [notes.id], ANN);
    expect(await counts.ofBinItems(filesSpace.id, undefined)).toBe(1);
    await expect(counts.ofBinItems(filesSpace.id, [notes.id])).rejects.toBeInstanceOf(
      FilesSpaceNotFound,
    );
  });
});
