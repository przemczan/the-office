import { describe, expect, it } from "vitest";
import {
  changedSetup,
  checkFieldKey,
  errorsOf,
  experimentDraftOf,
  FINAL_CHECK_TIME_LIMIT,
  inProject,
  newCheck,
  newExperimentDraft,
  readDraft,
  sameFinalCheck,
  type ExperimentDraft,
  type FieldErrors,
  type ReadDraft,
} from "./experiment-draft.ts";
import { aFinalCheck, anExperiment, aProjectWithCommands } from "./experiment.fixtures.ts";

function read(draft: ExperimentDraft): ReadDraft {
  const answer = readDraft(draft);
  if ("errors" in answer) throw new Error(JSON.stringify(answer.errors));
  return answer.read;
}

function errors(fields: Partial<ExperimentDraft>): FieldErrors {
  const answer = readDraft({ ...newExperimentDraft("billing", null), ...fields });
  return "errors" in answer ? answer.errors : {};
}

describe("reading the draft", () => {
  it("reads a new one as the defaults", () => {
    expect(read(newExperimentDraft("billing", "developer"))).toEqual({
      setup: expect.objectContaining({
        scoreLabel: "score",
        better: "lower",
        runsPerTry: 1,
        timeLimitMinutes: 30,
        smallestImprovement: 1,
        tries: 20,
        tokens: null,
        endAfterNothingBetter: 10,
        roleKey: "developer",
      }),
      finalCheck: null,
    });
  });

  it("reads blank tries and tokens as no limit, leaving an empty budget for the service to refuse", () => {
    const { setup } = read({ ...newExperimentDraft("billing", null), tries: " ", tokens: "" });
    expect(setup).toMatchObject({ tries: null, tokens: null });
  });

  it.each([
    ["3,000 000", 3_000_000],
    ["50,000", 50_000],
    ["1 500 000", 1_500_000],
  ])("reads thousands set apart, as in %s", (tokens, value) => {
    expect(read({ ...newExperimentDraft("billing", null), tokens }).setup.tokens).toBe(value);
  });

  it.each([
    ["1,5", 1.5],
    ["0,5", 0.5],
    ["0,125", 0.125],
    ["2.25", 2.25],
  ])("reads how much worse a check may get, written %s, as %d", (mayGetWorseBy, value) => {
    const check = {
      ...newCheck(),
      kind: "must-not-get-worse",
      label: "MB",
      mayGetWorseBy,
    } as const;
    const { setup } = read({ ...newExperimentDraft("billing", null), checks: [check] });
    expect(setup.checks).toMatchObject([{ mayGetWorseBy: value }]);
  });

  it.each(["1,5,6", "1,500", "1,500,5", "1.234,5", "1,,5", "1 5", ",5", "5,"])(
    "refuses %s as a percentage",
    (smallestImprovement) => {
      expect(errors({ smallestImprovement })).toEqual({
        smallestImprovement: "The smallest improvement must be a number from 0 to 100.",
      });
    },
  );

  it("reads no end after nothing better while that is switched off", () => {
    const draft = { ...newExperimentDraft("billing", null), endAfterNothingBetter: "none" };
    expect(read({ ...draft, endsAfterNothingBetter: false }).setup.endAfterNothingBetter).toBe(
      null,
    );
  });

  it.each([
    ["runsPerTry", "0", "Runs per try must be a whole number from 1 to 20."],
    ["runsPerTry", "1.5", "Runs per try must be a whole number from 1 to 20."],
    ["runsPerTry", "1,5", "Runs per try must be a whole number from 1 to 20."],
    ["tries", "501", "Tries must be a whole number from 1 to 500."],
    ["tokens", "49999", "Tokens must be a whole number, at least 50,000."],
    ["timeLimitMinutes", "241", "The minutes of a run must be a whole number from 1 to 240."],
    ["smallestImprovement", "-1", "The smallest improvement must be a number from 0 to 100."],
  ] as const)("refuses %s of %s", (field, text, reason) => {
    expect(errors({ [field]: text })).toEqual({ [field]: reason });
  });

  it("names every field it can't read at once", () => {
    const check = newCheck();
    expect(
      errors({
        projectId: "",
        tries: "many",
        checks: [check],
        finalCheck: {
          ...experimentDraftOf(anExperiment(1), aFinalCheck()).finalCheck,
          timeLimitMinutes: "",
        },
      }),
    ).toEqual({
      projectId: "Choose a Project.",
      tries: "Tries must be a whole number from 1 to 500.",
      [checkFieldKey(check.id, "command")]: "Choose a command.",
      [FINAL_CHECK_TIME_LIMIT]: "The minutes of a run must be a whole number from 1 to 240.",
    });
  });
});

describe("what changed", () => {
  const checks = [
    { kind: "must-pass", command: "test" },
    {
      kind: "must-not-get-worse",
      command: null,
      label: "Coverage",
      better: "higher",
      mayGetWorseBy: 2,
    },
  ] as const;
  const opened = experimentDraftOf(anExperiment(1, { checks: [...checks] }), aFinalCheck());

  it("is nothing for a draft left as it opened", () => {
    expect(read(opened).setup.checks).toEqual(checks);
    expect(changedSetup(opened, read(opened).setup)).toEqual({});
    expect(sameFinalCheck(opened, read(opened).finalCheck)).toBe(true);
  });

  it("is only the fields changed", () => {
    const { setup } = read({ ...opened, title: "Faster still", tries: "30" });
    expect(changedSetup(opened, setup)).toEqual({ title: "Faster still", tries: 30 });
  });

  it("tells a final check written otherwise, or switched off", () => {
    expect(sameFinalCheck(opened, aFinalCheck({ commandLine: "node other.ts" }))).toBe(false);
    expect(sameFinalCheck(opened, null)).toBe(false);
  });
});

it("takes out the commands another Project hasn't", () => {
  const draft = experimentDraftOf(
    anExperiment(1, {
      scoreCommand: "bench",
      commandsBefore: ["build", "test"],
      checks: [
        { kind: "must-pass", command: "bench" },
        { kind: "must-pass", command: "test" },
      ],
    }),
    null,
  );
  expect(inProject(draft, aProjectWithCommands("search", "Search", ["test"]))).toMatchObject({
    projectId: "search",
    scoreCommand: null,
    commandsBefore: ["test"],
    checks: [{ command: "" }, { command: "test" }],
  });
});

it("puts several reasons for one field together", () => {
  expect(
    errorsOf([
      { field: "checks", reason: "One." },
      { field: "tries", reason: "Empty." },
      { field: "checks", reason: "Two." },
    ]),
  ).toEqual({ checks: "One. Two.", tries: "Empty." });
});
