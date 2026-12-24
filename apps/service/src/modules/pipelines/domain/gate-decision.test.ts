import { describe, expect, it } from "vitest";
import { definitionOfDoneStandingsIn } from "./definition-of-done-reports.js";
import { gateActionOfAnswer } from "./gate.js";
import { autoModeGateDecision, lastAgentStageBefore } from "./gate-decision.js";
import type { Stage } from "./stage.js";

function agentStage(key: string): Stage {
  return {
    kind: "agent",
    key,
    name: key,
    optional: false,
    role: "developer",
    brief: "Do it.",
    session: "fresh",
    budget: 100_000,
  };
}

const gate: Stage = { kind: "gate", key: "look", name: "Look", optional: false };
const script: Stage = {
  kind: "script",
  key: "tests",
  name: "Tests",
  optional: false,
  command: "t",
};
const withFollowingAgent = [agentStage("implement"), script, gate, agentStage("document")];
const gateLast = [agentStage("implement"), script, gate];

const record = {
  definitionOfDone: definitionOfDoneStandingsIn(
    ["It works", "It is fast", "It runs on Windows", "You check: it reads well"],
    [
      {
        status: "done",
        summary: "Done.",
        definitionOfDoneMet: [1, 4],
        definitionOfDoneOutOfReach: [{ statement: 3, why: "No Windows here." }],
      },
    ],
  ),
  changes: "2 files changed",
  worktreePath: "/work/tree",
  baseBranch: "main",
  attachmentLines: ["design.png (id a1)"],
  attachmentIds: ["a1"],
};

describe("autoModeGateDecision", () => {
  it("offers Continue and a Send back to each target, recommending Continue", () => {
    const { draft, options, kind } = autoModeGateDecision(withFollowingAgent, gate, record);
    expect(kind).toBe("gate");
    expect(draft.options).toEqual(["Continue", 'Send back to "implement"', 'Send back to "Tests"']);
    expect(options).toEqual([
      { kind: "continue-at-gate", guidance: undefined },
      { kind: "send-back", to: "implement", guidance: undefined },
      { kind: "send-back", to: "tests", guidance: undefined },
    ]);
    expect(draft.recommendation?.option).toBe(0);
  });

  it("gives the Definition of Done, the changes, the diff, the Attachments and the history", () => {
    const { draft } = autoModeGateDecision(withFollowingAgent, gate, record);
    expect(draft.context).toContain(
      "The Definition of Done:\n1. It works (Reported met)\n2. It is fast (not reported met)\n\n",
    );
    expect(draft.context).toContain(
      "send the work back:\n3. It runs on Windows (Out of reach: No Windows here.)\n4. You check: it reads well\n\n",
    );
    expect(draft.context).toContain("2 files changed");
    expect(draft.context).toContain("git diff main...HEAD");
    expect(draft.context).toContain("design.png (id a1)");
    expect(draft.context).toContain("read_stage_history");
    expect(draft.attachments).toEqual(["a1"]);
  });

  it("says a comment is read by nobody when no Agent Stage follows", () => {
    const { draft } = autoModeGateDecision(gateLast, gate, record);
    expect(draft.context).toContain("would be read by nobody");
  });
});

describe("lastAgentStageBefore", () => {
  it("is the last Agent Stage before the Gate", () => {
    expect(lastAgentStageBefore(withFollowingAgent, "look")).toBe("implement");
  });
});

describe("gateActionOfAnswer", () => {
  const consultant = { answeredBy: "reviewer", answeredByUser: undefined };
  const user = { answeredBy: undefined, answeredByUser: { userId: "user-1", name: "Ann" } };

  it("continues with the comment as notes when an Agent Stage follows", () => {
    expect(
      gateActionOfAnswer(
        withFollowingAgent,
        "look",
        { kind: "continue-at-gate", guidance: " Mind the CSS " },
        consultant,
      ),
    ).toEqual({
      kind: "continue",
      feedback: "Mind the CSS",
      person: { roleKey: "reviewer", inAutoMode: true },
    });
  });

  it("drops the notes when no Agent Stage follows", () => {
    expect(
      gateActionOfAnswer(
        gateLast,
        "look",
        { kind: "continue-at-gate", guidance: "Notes" },
        consultant,
      ),
    ).toEqual({ kind: "continue", person: { roleKey: "reviewer", inAutoMode: true } });
  });

  it("sends back with the comment as feedback", () => {
    expect(
      gateActionOfAnswer(
        withFollowingAgent,
        "look",
        { kind: "send-back", to: "implement", guidance: "Fix it" },
        consultant,
      ),
    ).toEqual({
      kind: "send-back",
      stageKey: "implement",
      feedback: "Fix it",
      person: { roleKey: "reviewer", inAutoMode: true },
    });
  });

  it("acts as the user when the user answered", () => {
    expect(
      gateActionOfAnswer(
        withFollowingAgent,
        "look",
        { kind: "continue-at-gate", guidance: undefined },
        user,
      ),
    ).toEqual({ kind: "continue", byUser: { userId: "user-1", name: "Ann" } });
  });

  it("is none for an answer that isn't the Gate's", () => {
    expect(
      gateActionOfAnswer(
        withFollowingAgent,
        "look",
        { kind: "own-words", guidance: "x" } as never,
        consultant,
      ),
    ).toBeUndefined();
  });
});
