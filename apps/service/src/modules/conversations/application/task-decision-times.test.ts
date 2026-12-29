import { describe, expect, it } from "vitest";
import type { RoleCards } from "../../people/index.js";
import type { Decision } from "../domain/decision.js";
import { aDecision } from "../domain/decision.fixtures.js";
import type { Thread } from "../domain/thread.js";
import { aThread } from "../domain/thread.fixtures.js";
import type { ThreadRepository } from "../ports/thread-repository.js";
import { TaskDecisionTimes, type DecisionTimes } from "./task-decision-times.js";

const TASK_ID = "3b1f6f0e-2a4d-4c8e-9f1a-7d2e5c6b8a90";
const NAMES = new Map([["cto", "Ada"]]);
const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 22, 9, minute));

function timesOn(
  asked: readonly Decision[],
  threads: readonly Thread[] = [],
): Promise<readonly DecisionTimes[]> {
  const repository = {
    decisionsOn: () => Promise.resolve(asked),
    listIn: () => Promise.resolve(threads),
  };
  const roleCards = {
    find: (key: string) =>
      Promise.resolve(NAMES.has(key) ? { card: { name: NAMES.get(key) } } : undefined),
    findLetGo: (key: string) => Promise.resolve(key === "devops" ? { name: "Ola" } : undefined),
    roleTitle: (key: string) => `Role ${key}`,
  };
  return new TaskDecisionTimes(
    repository as unknown as ThreadRepository,
    roleCards as unknown as RoleCards,
  ).timesOn(TASK_ID);
}

function consultation(id: string, roleKey: string, decisionId: string): Thread {
  return aThread({
    id,
    roleKey,
    consultation: { decisionId, askerThreadId: "stage", askerRoleKey: "developer" },
  });
}

const inStage = { inStageThread: true, threadId: "stage", askedAt: at(0) };

describe("the times of the Decisions a Task's Stages wait on", () => {
  it("tells a Stage's Decision as waiting on the user until its answer, open ones without an end", async () => {
    const answer = { kind: "submitted" as const, answers: [], answeredAt: at(9) };

    const times = await timesOn([
      aDecision({ ...inStage, id: "answered", answer }),
      aDecision({ ...inStage, id: "open", askedAt: at(10) }),
      aDecision({ ...inStage, id: "closed", askedAt: at(20), closedAt: at(30) }),
    ]);

    expect(times.map(({ waits }) => waits)).toEqual([
      [{ consultant: undefined, from: at(0), to: at(9) }],
      [{ consultant: undefined, from: at(10), to: undefined }],
      [{ consultant: undefined, from: at(20), to: at(30) }],
    ]);
    expect(times[0]).toMatchObject({
      threadId: "stage",
      question: "Should the export include archived Projects?",
    });
  });

  it("tells one passed on as each Consultant's in turn, then the user's", async () => {
    const passedOn = [
      { roleKey: "devops", reason: "Not mine.", passedOnAt: at(4) },
      { roleKey: "cto", reason: "Critical.", passedOnAt: at(7) },
    ];

    const [times] = await timesOn(
      [aDecision({ ...inStage, id: "asked", passedOn })],
      [consultation("with-ada", "cto", "asked")],
    );

    expect(times?.waits).toEqual([
      { consultant: { name: "Ola", threadId: undefined }, from: at(0), to: at(4) },
      { consultant: { name: "Ada", threadId: "with-ada" }, from: at(4), to: at(7) },
      { consultant: undefined, from: at(7), to: undefined },
    ]);
  });

  it("keeps a Consultant's own Decision while a Stage waits on them, and The Office's, but no other Thread's", async () => {
    const times = await timesOn(
      [
        aDecision({ ...inStage, id: "asked", putTo: "cto" }),
        aDecision({ id: "nested", threadId: "with-ada", askedAt: at(1) }),
        aDecision({ id: "offices", threadId: "own", roleKey: undefined }),
        aDecision({ id: "planner's", threadId: "planning", putTo: "cto" }),
        aDecision({ id: "planner's nested", threadId: "planning-consultation" }),
      ],
      [
        consultation("with-ada", "cto", "asked"),
        consultation("planning-consultation", "cto", "planner's"),
      ],
    );

    expect(times.map(({ id }) => id)).toEqual(["asked", "nested", "offices"]);
  });
});
