import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { currentOperatingSystem } from "../../../../platform/os/current-operating-system.js";
import { RefusedFolders } from "../../application/refused-folders.js";
import { FIRST_CLAUDE_CODE_ENGINE } from "../../domain/engines.js";
import type { PermissionProfile } from "../../domain/permission-profile.js";
import type { SessionOptions } from "../../ports/session-options.js";
import { sessionOfficeRules } from "./session-office-rules.js";
import { toolDecision } from "./tool-decision.js";

const SESSION_ID = "5d1c7e0a-8b2f-4c3d-9e4f-0a1b2c3d4e5f";
const operatingSystem = currentOperatingSystem();
const officeData = new OfficeDataDirectory(join(tmpdir(), "office"));
const WORKTREE = join(officeData.folder("worktrees"), "shop", "task");

/** Runs anything and edits, so only the Office rules refuse. */
const ANYTHING: PermissionProfile = {
  edit: true,
  run: { kind: "anything" },
  web: false,
  mcpTools: {},
};

/** A Task's session in its worktree, with the local-disk Files spaces' `roots`. */
function decide(roots: readonly string[], tool: string, input: unknown) {
  const refusedFolders = new RefusedFolders();
  refusedFolders.registerFilesSpaceRoots({ folders: () => roots });
  const options: SessionOptions = {
    deferredOfficeTools: [],
    folder: WORKTREE,
    environment: {},
    engine: FIRST_CLAUDE_CODE_ENGINE,
    model: "claude-haiku-5-5",
    effort: "low",
    skills: undefined,
    profile: ANYTHING,
    officeTools: [],
    mcpServers: [],
    languageServers: [],
    instructions: "",
    outputSchema: undefined,
  };
  const rules = sessionOfficeRules(
    operatingSystem,
    officeData,
    SESSION_ID,
    options,
    { readableFolders: [], environment: {} },
    refusedFolders,
  );
  return toolDecision(rules, {}, tool, input);
}

const FILES_SPACE_REFUSAL = "is a Files space's folder";

describe("a local-disk Files space's root folder, named in other ways", () => {
  it("is refused when given with a trailing slash", async () => {
    await expect(
      decide(["/srv/files/"], "Bash", { command: "cat /srv/files/reports/q3.md" }),
    ).resolves.toMatchObject({
      allowed: false,
      reason: expect.stringContaining(FILES_SPACE_REFUSAL),
    });
  });

  it("is refused by a relative path after a cd, and by a path with .. in it", async () => {
    for (const command of [
      "cd /srv && cat files/reports/q3.md",
      "cat /srv/other/../files/reports/q3.md",
    ]) {
      await expect(decide(["/srv/files"], "Bash", { command })).resolves.toMatchObject({
        allowed: false,
        reason: expect.stringContaining(FILES_SPACE_REFUSAL),
      });
    }
  });

  it("is refused through a Glob pattern naming it, with no folder given", async () => {
    await expect(
      decide(["/srv/files"], "Glob", { pattern: "/srv/files/**/*.md" }),
    ).resolves.toMatchObject({
      allowed: false,
      reason: expect.stringContaining(FILES_SPACE_REFUSAL),
    });
  });

  it("leaves a folder whose name only starts with the root's open", async () => {
    await expect(
      decide(["/srv/files"], "Bash", { command: "cat /srv/files-old/q3.md /srv/file" }),
    ).resolves.toEqual({ allowed: true });
  });
});
