import { describe, expect, it } from "vitest";
import type { PersonRecords } from "../../people/index.js";
import type { ProjectRecordSource } from "../ports/project-record-source.js";
import type { ThreadRepository } from "../ports/thread-repository.js";
import { MentionedRecords } from "./mentioned-records.js";
import { ShelfToolMentionRegistry } from "./shelf-tool-mention-registry.js";
import type { WorkRecords } from "./work-records.js";

const RADAR = { kind: "shelf-tool", toolId: "radar" } as const;

function recordsWith(shelfTools: ShelfToolMentionRegistry): MentionedRecords {
  return new MentionedRecords(
    {} as ThreadRepository,
    {} as WorkRecords,
    {} as PersonRecords,
    {} as ProjectRecordSource,
    undefined,
    undefined,
    undefined,
    shelfTools,
  );
}

describe("a Shelf tool a message mentions", () => {
  it("is read through the source registered for it", async () => {
    const registry = new ShelfToolMentionRegistry();
    registry.register({ recordFor: ({ toolId }) => Promise.resolve(`The tool ${toolId}`) });

    expect(await recordsWith(registry).read("cto", [RADAR])).toEqual([
      { mention: RADAR, text: "The tool radar" },
    ]);
  });

  it("reads as gone while no source is registered", async () => {
    expect(await recordsWith(new ShelfToolMentionRegistry()).read("cto", [RADAR])).toEqual([
      { mention: RADAR, text: undefined },
    ]);
  });
});
