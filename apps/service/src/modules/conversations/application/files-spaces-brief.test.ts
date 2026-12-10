import { describe, expect, it } from "vitest";
import { defaultPromptTexts } from "../../prompt-templates/index.js";
import { authorityInEffect, type AuthorityInEffect } from "../../people/index.js";
import type { Brief } from "../domain/brief.js";
import { CONVERSATIONS_PROMPT_TEMPLATES } from "../domain/conversations-prompt-templates.js";
import { aThread } from "../domain/thread.fixtures.js";
import type { BriefWork } from "../ports/brief-files-spaces.js";
import { BriefFilesSpaceRegistry } from "./brief-files-space-registry.js";
import { SessionPlaces } from "./session-places.js";
import { StageThreads } from "./stage-threads.js";

const PROMPTS = defaultPromptTexts(CONVERSATIONS_PROMPT_TEMPLATES);
const BRIEF: Brief = { text: "## The Task\n\nExport the report.", tokens: 10 };
const NEVER = { kind: "never" } as const;

/** A registry Files would fill: one Files space, and the work's one place when there is work. */
function registryAsked(): { registry: BriefFilesSpaceRegistry; asked: (BriefWork | undefined)[] } {
  const registry = new BriefFilesSpaceRegistry();
  const asked: (BriefWork | undefined)[] = [];
  registry.register({
    forWork: (work) => {
      asked.push(work);
      return Promise.resolve({
        filesSpaces: [{ name: "Team files", unreachable: false }],
        workPlaces: work ? [{ filesSpaceName: "Team files", path: "/projects/reports" }] : [],
      });
    },
  });
  return { registry, asked };
}

/** `type` made with stand-ins for its dependencies, the Files spaces registry last. */
function constructed<T>(type: abstract new (...args: never[]) => T, args: readonly unknown[]): T {
  return Reflect.construct(type, args) as T;
}

function sessionPlaces(registry: BriefFilesSpaceRegistry | undefined) {
  const places = constructed(SessionPlaces, [
    ...Array.from({ length: 10 }, () => ({})),
    { textsOf: () => Promise.resolve(PROMPTS) },
    ...Array.from({ length: 4 }, () => ({})),
    registry,
  ]);
  return places as unknown as {
    briefWithFilesSpaces(thread: unknown, brief: Brief, tools: readonly string[]): Promise<Brief>;
  };
}

describe("the Files spaces in a person's Brief", () => {
  it("names a chat's Files spaces, asking for no work, and says it has no work's places", async () => {
    const { registry, asked } = registryAsked();

    const brief = await sessionPlaces(registry).briefWithFilesSpaces(
      aThread({ home: { kind: "chat", roleKey: "developer" } }),
      BRIEF,
      ["list_files_spaces"],
    );

    expect(asked).toEqual([undefined]);
    expect(brief.text).toContain("- Team files");
    expect(brief.text).toContain("This Thread is on no Task or Initiative");
  });

  it("names a Task Thread's places, and no copy where it has no copy_to_worktree", async () => {
    const { registry, asked } = registryAsked();

    const brief = await sessionPlaces(registry).briefWithFilesSpaces(
      aThread({ home: { kind: "task", taskId: "task-1" } }),
      BRIEF,
      ["list_files_spaces", "save_to_files_space"],
    );

    expect(asked).toEqual([{ kind: "task", id: "task-1" }]);
    expect(brief.text).toContain("- Team files: /projects/reports");
    expect(brief.text).not.toContain("copy_to_worktree");
  });

  it("is left out where Read files is Never, which leaves list_files_spaces unoffered", async () => {
    const { registry, asked } = registryAsked();

    const brief = await sessionPlaces(registry).briefWithFilesSpaces(
      aThread({ home: { kind: "task", taskId: "task-1" } }),
      BRIEF,
      ["read_task"],
    );

    expect(brief).toBe(BRIEF);
    expect(asked).toEqual([]);
  });

  it("is left out where Files registered nothing", async () => {
    await expect(
      sessionPlaces(new BriefFilesSpaceRegistry()).briefWithFilesSpaces(
        aThread({ home: { kind: "chat", roleKey: "developer" } }),
        BRIEF,
        ["list_files_spaces"],
      ),
    ).resolves.toBe(BRIEF);
  });
});

function stageThreads(registry: BriefFilesSpaceRegistry) {
  const threads = constructed(StageThreads, [...Array.from({ length: 21 }, () => ({})), registry]);
  return threads as unknown as {
    withFilesSpaces(
      prompts: typeof PROMPTS,
      brief: Brief,
      request: unknown,
      authority: AuthorityInEffect,
    ): Promise<Brief>;
  };
}
const session = (edit: boolean) => ({
  officeTools: ["read_task", "list_files_spaces", "copy_to_worktree", "save_to_files_space"],
  profile: { edit },
});

describe("the Files spaces in an Agent Stage's Brief", () => {
  it("names the Task's places and says a copy is committed only when the work means to, where the Stage edits", async () => {
    const { registry, asked } = registryAsked();

    const brief = await stageThreads(registry).withFilesSpaces(
      PROMPTS,
      BRIEF,
      { taskId: "task-1", session: session(true) },
      authorityInEffect("developer", {}),
    );

    expect(asked).toEqual([{ kind: "task", id: "task-1" }]);
    expect(brief.text).toContain("- Team files: /projects/reports");
    expect(brief.text).toContain("commit it only when the work means to");
  });

  it("says nothing of a copy where the Stage's profile doesn't edit", async () => {
    const { registry } = registryAsked();

    const brief = await stageThreads(registry).withFilesSpaces(
      PROMPTS,
      BRIEF,
      { taskId: "task-1", session: session(false) },
      authorityInEffect("developer", {}),
    );

    expect(brief.text).not.toContain("copy_to_worktree");
  });

  it("is left out where the person's Read files is Never", async () => {
    const { registry, asked } = registryAsked();

    const brief = await stageThreads(registry).withFilesSpaces(
      PROMPTS,
      BRIEF,
      { taskId: "task-1", session: session(true) },
      authorityInEffect("developer", { readFiles: NEVER }),
    );

    expect(brief).toBe(BRIEF);
    expect(asked).toEqual([]);
  });
});
