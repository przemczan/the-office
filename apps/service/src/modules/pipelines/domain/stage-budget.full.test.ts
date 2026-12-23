import { describe, expect, it } from "vitest";
import type { AgentStage } from "./stage.js";
import {
  budgetOutcome,
  budgetReached,
  stageBudget,
  stageTokensUsed,
  tokensWords,
  type ConsultationTokens,
} from "./stage-budget.js";
import { aStageRun } from "./stage-run.fixtures.js";
import type { StageRun, StageRunDecision, StageTokens } from "./stage-run.js";

const implement: AgentStage = {
  kind: "agent",
  key: "implement",
  name: "Implement",
  optional: false,
  role: "developer",
  brief: "Build it.",
  session: "fresh",
  budget: 250_000,
};

const raised = (tokens: number): StageRunDecision => ({
  id: "decision-1",
  kind: "budget",
  options: [],
  answer: { kind: "raise-budget", tokens },
});

/** 1k of each kind an engine reports but `input`, cache reads among them, which never count. */
const tokens = (input: number): StageTokens => ({
  input: input - 2_000,
  output: 1_000,
  cacheCreation: 1_000,
  cacheRead: 9_000_000,
});

/** The Task's `number`th run, started at that minute, of `stageKey` in `threadId`. */
function aRun(number: number, stageKey: string, fields: Partial<StageRun> = {}): StageRun {
  return aStageRun({
    number,
    stageKey,
    threadId: `thread-${number}`,
    startedAt: minute(number),
    ...fields,
  });
}

const minute = (number: number): Date => new Date(number * 60_000);

function aConsultation(fields: Partial<ConsultationTokens>): ConsultationTokens {
  return {
    tokens: 5_000,
    decisionId: "asked",
    startedAt: minute(1.5),
    askingThreadId: "thread-1",
    ...fields,
  };
}

const startedOver = {
  number: 1,
  byUser: { userId: "ann", name: "Ann" },
  at: minute(2).toISOString(),
  resetTo: undefined,
  keptRef: undefined,
};

const agentAsked: StageRunDecision = {
  id: "asked",
  kind: "agent",
  question: "Which?",
  options: [],
  answer: undefined,
};

describe("stageTokensUsed", () => {
  it("adds up the Stage's runs without cache reads, and no other Stage's, also in one Thread", () => {
    const threadId = "shared";
    const runs = [
      aRun(1, "implement", { threadId, tokens: tokens(100_000) }),
      aRun(2, "review", { threadId, tokens: tokens(30_000) }),
      aRun(3, "implement", { threadId, tokens: tokens(20_000) }),
    ];

    expect(stageTokensUsed("implement", runs, [])).toBe(120_000);
    expect(stageTokensUsed("review", runs, [])).toBe(30_000);
  });

  it("gives a Consultation to the run that keeps its Decision", () => {
    const runs = [aRun(1, "implement"), aRun(2, "check", { decisions: [agentAsked] })];

    expect(stageTokensUsed("implement", runs, [aConsultation({})])).toBe(0);
    expect(stageTokensUsed("check", runs, [aConsultation({})])).toBe(5_000);
  });

  it("gives one no run keeps yet to the latest run in the asking Thread that started before it", () => {
    const threadId = "shared";
    const runs = [
      aRun(1, "implement", { threadId }),
      aRun(2, "review", { threadId }),
      aRun(3, "implement", { threadId }),
    ];
    const consultations = [aConsultation({ askingThreadId: threadId, startedAt: minute(2.5) })];

    expect(stageTokensUsed("review", runs, consultations)).toBe(5_000);
    expect(stageTokensUsed("implement", runs, consultations)).toBe(0);
  });

  it("counts one asked from a person's Thread to no Stage", () => {
    const consultations = [aConsultation({ askingThreadId: "planning" })];

    expect(stageTokensUsed("implement", [aRun(1, "implement")], consultations)).toBe(0);
  });
});

describe("stageBudget", () => {
  it("adds every raise the user gave the Stage, and none given another", () => {
    const runs = [
      aStageRun({ decisions: [raised(250_000)] }),
      aStageRun({ number: 2, stageKey: "review", decisions: [raised(40_000)] }),
    ];

    expect(stageBudget(implement, runs)).toBe(500_000);
    expect(stageBudget(implement, [])).toBe(250_000);
  });
});

/** A Plan run over any budget here, then an Implement run that used `input`. */
const runsUsing = (input: number): readonly StageRun[] => [
  aRun(1, "plan", { tokens: tokens(900_000) }),
  aRun(2, "implement", { tokens: tokens(input) }),
];

describe("budgetReached", () => {
  it("is reached once the Stage's own tokens come to its budget, whatever others used", () => {
    expect(budgetReached(implement, runsUsing(249_999), [])).toBeUndefined();
    expect(budgetReached(implement, runsUsing(250_000), [])).toEqual({
      used: 250_000,
      budget: 250_000,
    });
  });

  it("counts no tokens, Consultation or raise from before the latest Start over", () => {
    const threadId = "shared";
    const runs = [
      aRun(1, "implement", {
        threadId,
        tokens: tokens(400_000),
        decisions: [raised(400_000)],
        startedOver,
      }),
      aRun(3, "implement", { threadId, tokens: tokens(245_000) }),
    ];
    const before = aConsultation({ askingThreadId: threadId });
    const since = aConsultation({ askingThreadId: threadId, startedAt: minute(3.5) });

    expect(budgetReached(implement, runs, [before])).toBeUndefined();
    expect(budgetReached(implement, runs, [before, since])).toEqual({
      used: 250_000,
      budget: 250_000,
    });
  });

  it("ends the run failed with the reason, in the web's token words", () => {
    expect(budgetOutcome("Implement", { used: 261_400, budget: 250_000 })).toEqual({
      status: "failed",
      error:
        '"Implement" reached its budget: it has used 261k tokens of 250k. The Office stopped before the next engine call.',
      budgetReached: { used: 261_400, budget: 250_000 },
    });
    expect(tokensWords(1_500)).toBe("1.5k");
  });
});
