import { describe, expect, it } from "vitest";
import { authorityInEffect, type AuthorityInEffect } from "../../people/index.js";
import { defaultPromptTexts } from "../../prompt-templates/index.js";
import type { Brief, BriefRoutine } from "../domain/brief.js";
import { CONVERSATIONS_PROMPT_TEMPLATES } from "../domain/conversations-prompt-templates.js";
import { aThread } from "../domain/thread.fixtures.js";
import type { BriefWork } from "../ports/brief-work.js";
import { BriefFilesSpaceRegistry } from "./brief-files-space-registry.js";
import { BriefInstalledAppRegistry } from "./brief-installed-app-registry.js";
import { BriefRoutineRegistry } from "./brief-routine-registry.js";
import { SessionPlaces } from "./session-places.js";
import { StageThreads } from "./stage-threads.js";

const PROMPTS = defaultPromptTexts(CONVERSATIONS_PROMPT_TEMPLATES);
const BRIEF: Brief = { text: "## The Task\n\nExport the report.", tokens: 10 };
const APP = {
  id: "app-1",
  name: "Shop",
  projectName: "Web shop",
  serverName: "Attic",
  mark: "Production",
  mayDo: "Status: runs",
};
const APP_LINE =
  "- Shop (id app-1), of the Project Web shop, on the Server Attic, Production. What you may do there: Status: runs.";

/** A registry Installed apps would fill with `apps`, and whom and what work it was asked for. */
function registryAsked(apps = [APP]) {
  const registry = new BriefInstalledAppRegistry();
  const asked: { roleKey: string; work: BriefWork | undefined }[] = [];
  registry.register({
    forPerson: (roleKey, work) => {
      asked.push({ roleKey, work });
      return Promise.resolve(apps);
    },
  });
  return { registry, asked };
}

/** `type` made with stand-ins for its dependencies, the Brief's registries last. */
function constructed<T>(type: abstract new (...args: never[]) => T, args: readonly unknown[]): T {
  return Reflect.construct(type, args) as T;
}

function sessionPlaces(registry: BriefInstalledAppRegistry) {
  const places = constructed(SessionPlaces, [
    ...Array.from({ length: 10 }, () => ({})),
    { textsOf: () => Promise.resolve(PROMPTS) },
    ...Array.from({ length: 4 }, () => ({})),
    undefined,
    registry,
  ]);
  return places as unknown as {
    briefWithInstalledApps(thread: unknown, brief: Brief, tools: readonly string[]): Promise<Brief>;
  };
}

describe("the Installed apps in a person's Brief", () => {
  const chat = aThread({
    roleKey: "developer",
    home: { kind: "chat", roleKey: "developer" },
  });

  it.each([
    ["a chat's, asking for no work", chat.home, undefined],
    ["a Task Thread's", { kind: "task", taskId: "task-1" }, { kind: "task", id: "task-1" }],
    [
      "an Initiative Thread's",
      { kind: "initiative", initiativeId: "initiative-1" },
      { kind: "initiative", id: "initiative-1" },
    ],
  ] as const)("are named in %s", async (_whose, home, work) => {
    const { registry, asked } = registryAsked();

    const brief = await sessionPlaces(registry).briefWithInstalledApps(
      aThread({ roleKey: "developer", home }),
      BRIEF,
      ["list_installed_apps"],
    );

    expect(asked).toEqual([{ roleKey: "developer", work }]);
    expect(brief.text).toContain(APP_LINE);
  });

  it("are left out where Look at apps is Never, which leaves list_installed_apps unoffered", async () => {
    const { registry, asked } = registryAsked();

    const brief = await sessionPlaces(registry).briefWithInstalledApps(chat, BRIEF, ["read_task"]);

    expect(brief).toBe(BRIEF);
    expect(asked).toEqual([]);
  });

  it.each([
    ["the person may see none", registryAsked([]).registry],
    ["Installed apps registered nothing", new BriefInstalledAppRegistry()],
  ])("are left out where %s", async (_why, registry) => {
    await expect(
      sessionPlaces(registry).briefWithInstalledApps(chat, BRIEF, ["list_installed_apps"]),
    ).resolves.toBe(BRIEF);
  });
});

function stageThreads(registry: BriefInstalledAppRegistry, routines = new BriefRoutineRegistry()) {
  const filesSpaces = new BriefFilesSpaceRegistry();
  filesSpaces.register({ forWork: () => Promise.resolve({ filesSpaces: [], workPlaces: [] }) });
  const threads = constructed(StageThreads, [
    ...Array.from({ length: 21 }, () => ({})),
    filesSpaces,
    registry,
    routines,
  ]);
  return threads as unknown as {
    withOtherModulesParts(
      prompts: typeof PROMPTS,
      brief: Brief,
      request: unknown,
      authority: AuthorityInEffect,
    ): Promise<Brief>;
  };
}

describe("the Installed apps in an Agent Stage's Brief", () => {
  const request = {
    home: { kind: "task", taskId: "task-1" },
    roleKey: "developer",
    session: { officeTools: ["list_files_spaces", "list_installed_apps"], profile: { edit: true } },
  };

  it("names the Task's apps right after the Files spaces", async () => {
    const { registry, asked } = registryAsked();

    const { text } = await stageThreads(registry).withOtherModulesParts(
      PROMPTS,
      BRIEF,
      request,
      authorityInEffect("developer", {}),
    );

    expect(asked).toEqual([{ roleKey: "developer", work: { kind: "task", id: "task-1" } }]);
    expect(text).toContain(APP_LINE);
    expect(text.match(/^## .*$/gm)).toEqual([
      "## The Task",
      "## The Files spaces",
      "## The Installed apps",
    ]);
  });

  it("leaves them out where the person's Look at apps is Never", async () => {
    const { registry, asked } = registryAsked();

    const { text } = await stageThreads(registry).withOtherModulesParts(
      PROMPTS,
      BRIEF,
      request,
      authorityInEffect("developer", { lookAtApps: { kind: "never" } }),
    );

    expect(text).not.toContain("## The Installed apps");
    expect(asked).toEqual([]);
  });

  it("leaves every other module's part out of an Experiment's Brief", async () => {
    const { registry, asked } = registryAsked();

    const brief = await stageThreads(registry).withOtherModulesParts(
      PROMPTS,
      BRIEF,
      { ...request, home: { kind: "experiment", experimentId: "experiment-1" } },
      authorityInEffect("developer", {}),
    );

    expect(brief).toBe(BRIEF);
    expect(asked).toEqual([]);
  });
});

describe("the Routine section of an Agent Stage's Brief", () => {
  const request = { home: { kind: "task", taskId: "task-1" }, roleKey: "developer" };
  const run: BriefRoutine = {
    title: "Review the changes",
    runNumber: 13,
    dueAt: new Date("2027-03-01T06:00:00Z"),
    dueTimes: 1,
    byHand: false,
    lastFinished: undefined,
    findings: [],
  };

  async function briefOn(routine: BriefRoutine | undefined): Promise<string> {
    const routines = new BriefRoutineRegistry();
    routines.register({ forTask: () => Promise.resolve(routine) });
    const { text } = await stageThreads(registryAsked().registry, routines).withOtherModulesParts(
      PROMPTS,
      BRIEF,
      request,
      authorityInEffect("developer", {}),
    );
    return text;
  }

  it("is left out for a Task of no Routine", async () => {
    expect(await briefOn(undefined)).not.toContain("## The Routine");
  });

  it("tells the first run to look at everything", async () => {
    const text = await briefOn(run);

    expect(text).toContain(
      'run 13 of the Routine "Review the changes", due 2027-03-01T06:00:00.000Z.',
    );
    expect(text).toContain("No earlier run has finished: look at everything.");
    expect(text).toContain("open_finding");
    expect(text).not.toContain("The last finished run");
    expect(text).not.toContain("catches up");
  });

  it("gives the last finished run, its commit and Handover note, and the earlier findings", async () => {
    const lastFinished = {
      number: 12,
      endedAt: new Date("2027-02-22T07:00:00Z"),
      lookFrom: new Date("2027-02-22T06:00:00Z"),
      result: "Findings",
      commit: { id: "abc123", inHistory: true },
      handoverNote: "Looked at all but the docs.",
    };
    const findings = [{ key: "sign-in test", title: "Flaky", taskId: "task-9", state: "Dropped" }];

    const text = await briefOn({ ...run, dueTimes: 3, lastFinished, findings });
    expect(text).toContain("It catches up on 3 due times");
    expect(text).toContain("Run 12, ended 2027-02-22T07:00:00.000Z: Findings.");
    expect(text).toContain("abc123..HEAD");
    expect(text).toContain("Looked at all but the docs.");
    expect(text).toContain('- sign-in test: "Flaky" (Task task-9), Dropped');

    const gone = { ...lastFinished, commit: { id: "abc123", inHistory: false } };
    const withoutCommit = await briefOn({ ...run, lastFinished: gone });
    expect(withoutCommit).toContain(
      "no longer in the base branch's history: look at what changed since 2027-02-22T06:00:00.000Z instead.",
    );
    expect(withoutCommit).not.toContain("..HEAD");
  });
});
