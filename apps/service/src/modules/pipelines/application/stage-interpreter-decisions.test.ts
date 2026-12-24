import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  A_WAITING_RESULT,
  aDoneResult,
  aTurn,
  anAgentSession,
  anAskedDecision,
  answerAsked,
  anAgentStage,
  answerLastDecision,
  asksOnce,
  runsOf,
  walkStages,
} from "../pipelines-application.fixtures.js";
import { SIGNED_IN_FOR_TESTS } from "../../../platform/http/signed-in-requests.fixtures.js";
import { userOf } from "../../../platform/http/signed-in-requests.js";
import type { Stage } from "../domain/stage.js";
import { publishStage } from "../domain/stage.fixtures.js";
import { aTaskRecord } from "../ports/pipelines-ports.fixtures.js";
import { GateService } from "./gate-service.js";
import { StageInterpreter } from "./stage-interpreter.js";
import {
  scriptStage,
  draft,
  agentDone,
  A_WAITING,
  pipelines,
  startWith,
  failing,
  statusesOf,
  statesOf,
  ARCHITECT,
  hireTheArchitect,
  failuresPutTo,
} from "../stage-interpreter-decisions.fixtures.js";

afterEach(async () => {
  await pipelines.app.close();
});

function projectAsks(taskId: string, askWhenNotReportedMet: boolean): void {
  const record = aTaskRecord();
  pipelines.records.put(taskId, {
    ...record,
    project: { ...record.project, askWhenNotReportedMet },
  });
}

describe("StageInterpreter's Decisions", () => {
  describe("a branch moved outside The Office", () => {
    const moved = "a".repeat(40);
    const branch = aTaskRecord().worktree.branch;

    /** A Stage that waits on its Agent's Decision, the branch moved meanwhile. */
    async function movedWhileWaiting(options: { alongBase: boolean }): Promise<{
      taskId: string;
      asked: ReturnType<typeof anAskedDecision>;
    }> {
      await startWith(A_WAITING, agentDone);
      const asked = anAskedDecision();
      asksOnce(pipelines, asked);
      const taskId = await walkStages(pipelines, [draft]);
      pipelines.git.move(taskId, { commit: moved, branch });
      if (options.alongBase) pipelines.git.movesAlongBase.add(taskId);
      return { taskId, asked };
    }

    it("frees a Task already stuck: a run failed before this, the branch moved along the base, and Run once more starts the Stage", async () => {
      await startWith();
      failing("The Stage didn't start.");
      const taskId = await walkStages(pipelines, [scriptStage("check")]);
      pipelines.git.move(taskId, { commit: moved, branch });
      pipelines.git.movesAlongBase.add(taskId);

      await answerLastDecision(pipelines, taskId, { kind: "option", option: 0 });

      expect(await statusesOf(taskId)).toEqual([
        ["check", "failed"],
        ["check", "done"],
      ]);
      expect((await runsOf(pipelines, taskId)).at(-1)?.headCommit).toBe(moved);
    });

    it("asks the user alone about any other move, even with a Consultant holding Asked first", async () => {
      const { taskId, asked } = await movedWhileWaiting({ alongBase: false });
      hireTheArchitect();

      await answerAsked(pipelines, taskId, asked, { kind: "option", option: 0 });

      const [decision] = pipelines.decisions.on(taskId);
      expect(decision?.putTo).toBeUndefined();
      expect(decision?.draft.options[0]).toBe("Keep the branch as it is");
      expect(pipelines.stageThreads.requests).toHaveLength(1);
    });
  });

  describe("a failure route at its limit", () => {
    const measure = scriptStage("measure", { goBackTo: "draft", rounds: 1 });

    it("asks the user in the last Agent Stage's Thread, as The Office", async () => {
      await startWith(agentDone, agentDone);
      failing("2 tests fail.", "Still 2.");

      const taskId = await walkStages(pipelines, [draft, measure]);

      const [decision] = pipelines.decisions.on(taskId);
      const runs = await runsOf(pipelines, taskId);
      expect(decision).toMatchObject({
        threadId: runs[2]?.threadId,
        draft: {
          question:
            '"measure" failed, and its failure route is used up: "measure" has sent the work back to "draft" once, at most 1. What now?',
          options: [
            "Follow it once more",
            'Send back to "draft" with these words',
            "End the Pipeline here",
            "Continue with the issues recorded",
            "Drop the Task",
          ],
        },
      });
      expect(decision?.draft.context).toContain("Still 2.");
      expect(runs[3]?.decisions).toEqual([
        {
          id: decision?.id,
          kind: "no-retries-left",
          options: [
            { kind: "one-more-round", guidance: undefined, to: "draft" },
            { kind: "send-back", to: "draft", guidance: undefined },
            { kind: "follow-route", to: null },
            { kind: "accept-issues" },
            { kind: "drop" },
          ],
          answer: undefined,
        },
      ]);
      expect(statesOf(taskId)).toEqual(["waiting-on-you"]);
    });

    it("follows the route once more as the user allows, and on to Done", async () => {
      await startWith(agentDone, agentDone, agentDone);
      failing("2 tests fail.", "Still 2.");
      const taskId = await walkStages(pipelines, [draft, measure]);

      await answerLastDecision(pipelines, taskId, { kind: "option", option: 0 });

      expect(await statusesOf(taskId)).toEqual([
        ["draft", "done"],
        ["measure", "failed"],
        ["draft", "done"],
        ["measure", "failed"],
        ["draft", "done"],
        ["measure", "done"],
      ]);
      const runs = await runsOf(pipelines, taskId);
      expect(runs[4]?.carriedFailure).toMatchObject({ round: 2, rounds: 2 });
      expect(statesOf(taskId)).toEqual(["waiting-on-you", "in-progress", "done"]);
    });
  });

  describe("whoever holds Asked first when a Stage runs out of tries", () => {
    const measure = scriptStage("measure", { goBackTo: "draft", rounds: 1 });

    it("puts a used-up failure route to its holder, whose own words send the work back to the last Agent Stage", async () => {
      await startWith(agentDone, agentDone, agentDone);
      hireTheArchitect();
      const failures = failuresPutTo();
      failing("2 tests fail.", "Still 2.");
      const taskId = await walkStages(pipelines, [draft, measure]);

      await answerLastDecision(pipelines, taskId, {
        kind: "free-answer",
        text: "Mock the clock.",
        answeredBy: ARCHITECT,
      });

      expect(pipelines.decisions.on(taskId)).toMatchObject([{ putTo: ARCHITECT }]);
      expect(failures).toEqual([ARCHITECT]);
      const runs = await runsOf(pipelines, taskId);
      expect(runs[4]?.carriedFailure).toMatchObject({ round: 1, rounds: 1, guidedBy: ARCHITECT });
      const work = pipelines.stageThreads.requests.at(-1)?.work;
      expect(work).toContain("Guidance for this round from Bob (Architect):\n\nMock the clock.");
      expect(statesOf(taskId)).toEqual(["waiting-on-you", "in-progress", "done"]);
    });

    it("has its words send a failed Script Stage's work back to the last Agent Stage, never running the Script Stage again", async () => {
      await startWith(agentDone, agentDone);
      hireTheArchitect();
      failing("Workers ran out of memory.");
      const taskId = await walkStages(pipelines, [draft, scriptStage("measure")]);

      await answerLastDecision(pipelines, taskId, {
        kind: "free-answer",
        text: "Cap the workers' memory.",
        answeredBy: ARCHITECT,
      });

      expect(await statusesOf(taskId)).toEqual([
        ["draft", "done"],
        ["measure", "failed"],
        ["draft", "done"],
        ["measure", "done"],
      ]);
      const runs = await runsOf(pipelines, taskId);
      expect(runs[2]?.carriedFailure).toMatchObject({
        stageKey: "measure",
        round: 1,
        rounds: 1,
        guidedBy: ARCHITECT,
      });
      const work = pipelines.stageThreads.requests.at(-1)?.work;
      expect(work).toContain("Workers ran out of memory.");
      expect(work).toContain(
        "Guidance for this round from Bob (Architect):\n\nCap the workers' memory.",
      );
    });
  });

  describe("a Decision the Agent opened with an Office tool", () => {
    const waiting = anAgentSession(A_WAITING_RESULT);

    it("is the walk's to wait on, opened once, with the Handover note kept", async () => {
      await startWith(waiting, agentDone);
      const asked = anAskedDecision({ options: ["Allow once", "Deny"] });
      asksOnce(pipelines, asked);

      const taskId = await walkStages(pipelines, [draft]);

      const [run] = await runsOf(pipelines, taskId);
      expect(run?.outcome).toEqual({
        status: "needs-decision",
        question: asked.question,
        context: asked.context,
        options: asked.options,
        recommendation: asked.recommendation,
        handoverNote: "Waiting on the user.",
      });
      expect(run?.decisions).toEqual([
        {
          id: asked.id,
          kind: "agent",
          question: asked.question,
          options: [
            { kind: "answered", answer: "Allow once" },
            { kind: "answered", answer: "Deny" },
          ],
          answer: undefined,
        },
      ]);
      // Conversations opened it as the tool ran: the walk opens none.
      expect(pipelines.decisions.on(taskId)).toEqual([]);
      expect(statesOf(taskId)).toEqual(["waiting-on-you"]);
    });

    it("runs the Stage again in the asking Thread through the Context policy with the answer, whatever the Stage declares", async () => {
      await startWith(waiting, agentDone);
      const asked = anAskedDecision();
      asksOnce(pipelines, asked);
      const taskId = await walkStages(pipelines, [anAgentStage("draft", { session: "fresh" })]);
      const [run] = await runsOf(pipelines, taskId);

      await answerAsked(pipelines, taskId, asked, { kind: "free-answer", text: "Both pages." });

      const again = pipelines.stageThreads.requests.at(-1);
      expect(again?.declared).toBeUndefined();
      expect(again?.previousThreadId).toBe(run?.threadId);
      expect(again?.work).toContain(
        "## Your question, answered\n\nYou asked the user: Which page?\n\nTheir answer: Both pages.",
      );
      expect(await statusesOf(taskId)).toEqual([
        ["draft", "needs-decision"],
        ["draft", "done"],
      ]);
      expect(statesOf(taskId)).toEqual(["waiting-on-you", "in-progress", "done"]);
    });
  });

  describe("a Hard switch", () => {
    it("has the Agent ask before an install, and go on without it once the user denies it", async () => {
      await startWith(anAgentSession(A_WAITING_RESULT), agentDone);
      const asked = anAskedDecision({
        question: "Allow this call? Install ffmpeg on the machine.",
        context:
          "For Devops: The Office has no Consultations yet, so you answer in their place.\n\nThe thumbnails need it.",
        options: ["Allow once", "Deny"],
        recommendation: { option: 0, reason: "Nothing else makes the thumbnails." },
      });
      asksOnce(pipelines, asked);
      const taskId = await walkStages(pipelines, [draft]);

      await answerAsked(pipelines, taskId, asked, { kind: "option", option: 1 });

      const [first, again] = pipelines.stageThreads.requests;
      expect(first?.record).toContain(
        "- Before you install anything that changes the machine outside the worktree, consult Devops first: ask approval of the call with consult, naming Devops, and make it only once the answer is Allow once.",
      );
      expect(again?.work).toContain(
        "## Your question, answered\n\nYou asked the user: Allow this call? Install ffmpeg on the machine.\n\nTheir answer: Deny",
      );
      expect(await statusesOf(taskId)).toEqual([
        ["draft", "needs-decision"],
        ["draft", "done"],
      ]);
    });
  });

  describe("the Definition of Done", () => {
    it("is Done when the Pipeline completes with it reported met", async () => {
      await startWith(agentDone);

      const taskId = await walkStages(pipelines, [draft]);

      expect(pipelines.decisions.on(taskId)).toEqual([]);
      expect(statesOf(taskId)).toEqual(["done"]);
    });

    it("asks the user when it isn't, and runs the last Agent Stage once more with what is left", async () => {
      await startWith(anAgentSession(aDoneResult("Half.", "The rest.", [2])), agentDone);
      const taskId = await walkStages(pipelines, [draft, scriptStage("measure")]);

      const [decision] = pipelines.decisions.on(taskId);
      expect(decision?.draft.options).toEqual([
        'Run "draft" once more',
        "Mark the Task Done",
        "Drop the Task",
      ]);
      expect(decision?.draft.context).toContain(
        "Not reported met:\n- The new name shows on the list",
      );
      expect(statesOf(taskId)).toEqual(["waiting-on-you"]);

      await answerLastDecision(pipelines, taskId, { kind: "option", option: 0 });

      expect(await statusesOf(taskId)).toEqual([
        ["draft", "done"],
        ["measure", "done"],
        ["draft", "done"],
        ["measure", "done"],
      ]);
      expect(pipelines.stageThreads.requests.at(-1)?.work).toContain(
        "The Definition of Done isn't reported met:\n- The new name shows on the list",
      );
      expect(statesOf(taskId)).toEqual(["waiting-on-you", "in-progress", "done"]);
    });

    const halfMet = anAgentSession(aDoneResult("Half.", "The rest.", [2]));

    it("completes without asking in a Project that doesn't, leaving what isn't met to the user", async () => {
      await startWith(halfMet);
      const taskId = randomUUID();
      projectAsks(taskId, false);

      await walkStages(pipelines, [draft], taskId);

      expect(pipelines.decisions.on(taskId)).toEqual([]);
      expect(statesOf(taskId)).toEqual(["done"]);
      expect((await runsOf(pipelines, taskId)).at(-1)?.passedUnasked).toEqual([1]);
      expect(pipelines.tasks.leftToCheck.get(taskId)).toEqual([
        {
          number: 1,
          statement: "The new name shows on the list",
          reason: "not-reported-met",
          why: undefined,
        },
      ]);
    });

    it("stays passed when the Project asks again after the check, a Gate still stopping the Task", async () => {
      await startWith(halfMet);
      const taskId = randomUUID();
      projectAsks(taskId, false);
      const look: Stage = { kind: "gate", key: "look", name: "Look", optional: false };

      await walkStages(pipelines, [draft, publishStage(), look], taskId);

      expect(await statusesOf(taskId)).toEqual([
        ["draft", "done"],
        ["publish", "done"],
        ["look", "done"],
      ]);
      expect(statesOf(taskId)).toEqual(["waiting-on-you"]);

      projectAsks(taskId, true);
      await pipelines.app.get(GateService).continue(taskId, userOf(SIGNED_IN_FOR_TESTS));
      await pipelines.app.get(StageInterpreter).walked(taskId);

      expect(pipelines.decisions.on(taskId)).toEqual([]);
      expect(statesOf(taskId).at(-1)).toBe("done");
      expect(pipelines.tasks.leftToCheck.get(taskId)).toMatchObject([
        { number: 1, reason: "not-reported-met" },
      ]);
    });

    it("still asks about a Stage out of tries in a Project that doesn't ask about it", async () => {
      await startWith(agentDone, agentDone);
      failing("2 tests fail.", "Still 2.");
      const taskId = randomUUID();
      projectAsks(taskId, false);

      const measure = scriptStage("measure", { goBackTo: "draft", rounds: 1 });
      await walkStages(pipelines, [draft, measure], taskId);

      expect((await runsOf(pipelines, taskId)).at(-1)?.decisions).toMatchObject([
        { kind: "no-retries-left" },
      ]);
      expect(statesOf(taskId)).toEqual(["waiting-on-you"]);
    });

    it("still asks about a failed Stage in a Project that doesn't ask about it", async () => {
      await startWith();
      failing("2 tests fail.");
      const taskId = randomUUID();
      projectAsks(taskId, false);

      await walkStages(pipelines, [scriptStage("measure")], taskId);

      expect(pipelines.decisions.on(taskId)).toHaveLength(1);
      expect(statesOf(taskId)).toEqual(["waiting-on-you"]);
    });

    it("leaves the user's own statements to them after a Gate's Continue, not one it called met", async () => {
      await startWith(halfMet);
      const taskId = randomUUID();
      const record = aTaskRecord();
      const yours = "You check: it reads well on your phone";
      pipelines.records.put(taskId, {
        ...record,
        definitionOfDone: [...record.definitionOfDone, yours],
      });
      const look: Stage = { kind: "gate", key: "look", name: "Look", optional: false };
      await walkStages(pipelines, [draft, look, publishStage()], taskId);

      await pipelines.app.get(GateService).continue(taskId, userOf(SIGNED_IN_FOR_TESTS));
      await pipelines.app.get(StageInterpreter).walked(taskId);

      expect(statesOf(taskId).at(-1)).toBe("done");
      expect(pipelines.tasks.leftToCheck.get(taskId)).toEqual([
        { number: 3, statement: yours, reason: "yours", why: undefined },
      ]);
    });
  });

  describe("a budget", () => {
    /** A turn with no valid result, which The Office asks to correct unless the budget is reached. */
    const uncorrected = [
      { step: "start", brief: { id: "brief", text: "" } },
      aTurn({ status: "done", summary: "No note." }),
      { step: "end" },
    ] as const;

    it("asks to raise it when the Stage's own tokens reached it, and a raise runs the Stage again", async () => {
      await startWith(uncorrected, agentDone);

      const taskId = await walkStages(pipelines, [anAgentStage("draft", { budget: 10 })]);

      const [run] = await runsOf(pipelines, taskId);
      expect(run?.outcome).toMatchObject({
        status: "failed",
        budgetReached: { used: 20, budget: 10 },
      });
      expect(pipelines.stageThreads.requests).toHaveLength(1);
      expect(pipelines.stageThreads.sent).toEqual([]);
      expect(pipelines.decisions.on(taskId)[0]?.draft.options).toEqual([
        "Raise it to 30",
        "Drop the Task",
      ]);
      expect(pipelines.published).toContainEqual(
        expect.objectContaining({ stageKey: "draft", used: 20, budget: 10 }),
      );

      await answerLastDecision(pipelines, taskId, { kind: "option", option: 0 });

      expect(await statusesOf(taskId)).toEqual([
        ["draft", "failed"],
        ["draft", "done"],
      ]);
      expect(statesOf(taskId)).toEqual(["waiting-on-you", "in-progress", "done"]);
    });

    it("starts a later Stage whose budget is smaller than what the Stages before it used", async () => {
      await startWith(agentDone, agentDone);

      const taskId = await walkStages(pipelines, [draft, anAgentStage("review", { budget: 5 })]);

      expect(await statusesOf(taskId)).toEqual([
        ["draft", "done"],
        ["review", "done"],
      ]);
    });
  });
});
