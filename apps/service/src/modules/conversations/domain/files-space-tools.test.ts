import { FILES_SPACE_OFFICE_ACTIONS, FILES_SPACE_TOOL_NAMES } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { defaultPromptTexts } from "../../prompt-templates/index.js";
import { authorityInEffect, type AuthorityInEffect } from "../../people/index.js";
import { NO_MEMORY, taskThreadBrief, withFilesSpaces, type BriefFilesSpacesPart } from "./brief.js";
import { CONVERSATIONS_PROMPT_TEMPLATES } from "./conversations-prompt-templates.js";
import {
  COPY_TO_WORKTREE_TOOL,
  FILES_SPACE_ACTION_TOOL_NAMES,
  FILES_SPACE_STAGE_TOOLS,
  FILES_SPACE_TOOL_GROUPS,
  LIST_FILES_SPACES_TOOL,
  SAVE_TO_FILES_SPACE_TOOL,
  withWorktreeTools,
} from "./files-space-tool-names.js";
import { HAND_WRITTEN_TOOL_GROUPS, offeredFilesSpaceTools } from "./hand-written-tool-groups.js";
import { isOffered, valueInPlaces } from "./office-tool-ruling.js";
import { READING_OFFICE_TOOLS } from "./session-instructions.js";

const ALLOWED = { kind: "allowed" } as const;
const ASK_ME = { kind: "ask-me" } as const;
const NEVER = { kind: "never" } as const;
const PROPOSAL = { kind: "proposal" } as const;

type Pair = Extract<AuthorityInEffect["writeFiles"], { kind: "places-and-elsewhere" }>;

const pair = (places: Pair["places"], elsewhere: Pair["elsewhere"]): Pair => ({
  kind: "places-and-elsewhere",
  places,
  elsewhere,
});

describe("the Files space's tools as Conversations names them", () => {
  it("are the contracts' names, each in its Authority group", () => {
    const handWritten = Object.values(FILES_SPACE_TOOL_NAMES);
    const actions = FILES_SPACE_OFFICE_ACTIONS.filter(({ area }) => area === "filesSpace");

    expect(new Set([LIST_FILES_SPACES_TOOL, ...FILES_SPACE_STAGE_TOOLS])).toEqual(
      new Set([...handWritten, ...actions.map(({ name }) => name)]),
    );
    expect([...FILES_SPACE_ACTION_TOOL_NAMES]).toEqual(actions.map(({ name }) => name));
    for (const { name, group } of actions) expect(FILES_SPACE_TOOL_GROUPS[name]).toBe(group);
    expect([COPY_TO_WORKTREE_TOOL, SAVE_TO_FILES_SPACE_TOOL]).toEqual([
      FILES_SPACE_TOOL_NAMES.copyToWorktree,
      FILES_SPACE_TOOL_NAMES.saveToFilesSpace,
    ]);
  });

  it("put every hand-written one but list_files_spaces in Read files, save_to_files_space in Write files", () => {
    for (const name of Object.values(FILES_SPACE_TOOL_NAMES)) {
      const expected =
        name === "list_files_spaces"
          ? undefined
          : name === "save_to_files_space"
            ? "writeFiles"
            : "readFiles";
      expect(HAND_WRITTEN_TOOL_GROUPS[name]).toBe(expected);
    }
    expect(READING_OFFICE_TOOLS).toContain(LIST_FILES_SPACES_TOOL);
  });
});

describe("a Write files value by the places a call writes", () => {
  const developers = pair(ALLOWED, ASK_ME);

  it("takes the work's places' half there, and the elsewhere half elsewhere", () => {
    expect(valueInPlaces(developers, ["works-places"])).toEqual(ALLOWED);
    expect(valueInPlaces(developers, ["elsewhere"])).toEqual(ASK_ME);
  });

  it("takes the stricter of a move's source and target", () => {
    expect(valueInPlaces(developers, ["elsewhere", "works-places"])).toEqual(ASK_ME);
    expect(valueInPlaces(pair(PROPOSAL, ALLOWED), ["elsewhere", "works-places"])).toEqual(PROPOSAL);
  });

  it("rules a call that names no place as elsewhere", () => {
    expect(valueInPlaces(developers, [])).toEqual(ASK_ME);
  });

  it("leaves the tool offered unless both halves are Never", () => {
    expect(isOffered(pair(NEVER, ASK_ME))).toBe(true);
    expect(isOffered(pair(ALLOWED, NEVER))).toBe(true);
    expect(isOffered(pair(NEVER, NEVER))).toBe(false);
  });
});

describe("the worktree tools a session is offered", () => {
  const tools = ["read_task", "copy_to_worktree", "save_to_files_space"];

  it("leaves both out where the Thread has no Task's worktree", () => {
    expect(withWorktreeTools(tools, { taskWorktree: false, edits: true })).toEqual(["read_task"]);
  });

  it("leaves copy_to_worktree out of a session that can't edit, keeping save_to_files_space", () => {
    expect(withWorktreeTools(tools, { taskWorktree: true, edits: false })).toEqual([
      "read_task",
      "save_to_files_space",
    ]);
    expect(withWorktreeTools(tools, { taskWorktree: true, edits: true })).toEqual(tools);
  });
});

describe("an Agent Stage's Files space tools", () => {
  const stageList = ["read_task", LIST_FILES_SPACES_TOOL, ...FILES_SPACE_STAGE_TOOLS];

  it("are all offered to a Developer, whose Read files is Allowed and Write files isn't Never", () => {
    expect(offeredFilesSpaceTools(stageList, authorityInEffect("developer", {}))).toEqual(
      stageList,
    );
  });

  it("leave out those at Never, keeping the Stage's other tools", () => {
    const readOnly = authorityInEffect("developer", { writeFiles: pair(NEVER, NEVER) });
    const none = authorityInEffect("developer", {
      readFiles: NEVER,
      writeFiles: pair(NEVER, NEVER),
    });

    const reading = offeredFilesSpaceTools(stageList, readOnly);
    expect(reading).toContain("copy_to_worktree");
    expect(reading).toContain("rescan_files_space");
    expect(reading).not.toContain("save_to_files_space");
    expect(reading).not.toContain("write_files_space_file");
    expect(offeredFilesSpaceTools(stageList, none)).toEqual(["read_task"]);
  });
});

describe("the Files spaces in a Brief", () => {
  const prompts = defaultPromptTexts(CONVERSATIONS_PROMPT_TEMPLATES);
  const brief = taskThreadBrief(prompts, {
    record: "## The Task\n\nExport the report.",
    continuing: false,
    answered: [],
    open: undefined,
    memory: NO_MEMORY,
    otherProjects: [],
  });
  const part: BriefFilesSpacesPart = {
    filesSpaces: [
      { name: "Team files", unreachable: false },
      { name: "Archive", unreachable: true },
    ],
    workPlaces: [
      { filesSpaceName: "Team files", path: "/projects/reports" },
      { filesSpaceName: "Archive", path: "/2026/report.pdf" },
    ],
  };
  const filesPart = (text: string) => text.slice(brief.text.trimEnd().length + 2);

  it("names a chat's Files spaces and says it has no work's places", () => {
    const chat = withFilesSpaces(
      prompts,
      brief,
      { ...part, workPlaces: [] },
      {
        onWork: false,
        copiesToWorktree: false,
      },
    );

    expect(chat.text.startsWith(brief.text.trimEnd())).toBe(true);
    expect(chat.tokens).toBeGreaterThan(brief.tokens);
    expect(filesPart(chat.text)).toMatchInlineSnapshot(`
      "## The Files spaces

      You reach the Files spaces only through their Office tools, never with your file tools or the shell:

      - Team files
      - Archive: Unreachable, its storage can't be reached now

      This Thread is on no Task or Initiative, so it has no work's places: every write in a Files space is elsewhere.

      No listing is loaded here: list a folder with the Files space's tools when the work needs it."
    `);
  });

  it("names a Task Thread's work's places, each with its Files space and path", () => {
    const task = withFilesSpaces(prompts, brief, part, { onWork: true, copiesToWorktree: false });

    expect(filesPart(task.text)).toMatchInlineSnapshot(`
      "## The Files spaces

      You reach the Files spaces only through their Office tools, never with your file tools or the shell:

      - Team files
      - Archive: Unreachable, its storage can't be reached now

      The work's places, where a write is ruled by your Role card's value for the work's places; a write anywhere else is elsewhere:

      - Team files: /projects/reports
      - Archive: /2026/report.pdf

      No listing is loaded here: list a folder with the Files space's tools when the work needs it."
    `);
  });

  it("says, in an Agent Stage with copy_to_worktree, that a copy is committed only when the work means to", () => {
    const stage = withFilesSpaces(
      prompts,
      brief,
      { ...part, workPlaces: [] },
      { onWork: true, copiesToWorktree: true },
    );

    expect(filesPart(stage.text)).toMatchInlineSnapshot(`
      "## The Files spaces

      You reach the Files spaces only through their Office tools, never with your file tools or the shell:

      - Team files
      - Archive: Unreachable, its storage can't be reached now

      The work has no places: its Projects have no Project space and no Files space file or folder is linked to it, so every write in a Files space is elsewhere.

      No listing is loaded here: list a folder with the Files space's tools when the work needs it.
      A file copied into the worktree with copy_to_worktree is for reading or building: commit it only when the work means to."
    `);
  });

  it("is left out where Files gives no part, as where Read files is Never", () => {
    expect(
      withFilesSpaces(prompts, brief, undefined, { onWork: true, copiesToWorktree: true }),
    ).toBe(brief);
  });
});
