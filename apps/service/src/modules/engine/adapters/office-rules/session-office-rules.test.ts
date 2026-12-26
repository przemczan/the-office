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
const BASES = officeData.folder("bases");
const INITIATIVE_BASES = join(officeData.folder("initiative-bases"), "sync");

/** As a chat's: it only reads. */
const READ_ONLY: PermissionProfile = {
  edit: false,
  run: { kind: "read-only-git" },
  web: false,
  mcpTools: {},
};

/** A session on an Initiative's Thread, working in the base checkouts, reading `readableFolders`. */
function decide(
  profile: PermissionProfile,
  readableFolders: readonly string[] | undefined,
  tool: string,
  input: unknown,
  {
    refusedFolders,
    workstation,
  }: { readonly refusedFolders?: RefusedFolders; readonly workstation?: boolean } = {},
) {
  const options: SessionOptions = {
    deferredOfficeTools: [],
    folder: BASES,
    ...(readableFolders !== undefined && { readableFolders }),
    environment: {},
    engine: FIRST_CLAUDE_CODE_ENGINE,
    model: "claude-haiku-5-5",
    effort: "low",
    skills: undefined,
    profile,
    ...(workstation !== undefined && { workstation }),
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

describe("a session's readable folders", () => {
  const onTheBranch = join(INITIATIVE_BASES, "admin-panel", "README.md");

  it("lets the session read inside them, as inside its own folder", async () => {
    await expect(
      decide(READ_ONLY, [INITIATIVE_BASES], "Read", { file_path: onTheBranch }),
    ).resolves.toEqual({ allowed: true });
    await expect(
      decide(READ_ONLY, [INITIATIVE_BASES], "Read", {
        file_path: join(BASES, "admin-panel", "README.md"),
      }),
    ).resolves.toEqual({ allowed: true });
  });

  it("refuses reads outside them and its own folder, and inside them when it isn't given them", async () => {
    const elsewhere = join(officeData.folder("initiative-bases"), "other", "admin-panel", "a.ts");

    await expect(
      decide(READ_ONLY, [INITIATIVE_BASES], "Read", { file_path: elsewhere }),
    ).resolves.toMatchObject({ allowed: false });
    await expect(
      decide(READ_ONLY, [INITIATIVE_BASES], "Read", {
        file_path: join(officeData.folder("worktrees"), "task-1", "a.ts"),
      }),
    ).resolves.toMatchObject({ allowed: false });
    await expect(
      decide(READ_ONLY, undefined, "Read", { file_path: onTheBranch }),
    ).resolves.toMatchObject({ allowed: false });
  });

  it("refuses edits inside them, even under a profile that edits", async () => {
    for (const profile of [READ_ONLY, { ...READ_ONLY, edit: true }]) {
      await expect(
        decide(profile, [INITIATIVE_BASES], "Edit", {
          file_path: onTheBranch,
          old_string: "a",
          new_string: "b",
        }),
      ).resolves.toMatchObject({ allowed: false });
      await expect(
        decide(profile, [INITIATIVE_BASES], "Write", { file_path: onTheBranch, content: "b" }),
      ).resolves.toMatchObject({ allowed: false });
    }
  });
});

/** Runs anything and edits, so only the Office rules refuse. */
const ANYTHING: PermissionProfile = {
  edit: true,
  run: { kind: "anything" },
  web: false,
  mcpTools: {},
};

/** The local-disk Files spaces' roots, as Files gives them. */
function filesSpaceRootsOf(...roots: string[]): RefusedFolders {
  const refusedFolders = new RefusedFolders();
  refusedFolders.registerFilesSpaceRoots({ folders: () => roots });
  return refusedFolders;
}

describe("a folder kept from every Agent", () => {
  const KEPT = "/srv/kept-back";
  const calls: readonly (readonly [string, unknown])[] = [
    ["Read", { file_path: `${KEPT}/cases.json` }],
    ["Grep", { pattern: "total", path: KEPT }],
    ["Bash", { command: `cat ${KEPT}/cases.json` }],
    ["Bash", { command: "cd /srv && cat kept-back/cases.json" }],
  ];

  it.each([false, true])(
    "is refused to the file tools and the shell, reaching the workstation: %s",
    async (workstation) => {
      const refusedFolders = new RefusedFolders();
      refusedFolders.registerSecretFolders({ folders: () => [KEPT] });
      for (const [tool, input] of calls) {
        expect(
          await decide(ANYTHING, undefined, tool, input, { refusedFolders, workstation }),
        ).toMatchObject({ allowed: false, reason: expect.stringContaining(`${KEPT} holds`) });
      }
    },
  );
});

describe("a local-disk Files space's root folder", () => {
  const ROOT = "/srv/files";
  const BELOW = "/srv/files/reports/q3.md";
  const calls: readonly (readonly [string, unknown])[] = [
    ["Read", { file_path: BELOW }],
    ["Glob", { pattern: "**/*.md", path: ROOT }],
    ["Grep", { pattern: "total", path: BELOW }],
    ["Edit", { file_path: BELOW, old_string: "a", new_string: "b" }],
    ["Write", { file_path: `${ROOT}/new.md`, content: "b" }],
    ["Bash", { command: `cat ${BELOW}` }],
    ["Bash", { command: `ls ${ROOT}` }],
  ];

  it("is refused, and all below it, to the file tools and the shell, naming the Files space", async () => {
    const refusedFolders = filesSpaceRootsOf(ROOT);
    const refusals = await Promise.all(
      calls.map(async ([tool, input]) => {
        const decision = await decide(ANYTHING, undefined, tool, input, { refusedFolders });
        return decision.allowed ? `${tool}: allowed` : `${tool}: ${decision.reason}`;
      }),
    );

    expect(refusals).toEqual(
      calls.map(([tool]) =>
        expect.stringContaining(
          `${tool}: Refused by The Office: ${ROOT} is a Files space's folder`,
        ),
      ),
    );
  });

  it("is refused once saved, after the session's rules were made", async () => {
    const refusedFolders = new RefusedFolders();
    const roots: string[] = [];
    refusedFolders.registerFilesSpaceRoots({ folders: () => roots });
    const options: SessionOptions = {
      deferredOfficeTools: [],
      folder: BASES,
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
    const command = { command: `cat ${BELOW}` };

    await expect(toolDecision(rules, {}, "Bash", command)).resolves.toEqual({ allowed: true });
    roots.push(ROOT);
    await expect(toolDecision(rules, {}, "Bash", command)).resolves.toMatchObject({
      allowed: false,
    });
  });

  it("is not refused to a session reaching the workstation", async () => {
    const refusedFolders = filesSpaceRootsOf(ROOT);
    const decisions = await Promise.all(
      calls.map(([tool, input]) =>
        decide(ANYTHING, undefined, tool, input, { refusedFolders, workstation: true }),
      ),
    );

    expect(decisions).toEqual(calls.map(() => ({ allowed: true })));
  });

  it("leaves the session's own folders open, inside a root too", async () => {
    const refusedFolders = filesSpaceRootsOf(BASES);

    await expect(
      decide(
        ANYTHING,
        undefined,
        "Read",
        { file_path: join(BASES, "README.md") },
        { refusedFolders },
      ),
    ).resolves.toEqual({ allowed: true });
  });

  it("refuses nothing more when no source is registered", async () => {
    await expect(
      decide(
        ANYTHING,
        undefined,
        "Bash",
        { command: `cat ${BELOW}` },
        {
          refusedFolders: new RefusedFolders(),
        },
      ),
    ).resolves.toEqual({ allowed: true });
  });
});

describe("the Server keys", () => {
  it.each([false, true])(
    "are refused to a session, the workstation's included (%s)",
    async (workstation) => {
      const key = join(officeData.folder("server-keys"), "an-installed-app");

      const read = await decide(READ_ONLY, undefined, "Read", { file_path: key }, { workstation });

      expect(read).toMatchObject({ allowed: false });
    },
  );
});
