import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { currentOperatingSystem } from "../../../../platform/os/current-operating-system.js";
import { FIRST_CLAUDE_CODE_ENGINE } from "../../domain/engines.js";
import { toolDecision } from "../office-rules/tool-decision.js";
import { claudeCodeOfficeRules } from "./session-office-rules.js";

const SESSION_ID = "0b0e6a47-3f9e-4f8e-9a51-2a3c4d5e6f70";
const OTHER_SESSION_ID = "5d1c7e0a-8b2f-4c3d-9e4f-0a1b2c3d4e5f";

// Inside the home folder the secrets are also told by their names from there.
describe.each([
  ["outside the home folder", join(tmpdir(), "office")],
  ["inside the home folder", join(homedir(), ".local", "share", "the-office")],
])("a session's saved tool results, with the Office data %s", (_, dataFolder) => {
  const officeData = new OfficeDataDirectory(dataFolder);
  const worktree = join(officeData.folder("worktrees"), "shop", "task-1");
  const engines = officeData.folder("engines");
  const configFolder = join(engines, FIRST_CLAUDE_CODE_ENGINE.id);
  const project = join(configFolder, "projects", worktree.replaceAll(/[^a-zA-Z0-9]/g, "-"));
  const toolResults = join(project, SESSION_ID, "tool-results");
  const saved = join(toolResults, "toolu_1.txt");
  const rules = claudeCodeOfficeRules(
    currentOperatingSystem(),
    officeData,
    { sessionId: SESSION_ID, configFolder },
    {
      deferredOfficeTools: [],
      folder: worktree,
      environment: {},
      engine: FIRST_CLAUDE_CODE_ENGINE,
      model: "claude-haiku-5-5",
      effort: "low",
      skills: undefined,
      profile: { edit: true, run: { kind: "anything" }, web: false, mcpTools: {} },
      officeTools: [],
      mcpServers: [],
      languageServers: [],
      instructions: "",
      outputSchema: undefined,
    },
    undefined,
  );
  const decide = (tool: string, input: unknown) => toolDecision(rules, {}, tool, input);

  it.each([
    ["Read", { file_path: saved }],
    ["Grep", { pattern: "error", path: toolResults }],
    ["Bash", { command: `sed -n 1,20p ${saved} | cut -c1-200` }],
    ["Bash", { command: `cd ${toolResults} && cat toolu_1.txt` }],
    ["Bash", { command: `cat "$CLAUDE_CONFIG_DIR${saved.slice(configFolder.length)}"` }],
  ])("are read with %s %o", async (tool, input) => {
    await expect(decide(tool, input)).resolves.toEqual({ allowed: true });
  });

  it.each([
    ["Edit", { file_path: saved, old_string: "a", new_string: "b" }],
    ["Write", { file_path: saved, content: "b" }],
    ["Bash", { command: `echo b > ${saved}` }],
  ])("are never written with %s %o", async (tool, input) => {
    await expect(decide(tool, input)).resolves.toMatchObject({ allowed: false });
  });

  it.each([
    ["another session's", join(project, OTHER_SESSION_ID, "tool-results", "toolu_1.txt")],
    ["the session's transcript", join(project, `${SESSION_ID}.jsonl`)],
    ["the session's folder", join(project, SESSION_ID)],
    ["a folder beside them", join(project, SESSION_ID, "subagents", "agent-1.jsonl")],
    ["the account's credentials", join(configFolder, ".credentials.json")],
    ["a path out of them", `${toolResults}/../../../../.credentials.json`],
    ["the engines' folder", engines],
  ])("open nothing else: %s", async (__, path) => {
    await expect(decide("Read", { file_path: path })).resolves.toMatchObject({ allowed: false });
    await expect(decide("Bash", { command: `cat ${path}` })).resolves.toMatchObject({
      allowed: false,
    });
  });
});
