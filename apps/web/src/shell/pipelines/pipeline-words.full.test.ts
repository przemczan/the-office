import type { ConditionGroup, Duty, Role, Stage } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { stageChanges, stageFieldChanges, stagesLine, whoWorks } from "./pipeline-words.ts";

const LOOK: Stage = { kind: "gate", key: "look", name: "Look", optional: false };
const PUBLISH: Stage = { kind: "publish", key: "publish", name: "Publish", optional: false };

describe("stagesLine", () => {
  it("joins the Stages' names in order", () => {
    expect(stagesLine({ stages: [LOOK, PUBLISH] })).toBe("Look → Publish");
  });

  it("leaves out the conflict chain's Stages, which run only after a conflict", () => {
    const conflict: ConditionGroup = {
      combine: "all",
      tests: [{ kind: "stage", stage: null, is: "conflict" }],
    };
    const implement: Stage = {
      kind: "agent",
      key: "implement",
      name: "Implement",
      optional: false,
      role: "developer",
      brief: "",
      session: "fresh",
      budget: 1000,
      place: { column: 0, row: 0 },
      routes: [{ to: "publish", condition: null, limit: null }],
    };
    const resolve: Stage = {
      ...implement,
      key: "office:resolve",
      name: "Resolve",
      place: { column: 1, row: 1 },
      routes: [{ to: "office:test-after-resolve", condition: null, limit: null }],
    };
    const testAfterResolve: Stage = {
      kind: "script",
      key: "office:test-after-resolve",
      name: "Test after Resolve",
      optional: false,
      command: "test",
      place: { column: 2, row: 1 },
      routes: [{ to: "publish", condition: null, limit: null }],
    };
    const publish: Stage = {
      ...PUBLISH,
      place: { column: 3, row: 0 },
      routes: [
        { to: "office:resolve", condition: conflict, limit: 3 },
        { to: null, condition: null, limit: null },
      ],
    };

    expect(stagesLine({ stages: [implement, resolve, testAfterResolve, publish] })).toBe(
      "Implement → Publish",
    );
  });

  const endedConflict = { kind: "stage", stage: null, is: "conflict" } as const;
  const endedFailed = { kind: "stage", stage: null, is: "failed" } as const;

  it.each<[string, ConditionGroup]>([
    ["Conflict or Failed", { combine: "any", tests: [endedConflict, endedFailed] }],
    ["Conflict alone", { combine: "all", tests: [endedConflict] }],
  ])("keeps the first Stage and those after it when Publish goes back to it on %s", (_, back) => {
    const review: Stage = {
      kind: "agent",
      key: "review",
      name: "Code review",
      optional: false,
      role: "reviewer",
      brief: "",
      session: "fresh",
      budget: 1000,
      routes: [{ to: "tests", condition: null, limit: null }],
    };
    const tests: Stage = {
      kind: "script",
      key: "tests",
      name: "Tests",
      optional: false,
      command: "test",
      routes: [{ to: "publish", condition: null, limit: null }],
    };
    const publish: Stage = {
      ...PUBLISH,
      routes: [
        { to: "review", condition: back, limit: 3 },
        { to: null, condition: null, limit: null },
      ],
    };

    expect(stagesLine({ stages: [review, tests, publish] })).toBe("Code review → Tests → Publish");
  });
});

describe("stageChanges", () => {
  it("names the Stages added, rewritten and removed, by key", () => {
    const lint: Stage = {
      kind: "script",
      key: "lint",
      name: "Lint",
      optional: false,
      command: "lint",
    };

    expect(stageChanges([LOOK, PUBLISH], [lint, { ...PUBLISH, optional: true }])).toEqual([
      { name: "Lint", change: "added" },
      { name: "Publish", change: "changed" },
      { name: "Look", change: "removed" },
    ]);
  });

  it("finds nothing changed in Stages alike, whatever order their fields came in", () => {
    const reordered = { optional: false, name: "Look", key: "look", kind: "gate" } as const;

    expect(stageChanges([LOOK], [reordered])).toEqual([]);
  });
});

describe("stageFieldChanges", () => {
  const roles = [
    { key: "developer", card: { name: "Jim" } },
    { key: "reviewer", card: { name: "Dwight" } },
  ] as Role[];
  const implement: Stage = {
    kind: "agent",
    key: "implement",
    name: "Implement",
    role: "developer",
    brief: "Implement the Plan.",
    session: "fresh",
    budget: 100_000,
    optional: false,
  };

  it("names each field the change rewrites, in the editor's words and order", () => {
    const proposed: Stage = {
      ...implement,
      role: "reviewer",
      budget: 150_000,
      effort: "high",
      permissions: { web: false, run: "read-only-git" },
    };

    expect(stageFieldChanges(implement, proposed, roles)).toEqual([
      { label: "Who works it", from: "Jim", to: "Dwight" },
      { label: "Budget", from: "100k tokens", to: "150k tokens" },
      { label: "Effort", from: "Person's effort", to: "High" },
      { label: "Permissions", from: "The Role card's", to: "Runs read-only git only; No web" },
    ]);
  });

  it("names each MCP tool with its setting, so a change of one tool alone shows", () => {
    const titled = [{ key: "devops", card: { name: "Nina", title: "Devops" } }] as Role[];
    const allowed: Stage = {
      ...implement,
      permissions: { mcpTools: { "github/create_issue": { kind: "allowed" } } },
    };
    const consulting: Stage = {
      ...implement,
      permissions: { mcpTools: { "github/create_issue": { kind: "consult", role: "devops" } } },
    };

    expect(stageFieldChanges(allowed, consulting, titled)).toEqual([
      {
        label: "Permissions",
        from: "github/create_issue: Allowed",
        to: "github/create_issue: Consult Devops",
      },
    ]);
  });

  it("names the Project commands a Stage keeps", () => {
    const narrowed: Stage = {
      ...implement,
      permissions: { run: "project-commands", commands: ["test", "lint"] },
    };

    expect(stageFieldChanges(implement, narrowed, [])).toEqual([
      {
        label: "Permissions",
        from: "The Role card's",
        to: "Runs the Project's commands and read-only git; Project commands: test, lint",
      },
    ]);
  });

  it("reads a field the Stage's kind lacks as None", () => {
    expect(stageFieldChanges(PUBLISH, { ...PUBLISH, publishTarget: "branch-only" }, [])).toEqual([
      {
        label: "Publishes",
        from: "By the Project's publishing mode",
        to: "Push the branch only (proof of concept)",
      },
    ]);
    expect(stageFieldChanges(LOOK, { ...implement, name: "Look" }, roles)).toContainEqual({
      label: "Brief",
      from: "None",
      to: "Implement the Plan.",
    });
  });

  it("reads Merge the base first as On or Off, left out reading Off", () => {
    expect(stageFieldChanges(implement, { ...implement, mergeBaseFirst: true }, [])).toEqual([
      { label: "Merge the base first", from: "Off", to: "On" },
    ]);
    expect(stageFieldChanges(implement, { ...implement, mergeBaseFirst: false }, [])).toEqual([]);
  });

  it("finds nothing changed in a Stage alike", () => {
    expect(stageFieldChanges(implement, { ...implement }, roles)).toEqual([]);
  });
});

describe("whoWorks", () => {
  const roles = [{ key: "developer", card: { name: "Jim" } }] as Role[];
  const implementing: Stage = {
    kind: "agent",
    key: "implement",
    name: "Implement",
    duty: "implements",
    brief: "",
    session: "fresh",
    budget: 100_000,
    optional: false,
  };
  const held = [
    { key: "implements", holder: { roleKey: "developer", name: "Ada", title: "Developer" } },
  ] as Duty[];

  it("names a duty with its holder, or that nobody holds it yet", () => {
    expect(whoWorks(implementing, roles, undefined, held)).toBe("Implements · Ada");
    expect(whoWorks(implementing, roles)).toBe("Implements · nobody yet");
    expect(
      whoWorks(implementing, roles, undefined, [{ key: "implements", holder: null }] as Duty[]),
    ).toBe("Implements · nobody yet");
  });

  it("says what a Publish Stage does, by its target", () => {
    expect(whoWorks(PUBLISH, roles)).toBe("publishes by the Project's mode");
    expect(whoWorks({ ...PUBLISH, publishTarget: "branch-only" }, roles)).toBe(
      "pushes the branch only",
    );
  });

  it("names the Role's person for a Stage naming a Role", () => {
    expect(whoWorks({ ...implementing, duty: undefined, role: "developer" }, roles)).toBe("Jim");
  });

  it("reads a move from a Role to a duty as a change of who works it", () => {
    const byJim: Stage = { ...implementing, duty: undefined, role: "developer" };
    expect(stageFieldChanges(byJim, implementing, roles, held)).toEqual([
      { label: "Who works it", from: "Jim", to: "Implements · Ada" },
    ]);
  });
});
