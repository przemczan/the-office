import type { FilesSpaceEntry, FilesSpaceSearchHit, Initiative } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  fileMentionables,
  FILES_SHOWN,
  matchingMentionables,
  mentionables,
  mentionQueryAt,
  mentionsOpenPage,
  offersOpenPage,
  withMentionLinks,
  type Mentionable,
} from "./mention-words.ts";

const DOCS = "2b9c0f43-8f0a-4d5e-9b7a-3c1e5f6a7b8c";
const OTHER = "6e4d2c1b-0a9f-4e8d-8c7b-6a5f4e3d2c1b";

function aHit(
  name: string,
  path: string,
  fields: Partial<FilesSpaceEntry> = {},
  filesSpaceName = "Design docs",
): FilesSpaceSearchHit {
  return {
    filesSpaceName,
    entry: {
      id: `00000000-0000-4000-8000-${String(path.length).padStart(12, "0")}`,
      filesSpaceId: DOCS,
      name,
      path,
      kind: "file",
      size: 10,
      modifiedAt: null,
      changeTag: null,
      mediaType: "text/markdown",
      text: true,
      nameProblems: [],
      itemCount: null,
      ...fields,
    },
  };
}

const EXPORT: Mentionable = { kind: "task", label: "Export", path: "/tasks/a" };
const EXPORT_CSV: Mentionable = { kind: "task", label: "Export CSV [beta]", path: "/tasks/b" };
const DARK_MODE: Mentionable = { kind: "idea", label: "Dark mode", path: "/work/ideas?idea=c" };

function anInitiative(id: string, state: Initiative["state"]): Initiative {
  return {
    id,
    name: `Initiative ${id}`,
    outcome: "",
    state,
    originIdeaId: "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    projectIds: [],
    createdBy: { kind: "user", user: null },
    createdAt: "2026-10-28T10:00:00.000Z",
    endedAt: null,
    archivedAt: null,
    pausedAt: null,
    planningThreadId: null,
    autoMode: false,
    pipelines: [],
    shortName: null,
    engineOverride: null,
    branches: [],
  };
}

describe("the @ being typed", () => {
  it("is found at the start of the message or after a space, up to the caret", () => {
    expect(mentionQueryAt("@exp", 4)).toEqual({ start: 0, query: "exp" });
    expect(mentionQueryAt("Look at @dark mo and", 16)).toEqual({ start: 8, query: "dark mo" });
  });

  it("is not an address, nor one on an earlier line", () => {
    expect(mentionQueryAt("mail me@example.com", 19)).toBeUndefined();
    expect(mentionQueryAt("@export\nnext", 12)).toBeUndefined();
  });
});

describe("the records the picker offers", () => {
  it("are those whose words hold the query, or whose kind starts with it", () => {
    const records = [EXPORT, EXPORT_CSV, DARK_MODE];

    expect(matchingMentionables(records, "csv")).toEqual([EXPORT_CSV]);
    expect(matchingMentionables(records, "ide")).toEqual([DARK_MODE]);
    expect(matchingMentionables(records, "")).toEqual(records);
  });

  it("include the Initiatives by their page, leaving out a dropped one", () => {
    expect(
      mentionables([], [anInitiative("a", "active"), anInitiative("b", "dropped")], [], []),
    ).toEqual([{ kind: "initiative", label: "Initiative a", path: "/work/initiatives/a" }]);
  });
});

describe("a message with mentions", () => {
  it("links each picked record still in the text, the longest label first", () => {
    expect(
      withMentionLinks("Is @Export CSV [beta] done? See @Export and @Dark mode.", [
        EXPORT,
        EXPORT_CSV,
      ]),
    ).toBe("Is [@Export CSV \\[beta\\]](/tasks/b) done? See [@Export](/tasks/a) and @Dark mode.");
  });

  it("links picks sharing a label in the order they were picked, the last one again after", () => {
    expect(
      withMentionLinks("Compare @README.md with @README.md, then @README.md.", [
        { label: "README.md", path: "/files-spaces/a/files/one" },
        { label: "README.md", path: "/files-spaces/a/files/two" },
      ]),
    ).toBe(
      "Compare [@README.md](/files-spaces/a/files/one) with [@README.md](/files-spaces/a/files/two), " +
        "then [@README.md](/files-spaces/a/files/two).",
    );
  });

  it("leaves a label already a link's words as it is, linking the one picked again", () => {
    expect(
      withMentionLinks("See [@README.md](/files-spaces/a/files/one) and @README.md.", [
        { label: "README.md", path: "/files-spaces/a/files/two" },
      ]),
    ).toBe(
      "See [@README.md](/files-spaces/a/files/one) and [@README.md](/files-spaces/a/files/two).",
    );
  });
});

describe("the Open page as a mention", () => {
  it("is offered for an empty query, its words or the current page's, in any case", () => {
    expect(["", "open", "Open p", "open page", "cur", "Current page"].map(offersOpenPage)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(["pa", "open pages", "export"].map(offersOpenPage)).toEqual([false, false, false]);
  });

  it("goes with a message that holds @open page on its own, in any case", () => {
    expect(
      ["@open page", "What about @Open Page?", "See\n@open page, then"].map(mentionsOpenPage),
    ).toEqual([true, true, true]);
    expect(
      ["open page", "mail@open page", "@open pages", "@open page_2", "@open"].map(mentionsOpenPage),
    ).toEqual([false, false, false, false, false]);
  });
});

describe("the files and folders the picker offers", () => {
  it("show their kind's icon, their name and the folder they are in, linked by their ids", () => {
    const folder = aHit("Specs", "Projects/Specs", {
      id: "1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b",
      kind: "folder",
      mediaType: null,
      text: null,
      itemCount: 3,
    });
    const atRoot = aHit("brief.pdf", "brief.pdf", {
      id: "2a3b4c5d-6e7f-4809-9a1b-2c3d4e5f6a7b",
      mediaType: "application/pdf",
      text: false,
    });

    expect(fileMentionables([folder, atRoot], [])).toEqual([
      {
        kind: "folder",
        label: "Specs",
        path: `/files-spaces/${DOCS}/folders/1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b`,
        icon: "folder",
        where: "Design docs › Projects",
      },
      {
        kind: "file",
        label: "brief.pdf",
        path: `/files-spaces/${DOCS}/files/2a3b4c5d-6e7f-4809-9a1b-2c3d4e5f6a7b`,
        icon: "file-type",
        where: "Design docs",
      },
    ]);
  });

  it("put those inside the work's Project spaces first, then the rest in search's order", () => {
    const elsewhere = aHit("plan.md", "Archive/plan.md");
    const inside = aHit("plan-v2.md", "Projects/the-office/plan-v2.md");
    const beside = aHit("plan.md", "Projects/the-office-old/plan.md");
    const otherSpace = aHit("plan.txt", "Projects/the-office/x/plan.txt", { filesSpaceId: OTHER });

    const labels = fileMentionables(
      [elsewhere, beside, otherSpace, inside],
      [{ filesSpaceId: DOCS, path: "Projects/the-office" }],
    ).map(({ where }) => where);

    expect(labels).toEqual([
      "Design docs › Projects › the-office",
      "Design docs › Archive",
      "Design docs › Projects › the-office-old",
      "Design docs › Projects › the-office › x",
    ]);
  });

  it("are 5 at most, and a Project space gone from its Files space orders nothing", () => {
    const hits = Array.from({ length: 7 }, (_, at) => aHit(`n${at}`, `${"a/".repeat(at)}n${at}`));

    expect(fileMentionables(hits, [{ filesSpaceId: DOCS, path: null }])).toHaveLength(FILES_SHOWN);
    expect(FILES_SHOWN).toBe(5);
  });

  it("are linked by their page's address once sent, as records are", () => {
    const [spec] = fileMentionables([aHit("spec.md", "spec.md", { id: OTHER })], []);
    if (!spec) throw new Error("No file offered.");

    expect(withMentionLinks("Read @spec.md first.", [spec])).toBe(
      `Read [@spec.md](/files-spaces/${DOCS}/files/${OTHER}) first.`,
    );
  });
});
