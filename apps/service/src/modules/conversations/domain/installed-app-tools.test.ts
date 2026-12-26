import { describe, expect, it } from "vitest";
import { authorityInEffect } from "../../people/index.js";
import { defaultPromptTexts } from "../../prompt-templates/index.js";
import { withInstalledApps, type Brief } from "./brief.js";
import { CONVERSATIONS_PROMPT_TEMPLATES } from "./conversations-prompt-templates.js";
import { narrowedStageTools, offeredToPerson } from "./hand-written-tool-groups.js";
import {
  INSTALLED_APP_STAGE_TOOLS,
  INSTALLED_APP_TOOL_GROUPS,
  RUN_COMMAND_ON_SERVER_TOOL,
} from "./installed-app-tool-names.js";

const NEVER = { kind: "never" } as const;
const LOOKING = [
  "list_installed_apps",
  "read_installed_app",
  "read_installed_app_status",
  "read_installed_app_logs",
];
const OPERATING = ["restart_installed_app", "back_up_installed_app", "update_installed_app"];
const NOTES = "propose_installed_app_notes";

describe("an Agent Stage's Installed app tools", () => {
  const stageList = ["read_task", ...INSTALLED_APP_STAGE_TOOLS];

  it("are all but any command, and the one that works only in an app's own chat", () => {
    expect(INSTALLED_APP_STAGE_TOOLS).toEqual([...LOOKING, ...OPERATING, NOTES]);
  });

  it("are all offered to a Developer, none of whose rows is Never", () => {
    expect(narrowedStageTools(stageList, authorityInEffect("developer", {}))).toEqual(stageList);
  });

  it.each([
    ["Look at apps", { lookAtApps: NEVER }, [...OPERATING, NOTES]],
    ["Operate apps", { operateApps: NEVER }, [...LOOKING, NOTES]],
    ["Propose commands and Notes", { proposeCommandsAndNotes: NEVER }, [...LOOKING, ...OPERATING]],
  ])("leave out those of %s at Never, keeping the rest", (_row, set, left) => {
    expect(narrowedStageTools(stageList, authorityInEffect("developer", set))).toEqual([
      "read_task",
      ...left,
    ]);
  });
});

describe("a person's Installed app tools in a Thread the user talks in", () => {
  const registered = Object.entries(INSTALLED_APP_TOOL_GROUPS).map(([name, group]) => ({
    name,
    group,
  }));

  it("come with the registered tools, without those at Never", () => {
    const offered = offeredToPerson(
      "developer",
      authorityInEffect("developer", { operateApps: NEVER }),
      ["read_task"],
      registered,
      { stageThread: false, consultation: false, setRows: {} },
    );

    expect(offered).toEqual(["read_task", ...LOOKING, NOTES]);
  });

  it.each([
    [false, ["read_task", RUN_COMMAND_ON_SERVER_TOOL]],
    [true, ["read_task"]],
  ])("run any command there, and not in a Consultation (%s)", (consultation, offered) => {
    expect(
      offeredToPerson(
        "developer",
        authorityInEffect("developer", {}),
        ["read_task"],
        [{ name: RUN_COMMAND_ON_SERVER_TOOL, group: "anyCommand" }],
        { stageThread: false, consultation, setRows: {} },
      ),
    ).toEqual(offered);
  });
});

describe("the Tool shelf's tools", () => {
  it.each([
    [false, ["read_task", "read_shelf_tool", "change_shelf_tool", "remove_shelf_tool"]],
    [true, ["read_task", "read_shelf_tool"]],
  ])("make or change no tool in a Consultation (%s)", (consultation, offered) => {
    expect(
      offeredToPerson(
        "developer",
        authorityInEffect("developer", {}),
        ["read_task"],
        [
          { name: "read_shelf_tool", group: "lookAtTools" },
          { name: "change_shelf_tool", group: "makeAndChangeTools" },
          { name: "remove_shelf_tool", group: "switchOffAndRemoveTools" },
        ],
        { stageThread: false, consultation, setRows: {} },
      ),
    ).toEqual(offered);
  });
});

describe("the Installed apps in a Brief", () => {
  const prompts = defaultPromptTexts(CONVERSATIONS_PROMPT_TEMPLATES);
  const brief: Brief = { text: "## The Task\n\nExport the report.\n", tokens: 10 };

  it("names each app with what the person may do there, and says to read its Notes first", () => {
    const { text, tokens } = withInstalledApps(prompts, brief, [
      {
        id: "app-1",
        name: "Shop",
        projectName: "Web shop",
        serverName: "Attic",
        mark: "Production",
        mayDo: "Status: runs; Restart: waits for the user's approval",
      },
      {
        id: "app-2",
        name: "Shop test",
        projectName: "Web shop",
        serverName: "Cellar",
        mark: "Test",
        mayDo: "Status: runs",
      },
    ]);

    expect(tokens).toBeGreaterThan(brief.tokens);
    expect(text).toMatchInlineSnapshot(`
      "## The Task

      Export the report.

      ## The Installed apps

      The Projects' apps on the user's Servers that you may see. You reach them only through their Office tools, never with the shell:

      - Shop (id app-1), of the Project Web shop, on the Server Attic, Production. What you may do there: Status: runs; Restart: waits for the user's approval.
      - Shop test (id app-2), of the Project Web shop, on the Server Cellar, Test. What you may do there: Status: runs.

      Before you look for anything on an app or run anything there, read its Notes with read_installed_app, and its Project's docs. The Notes allow nothing: only the app's permissions do.
      No Notes, version or health are loaded here: read them with the Installed apps' tools when the work needs them."
    `);
  });

  it("is left out when there are none", () => {
    expect(withInstalledApps(prompts, brief, [])).toBe(brief);
  });
});
