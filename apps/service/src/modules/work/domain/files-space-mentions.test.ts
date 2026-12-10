import { filesSpaceEntryLinksIn } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  authorOfCause,
  filesSpaceMentionsIn,
  handoverNoteMentions,
  mentionChanges,
} from "./files-space-mentions.js";
import type { HandoverNote } from "./record-words.js";

const SPACE = "0d4f6c1e-6d1b-4b8e-9a51-6a3f0a1b2c3d";
const REPORT = "7a1e2b3c-4d5e-4f60-8a71-8b9c0d1e2f30";
const DESIGNS = "9b2c3d4e-5f60-4a71-9b82-0c1d2e3f4a5b";
const reportUrl = `/files-spaces/${SPACE}/files/${REPORT}`;
const designsUrl = `https://office.example/files-spaces/${SPACE}/folders/${DESIGNS}`;

describe("a text's Mentions of Files space entries", () => {
  const text = [
    `See [the report](${reportUrl}), and ${designsUrl}.`,
    `Again [it](${reportUrl}); a path /Shared/report.pdf links nothing,`,
    `nor does /files-spaces/${SPACE}/files/not-an-id or /tasks/${REPORT}.`,
  ].join("\n");

  it("reads each file and folder once, by its address, in the order first linked", () => {
    expect(filesSpaceMentionsIn(text)).toEqual([
      { filesSpaceId: SPACE, entryId: REPORT },
      { filesSpaceId: SPACE, entryId: DESIGNS },
    ]);
  });

  it("reads them as the contracts' links do", () => {
    expect(filesSpaceMentionsIn(text)).toEqual(
      filesSpaceEntryLinksIn(text).map(({ filesSpaceId, entryId }) => ({ filesSpaceId, entryId })),
    );
  });

  it("keeps those still mentioned, adds the new ones and drops those gone", () => {
    const kept = [
      { filesSpaceId: SPACE, entryId: REPORT },
      { filesSpaceId: SPACE, entryId: "11111111-2222-4333-8444-555555555555" },
    ];

    expect(mentionChanges(kept, text)).toEqual({
      added: [{ filesSpaceId: SPACE, entryId: DESIGNS }],
      removed: [{ filesSpaceId: SPACE, entryId: "11111111-2222-4333-8444-555555555555" }],
    });
    expect(mentionChanges([], "Nothing linked.")).toEqual({ added: [], removed: [] });
  });

  it("names the Author behind an edit, never a way back's step or another cause", () => {
    const user = { userId: "u", name: "Ann Lee" };
    expect(authorOfCause({ kind: "user", user, wayBack: { kind: "pause" } } as never)).toEqual({
      kind: "user",
      user,
    });
    expect(authorOfCause({ kind: "person", roleKey: "planner", askedBy: user })).toEqual({
      kind: "person",
      roleKey: "planner",
      askedBy: user,
    });
    expect(authorOfCause({ kind: "pipeline" })).toBeUndefined();
    expect(authorOfCause(undefined)).toBeUndefined();
  });
});

describe("a Handover note's Mentions", () => {
  const ended = new Date("2026-12-10T09:00:00.000Z");
  const notes: HandoverNote[] = [
    {
      stageRunId: "run-1",
      stageName: "Implement",
      roleKey: "developer",
      note: `Wrote ${reportUrl}`,
      endedAt: ended,
    },
    {
      stageRunId: "run-2",
      stageName: "Review",
      roleKey: "reviewer",
      note: `Read ${designsUrl}`,
      endedAt: ended,
    },
    {
      stageRunId: "run-3",
      stageName: "Fix",
      roleKey: "developer",
      note: `Still ${reportUrl}`,
      endedAt: undefined,
    },
  ];

  it("is made by the note's person at its run's end, for each ended run not recorded yet", () => {
    expect(handoverNoteMentions("task", notes, new Set(["run-2"]))).toEqual([
      {
        filesSpaceId: SPACE,
        entryId: REPORT,
        text: { kind: "handover-note", recordId: "task", stageRunId: "run-1" },
        mentionedBy: { kind: "person", roleKey: "developer" },
        mentionedAt: ended,
      },
    ]);
  });
});
