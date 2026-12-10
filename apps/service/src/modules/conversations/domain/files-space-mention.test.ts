import { describe, expect, it } from "vitest";
import {
  briefWithMentionedFilesSpaceEntries,
  eachMentionOnce,
  mentionAuthorOf,
  mentioningTextOf,
  threadLinkPlaces,
  withMentionedFilesSpaceEntries,
  type MentionedFilesSpaceEntry,
} from "./files-space-mention.js";
import { ANN_LEE } from "./user.fixtures.js";

const SPACE = "11111111-1111-4111-8111-111111111111";
const FILE = "22222222-2222-4222-8222-222222222222";
const FOLDER = "33333333-3333-4333-8333-333333333333";
const IDS = (entryId: string) => `filesSpaceId ${SPACE}, entryId ${entryId}`;

function part(entries: readonly MentionedFilesSpaceEntry[]): string {
  return withMentionedFilesSpaceEntries("Look.", entries);
}

describe("withMentionedFilesSpaceEntries", () => {
  it("leaves a message that mentions no file alone", () => {
    expect(withMentionedFilesSpaceEntries("Look.", [])).toBe("Look.");
    const brief = { text: "Brief", tokens: 1 };
    expect(briefWithMentionedFilesSpaceEntries(brief, [])).toBe(brief);
  });

  it("names a file that is there with its Files space, path and ids, and the tool that reads it", () => {
    expect(
      part([
        {
          mention: { kind: "file", filesSpaceId: SPACE, entryId: FILE },
          state: {
            state: "there",
            filesSpaceName: "Docs",
            kind: "file",
            name: "q3.pdf",
            path: "reports/q3.pdf",
          },
        },
      ]),
    ).toBe(
      [
        "Look.",
        "",
        "## Files and folders mentioned",
        "",
        "Read a file with read_files_space_file and list a folder with list_files_space_folder, by the ids below, as your Authority allows.",
        "",
        `- The file "q3.pdf" in the Files space Docs, at reports/q3.pdf (${IDS(FILE)}): read it with read_files_space_file.`,
      ].join("\n"),
    );
  });

  it("lists a readable folder one level deep, then how many more it holds", () => {
    const text = part([
      {
        mention: { kind: "folder", filesSpaceId: SPACE, entryId: FOLDER },
        state: {
          state: "there",
          filesSpaceName: "Docs",
          kind: "folder",
          name: "specs",
          path: "specs",
        },
        folder: {
          readable: true,
          name: "specs",
          path: "specs",
          filesSpaceName: "Docs",
          entries: [
            { entryId: "e1", name: "old", kind: "folder", size: 0 },
            { entryId: "e2", name: "a.md", kind: "file", size: 120 },
          ],
          more: 7,
        },
      },
    ]);
    expect(text).toContain(
      [
        `- The folder "specs" in the Files space Docs, at specs (${IDS(FOLDER)}): list it with list_files_space_folder. It holds:`,
        "  - old: folder (entryId e1)",
        "  - a.md: file, 120 bytes (entryId e2)",
        "  - and 7 more",
      ].join("\n"),
    );
  });

  it("says why a folder can't be read, and names the root folder", () => {
    expect(
      part([
        {
          mention: { kind: "folder", filesSpaceId: SPACE, entryId: FOLDER },
          state: { state: "there", filesSpaceName: "Docs", kind: "folder", name: "", path: "" },
          folder: { readable: false, name: "", why: "Your Read files is Never." },
        },
      ]),
    ).toContain(
      `- The root folder in the Files space Docs, at its root (${IDS(FOLDER)}): it can't be read: Your Read files is Never.`,
    );
    expect(
      part([
        {
          mention: { kind: "folder", filesSpaceId: SPACE, entryId: FOLDER },
          state: { state: "there", filesSpaceName: "Docs", kind: "folder", name: "e", path: "e" },
          folder: {
            readable: true,
            name: "e",
            path: "e",
            filesSpaceName: "Docs",
            entries: [],
            more: 0,
          },
        },
      ]),
    ).toContain("list it with list_files_space_folder. It holds nothing.");
  });

  it("words each state a link shows", () => {
    const text = part([
      {
        mention: { kind: "file", filesSpaceId: SPACE, entryId: FILE },
        state: {
          state: "in-bin",
          filesSpaceName: "Docs",
          kind: "file",
          name: "q3.pdf",
          wasAt: "reports/q3.pdf",
          deleteForGoodAt: new Date("2026-12-31T08:00:00.000Z"),
        },
      },
      {
        mention: { filesSpaceId: SPACE, entryId: FILE },
        state: { state: "deleted", name: "x.txt" },
      },
      {
        mention: { kind: "folder", filesSpaceId: SPACE, entryId: FOLDER },
        state: { state: "gone", name: null },
      },
      {
        mention: { kind: "file", filesSpaceId: SPACE, entryId: FILE },
        state: { state: "files-space-removed" },
      },
      {
        mention: { kind: "file", filesSpaceId: SPACE, entryId: FILE },
        state: { state: "unreachable", filesSpaceName: "S3", error: "Access denied." },
      },
      { mention: { kind: "file", filesSpaceId: SPACE, entryId: FILE }, state: undefined },
    ]);
    expect(text.split("\n").slice(6)).toEqual([
      `- The file "q3.pdf" (${IDS(FILE)}) is in the bin of the Files space Docs, taken from reports/q3.pdf, until it is deleted for good on 2026-12-31; find it with list_files_space_bin.`,
      `- The file or folder "x.txt" (${IDS(FILE)}) was deleted for good.`,
      `- A folder whose name The Office doesn't know (${IDS(FOLDER)}) is gone: moved or deleted outside The Office.`,
      `- A file (${IDS(FILE)}) was in a Files space that was removed.`,
      `- A file (${IDS(FILE)}) of the Files space S3, which can't be reached now: Access denied.`,
      `- A file (${IDS(FILE)}): The Office can't resolve its name now.`,
    ]);
  });
});

describe("mentions", () => {
  it("takes each address once, the message's first", () => {
    expect(
      eachMentionOnce(
        [{ kind: "file", filesSpaceId: SPACE, entryId: FILE }],
        [
          { filesSpaceId: SPACE, entryId: FILE },
          { filesSpaceId: SPACE, entryId: FOLDER },
        ],
      ),
    ).toEqual([
      { kind: "file", filesSpaceId: SPACE, entryId: FILE },
      { filesSpaceId: SPACE, entryId: FOLDER },
    ]);
  });

  it("reads a message's text and who wrote it", () => {
    const said = {
      kind: "user",
      text: "Hi",
      delivery: "delivered",
      writtenBy: ANN_LEE,
    } as const;
    expect(mentioningTextOf(said)).toBe("Hi");
    expect(mentionAuthorOf(said)).toEqual({ kind: "user", user: ANN_LEE });
    const person = { kind: "person", roleKey: "developer", text: "On it" } as const;
    expect(mentioningTextOf(person)).toBe("On it");
    expect(mentionAuthorOf(person)).toEqual({ kind: "person", roleKey: "developer" });
    const changes = { kind: "changes-allowed", allowed: true, by: ANN_LEE } as const;
    expect(mentioningTextOf(changes)).toBeUndefined();
  });
});

function at(hour: number): Date {
  return new Date(`2026-10-25T${String(hour).padStart(2, "0")}:00:00.000Z`);
}

describe("threadLinkPlaces", () => {
  it("gives each Thread once, by its first Mention, the newest first", () => {
    expect(
      threadLinkPlaces([
        {
          entryId: FILE,
          threadId: "t1",
          threadTitle: "Deploys",
          author: { kind: "person", roleKey: "developer" },
          at: at(11),
        },
        {
          entryId: FILE,
          threadId: "t1",
          threadTitle: "Deploys",
          author: { kind: "user", user: ANN_LEE },
          at: at(9),
        },
        {
          entryId: FILE,
          threadId: "t2",
          threadTitle: null,
          author: { kind: "office" },
          at: at(10),
        },
      ]),
    ).toEqual([
      { kind: "thread", id: "t2", title: "A Thread", as: "mention", by: "The Office", at: at(10) },
      {
        kind: "thread",
        id: "t1",
        title: "Deploys",
        as: "mention",
        by: "the user Ann Lee",
        at: at(9),
      },
    ]);
  });
});
