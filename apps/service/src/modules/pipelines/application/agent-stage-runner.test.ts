import { goingBackOnFailure } from "../domain/stage.fixtures.js";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  READ_STAGE_HISTORY_TOOL,
  READ_THREADS_TOOL,
  FILES_SPACE_STAGE_TOOLS,
  ANDROID_EMULATOR_STAGE_TOOLS,
  INSTALLED_APP_STAGE_TOOLS,
  READING_OFFICE_TOOLS,
} from "../../conversations/index.js";
import type { AgentStage } from "../domain/stage.js";
import type { StageOutcome } from "../domain/stage-run.js";
import { STAGE_RESULT_SCHEMA } from "../domain/stage-result.js";
import { startStageRun } from "../domain/stage-run-changes.js";
import {
  aDoneResult,
  anAgentSession,
  anAgentStage,
  runsOf,
  startPipelinesApplication,
  startPipelinesApplicationWith,
  walkStages,
  type PipelinesApplication,
} from "../pipelines-application.fixtures.js";
import { aTaskRecord, RESOLVED_COMMIT } from "../ports/pipelines-ports.fixtures.js";
import {
  PromptTemplateRepository,
  PromptTemplateRepositoryForTests,
} from "../../prompt-templates/index.fixtures.js";
import { PromptTemplates } from "../../prompt-templates/index.js";
import { SIGNED_IN_FOR_TESTS } from "../../../platform/http/signed-in-requests.fixtures.js";
import { userOf } from "../../../platform/http/signed-in-requests.js";
import { STAGE_BRIEF, STAGE_MESSAGE } from "../domain/agent-stage-brief-templates.js";
import { AGENT_STAGE_OFFICE_TOOLS, ROUTINE_STAGE_OFFICE_TOOLS } from "./agent-stage-runner.js";
import { CHOOSE_ROUTE_TOOL } from "./stage-route-choices.js";
import { choiceCondition, plainRoute } from "../domain/route.js";
import { AgentStageRunner } from "./agent-stage-runner.js";
import { StageRunInterruption } from "./stage-run-interruption.js";
import { implement, corrected } from "../agent-stage-runner.fixtures.js";
import { aScriptStage, failing, passing } from "./script-stage-runner.fixtures.js";

const ANN = userOf(SIGNED_IN_FOR_TESTS);

let pipelines: PipelinesApplication;

afterEach(async () => {
  await pipelines.app.close();
});

async function outcomesOf(taskId: string): Promise<(StageOutcome | undefined)[]> {
  return (await runsOf(pipelines, taskId)).map(({ outcome }) => outcome);
}

/** The session passes `limit` as its first turn runs, and none in the fresh one after. */
function passesOnFirstTurn(limit: "soft" | "hard"): void {
  let turns = 0;
  pipelines.stageThreads.whileTurnRuns = (threadId) => {
    turns += 1;
    if (turns === 1) pipelines.stageThreads.limitPassed.set(threadId, limit);
  };
}

describe("AgentStageRunner", () => {
  it("briefs a new session from the record, with the Stage's work, the commands it may run and every reading tool", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult("Added the dialog.", "Left: the list's refresh.")),
    ]);

    const taskId = await walkStages(pipelines, [implement]);

    const [request] = pipelines.stageThreads.requests;
    expect(request).toMatchObject({
      taskId,
      roleKey: "developer",
      stageName: "Implement",
      declared: "fresh",
      previousThreadId: undefined,
      work: "## The Stage: Implement\n\nImplement the Plan until the Definition of Done is met.\n\n## Later Stages\n\nNo Stage comes after this one in the Task's Pipeline.",
      folder: "/office/worktrees/admin-panel/task",
      environment: { PROJECT_VARIABLE: "set" },
      session: {
        profile: {
          edit: true,
          run: { kind: "project-commands", commandLines: ["npm run build", "npm test"] },
          web: false,
        },
        officeTools: [
          ...READING_OFFICE_TOOLS,
          READ_STAGE_HISTORY_TOOL,
          "open_decision",
          "consult",
          "attach_file",
          "attach_link",
          "write_commit_message",
          "change_project_settings",
          "update_branch",
          "run_project_command",
          "propose_bug_task",
          // The Files spaces', the Installed apps' and the Android emulator's tools, which the
          // Stage Thread narrows by the person's Authority.
          ...FILES_SPACE_STAGE_TOOLS,
          ...INSTALLED_APP_STAGE_TOOLS,
          ...ANDROID_EMULATOR_STAGE_TOOLS,
        ],
        outputSchema: STAGE_RESULT_SCHEMA,
      },
    });
    expect(request?.session.instructions).toContain(
      "Your own shell runs on this computer, outside the run environment, so run the Project's checks with run_project_command",
    );
    expect(request?.session.instructions).toContain(
      "The Stage ends when your turn ends, with your result, so finish within the turn whatever work you need: your sub-agents run in the foreground and answer within it",
    );
    expect(request?.session.instructions).toContain(
      "Stop the background commands you no longer need before you end it.",
    );
    const record = request?.record ?? "";
    expect(record).toContain("## The Task\n\nRename a device, in the Project Admin panel.");
    expect(record).toContain(
      "## What the user wants, in their own words\n\nLet me name each device as I call it.",
    );
    expect(record).toContain("## The Plan\n\nAdd a rename dialog to the device page.");
    expect(record).toContain(
      "## The Definition of Done\n\n1. The new name shows on the list\n2. The rename persists",
    );
    expect(record).toContain("- mockup.png (image, image/png, 2048 bytes) · Attachment a-1");
    expect(record).toContain("- build (Build): `npm run build`\n- test (Test): `npm test`");
    expect(record).not.toContain("npm ci");
    expect(request?.session.officeTools).not.toContain(READ_THREADS_TOOL);
    const [run] = await runsOf(pipelines, taskId);
    expect(run?.outcome).toEqual({
      status: "done",
      summary: "Added the dialog.",
      handoverNote: "Left: the list's refresh.",
      definitionOfDoneMet: [1, 2],
    });
    expect(pipelines.stageThreads.ended).toEqual([
      { threadId: run?.threadId, handoverNote: "Left: the list's refresh.", closing: undefined },
    ]);
  });

  it("keeps on the run each model call its engine tried again", async () => {
    pipelines = await startPipelinesApplication([
      [
        { step: "event", event: { kind: "engine-retry", reason: "overloaded (529)" } },
        ...anAgentSession(aDoneResult()),
      ],
    ]);

    const taskId = await walkStages(pipelines, [implement]);

    const [run] = await runsOf(pipelines, taskId);
    expect(run?.engineRetries).toEqual([{ at: expect.any(String), reason: "overloaded (529)" }]);
  });

  it("lists the Stages after this one in its message, also when a loop sends the work back to it", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult()),
    ]);
    pipelines.people.titles.set("developer", "Developer");
    pipelines.commands.commandRuns.push([failing, failing], [passing]);

    await walkStages(pipelines, [
      implement,
      goingBackOnFailure(aScriptStage("test"), "implement", 1),
      anAgentStage("review", { name: "Review" }),
    ]);

    const [first, again, review] = pipelines.stageThreads.requests.map(({ work }) => work);
    const later =
      "## Later Stages\n\nThese Stages come after this one in the Task's Pipeline, in order:\n\n- Tests (Script Stage): runs `npm test`. If it fails, the work comes back here.\n- Review (Agent Stage, Developer): Do review.";
    expect(first).toContain(`met.\n\n${later}`);
    expect(again).toContain("## Why this Stage runs again");
    expect(again).toContain(later);
    expect(review).toContain(
      "## Later Stages\n\nNo Stage comes after this one in the Task's Pipeline.",
    );
  });

  it("keeps only the Stage's Project commands, in the Brief and the allowed lines, now and ahead", async () => {
    pipelines = await startPipelinesApplication([anAgentSession(aDoneResult())]);
    const narrowed: AgentStage = {
      kind: "agent",
      key: "implement",
      name: "Implement",
      optional: false,
      role: "developer",
      brief: "Implement the Plan until the Definition of Done is met.",
      session: "fresh",
      budget: 100_000,
      permissions: { commands: ["test", "e2e"] },
    };

    const taskId = await walkStages(pipelines, [narrowed]);
    await pipelines.app
      .get(AgentStageRunner)
      .sessionAhead(taskId, { stage: narrowed, stages: [narrowed], earlierRuns: [] });

    const [request] = pipelines.stageThreads.requests;
    expect(request?.session.profile.run).toEqual({
      kind: "project-commands",
      commandLines: ["npm test"],
    });
    const briefed = "- test (Test): `npm test`";
    expect(request?.record).toContain(
      `read-only git (git status, git diff, git log, git show, git ls-files, git check-ignore, git grep, git merge-base, git rev-parse, git ls-tree, git rev-list, git show-ref, git for-each-ref):\n\n${briefed}`,
    );
    expect(request?.record).not.toContain("npm run build");
    const [ahead] = pipelines.stageThreads.askedAhead;
    expect(ahead?.record).toContain(briefed);
    expect(ahead?.record).not.toContain("npm run build");
  });

  it("narrows the Role card's profile by the Stage's permissions, never widening it, and briefs the narrowed commands", async () => {
    pipelines = await startPipelinesApplication([anAgentSession(aDoneResult("Reviewed."))]);

    await walkStages(pipelines, [
      anAgentStage("implement", {
        name: "Implement",
        permissions: {
          edit: false,
          run: "read-only-git",
          mcpTools: {
            "github/merge": { kind: "never" },
            "github/list_issues": { kind: "allowed" },
          },
        },
      }),
    ]);

    const [request] = pipelines.stageThreads.requests;
    expect(request?.session.profile).toEqual({
      edit: false,
      run: { kind: "read-only-git" },
      web: false,
      mcpTools: {
        "github/merge": { kind: "never" },
        "github/list_issues": { kind: "consult", role: "devops" },
      },
    });
    expect(request?.record).toContain("You may run read-only git");
    expect(request?.record).not.toContain("npm test");
  });

  it("corrects an invalid result once, in the same session", async () => {
    pipelines = await startPipelinesApplication([
      corrected({ status: "done", summary: "Added the dialog." }, aDoneResult("Added the dialog.")),
    ]);

    const taskId = await walkStages(pipelines, [implement]);

    expect(await outcomesOf(taskId)).toEqual([
      {
        status: "done",
        summary: "Added the dialog.",
        handoverNote: "Nothing is left.",
        definitionOfDoneMet: [1, 2],
      },
    ]);
    const [correction] = pipelines.stageThreads.sent;
    expect(correction?.text).toContain('status "done" requires "handoverNote".');
    expect(correction?.text).toContain("Don't redo the work");
    expect(correction?.why).toContain("The Office asked once to correct it");
  });

  describe("past a context limit (spec §2.5)", () => {
    const HANDING_OVER = {
      status: "handing_over",
      summary: "Halfway through the dialog.",
      handoverNote: "The dialog is in; the list's refresh is left.",
    };

    it("goes on in a fresh session of the same run after a handover, briefed with the Handover note, and commits once", async () => {
      pipelines = await startPipelinesApplication([
        corrected(HANDING_OVER, aDoneResult("Added the dialog.")),
      ]);
      passesOnFirstTurn("soft");

      const taskId = await walkStages(pipelines, [implement]);

      const [run, ...more] = await runsOf(pipelines, taskId);
      expect(more).toEqual([]);
      expect(run?.outcome).toMatchObject({ status: "done", summary: "Added the dialog." });
      expect(run?.tokens).toEqual({ input: 20, output: 20, cacheRead: 0, cacheCreation: 0 });
      expect(pipelines.git.commits).toHaveLength(1);
      expect(pipelines.stageThreads.sent).toEqual([]);
      const [restart, ...again] = pipelines.stageThreads.restarted;
      expect(again).toEqual([]);
      expect(restart).toMatchObject({
        threadId: run?.threadId,
        handoverNote: "The dialog is in; the list's refresh is left.",
      });
      expect(restart?.brief).toContain("## The Task\n\nRename a device");
      expect(restart?.brief).toContain(
        "## Handover note from this Stage's earlier session\n\nThis Stage began in an earlier session",
      );
      expect(restart?.brief).toContain(
        "Its Handover note:\n\nThe dialog is in; the list's refresh is left.",
      );
      expect(restart?.brief).toContain("left.\n\n## The Stage: Implement");
    });

    it("goes on with no Handover note after a hard-limit turn that gave no result", async () => {
      pipelines = await startPipelinesApplication([
        corrected(undefined, aDoneResult("Added the dialog.")),
      ]);
      passesOnFirstTurn("hard");

      const taskId = await walkStages(pipelines, [implement]);

      expect(await outcomesOf(taskId)).toEqual([
        expect.objectContaining({ status: "done", summary: "Added the dialog." }),
      ]);
      expect(pipelines.stageThreads.sent).toEqual([]);
      const [restart] = pipelines.stageThreads.restarted;
      expect(restart?.handoverNote).toBeUndefined();
      expect(restart?.brief).toContain("It wrote no Handover note: check the worktree's diff");
    });

    it("corrects a handover the session wasn't asked for, never restarting", async () => {
      pipelines = await startPipelinesApplication([
        corrected(HANDING_OVER, aDoneResult("Added the dialog.")),
      ]);

      const taskId = await walkStages(pipelines, [implement]);

      expect(await outcomesOf(taskId)).toEqual([
        expect.objectContaining({ status: "done", summary: "Added the dialog." }),
      ]);
      expect(pipelines.stageThreads.restarted).toEqual([]);
      const [correction] = pipelines.stageThreads.sent;
      expect(correction?.text).toContain('status "handing_over" is only for when The Office asks');
    });

    it("hands the Stage's own limits, none for No limit, or else the Office defaults, to its Thread", async () => {
      pipelines = await startPipelinesApplication([
        anAgentSession(aDoneResult()),
        anAgentSession(aDoneResult()),
        anAgentSession(aDoneResult()),
      ]);
      pipelines.contextLimitDefaults.limits = { soft: 120_000, hard: 200_000 };

      await walkStages(pipelines, [
        anAgentStage("own", {
          contextLimits: { kind: "set", limits: { soft: 60_000, hard: 90_000 } },
        }),
        anAgentStage("none", { contextLimits: { kind: "none" } }),
        anAgentStage("defaults"),
      ]);

      expect(pipelines.stageThreads.requests.map(({ contextLimits }) => contextLimits)).toEqual([
        { soft: 60_000, hard: 90_000 },
        undefined,
        { soft: 120_000, hard: 200_000 },
      ]);
    });
  });

  // The walk holds the Task before such a Stage; the runner still refuses one let go meanwhile.
  it("fails the Stage, with no session, when nobody fills its Role", async () => {
    pipelines = await startPipelinesApplication();
    pipelines.people.people.delete("developer");
    if (implement.kind !== "agent") throw new Error("Implement is an Agent Stage.");
    const taskId = randomUUID();
    const { run } = startStageRun(
      {
        id: randomUUID(),
        taskId,
        stageKey: implement.key,
        carriedFailure: undefined,
        sentBack: undefined,
      },
      0,
      new Date(),
    );

    const outcome = await pipelines.app.get(AgentStageRunner).run({
      stage: implement,
      run,
      stages: [implement],
      earlierRuns: [],
      interruption: new StageRunInterruption(),
    });

    expect(outcome).toEqual({
      status: "failed",
      error: 'Nobody fills the Role "developer" this Stage needs: hire them on People.',
    });
    expect(pipelines.stageThreads.requests).toEqual([]);
  });

  it("briefs the Stage and words its message as the user saved their Prompt templates", async () => {
    // Texts of the test's own: every test file shares the database, where the runner reads them.
    pipelines = await startPipelinesApplicationWith(
      [{ provide: PromptTemplateRepository, useValue: new PromptTemplateRepositoryForTests() }],
      [anAgentSession(aDoneResult("Added the dialog.", "Left: the list's refresh."))],
    );
    const promptTemplates = pipelines.app.get(PromptTemplates);
    await promptTemplates.save(
      STAGE_BRIEF.key,
      "Task: {{title}} ({{projectName}}), on {{worktreeBranch}}.{{#hasDefinitionOfDone}} Done when:{{#definitionOfDone}} {{number}}) {{statement}}{{/definitionOfDone}}{{/hasDefinitionOfDone}}",
      ANN,
    );
    await promptTemplates.save(STAGE_MESSAGE.key, "Now: {{stageName}}. {{stageBrief}}", ANN);

    await walkStages(pipelines, [implement]);

    const [request] = pipelines.stageThreads.requests;
    expect(request?.record).toBe(
      "Task: Rename a device (Admin panel), on office/task. Done when: 1) The new name shows on the list 2) The rename persists",
    );
    expect(request?.work).toBe(
      "Now: Implement. Implement the Plan until the Definition of Done is met.",
    );
  });
});

describe("An Agent Stage's Office tools", () => {
  it("propose a Bug Task, and never create a Task", () => {
    expect(AGENT_STAGE_OFFICE_TOOLS).toContain("propose_bug_task");
    expect(AGENT_STAGE_OFFICE_TOOLS).not.toContain("create_task");
    expect(AGENT_STAGE_OFFICE_TOOLS).not.toContain("open_finding");
  });

  it("open a finding instead of proposing a Bug Task in a Routine's Task", async () => {
    pipelines = await startPipelinesApplication([anAgentSession(aDoneResult())]);

    await walkStages(pipelines, [implement], undefined, {
      routineRun: { publishing: "on-its-own" },
    });

    const [request] = pipelines.stageThreads.requests;
    expect(request?.session.officeTools).toEqual(ROUTINE_STAGE_OFFICE_TOOLS);
    expect(ROUTINE_STAGE_OFFICE_TOOLS).toContain("open_finding");
    expect(ROUTINE_STAGE_OFFICE_TOOLS).not.toContain("propose_bug_task");
  });

  it("offer choose_route, with the Routes out section, only to a Stage with choice rows", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult()),
    ]);
    const choosing = anAgentStage("review", {
      name: "Review",
      routes: [
        { to: null, condition: choiceCondition("nothing is left to do"), limit: null },
        plainRoute(null),
      ],
    });

    await walkStages(pipelines, [
      anAgentStage("implement", { name: "Implement", routes: [plainRoute("review")] }),
      choosing,
    ]);

    const [plain, withChoices] = pipelines.stageThreads.requests;
    expect(plain?.session.officeTools).not.toContain(CHOOSE_ROUTE_TOOL);
    expect(plain?.work).not.toContain("## Routes out");
    expect(withChoices?.session.officeTools).toEqual([
      ...AGENT_STAGE_OFFICE_TOOLS,
      CHOOSE_ROUTE_TOOL,
    ]);
    expect(withChoices?.work).toContain(
      "## Routes out\n\nBefore you end this Stage done, choose where the work goes next with choose_route",
    );
  });
});

describe("AgentStageRunner after the session", () => {
  it("ends the session, then commits the Stage's work with a message from its result and Handover note", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(
        aDoneResult("Added the rename dialog.\n\nIt saves on Enter.", "Left: the list's refresh."),
      ),
    ]);
    const sessionEndedAt: Record<string, boolean> = {};
    pipelines.git.observe = (call) => {
      const ended = pipelines.engine.sessions[0]?.received.some(({ step }) => step === "end");
      sessionEndedAt[call] = ended ?? false;
    };

    const taskId = randomUUID();
    const paths = ["src/rename-dialog.tsx", "src/rename-dialog.test.tsx"];
    pipelines.git.uncommitted.set(taskId, paths);

    await walkStages(pipelines, [implement], taskId);

    // The worktree goes as the Task ends Done, after the last Stage's session too.
    expect(sessionEndedAt).toEqual({
      head: true,
      commit: true,
      changesSoFar: false,
      removeWorktree: true,
    });
    expect(pipelines.stageThreads.sessionsEnded).toHaveLength(1);
    const [commit] = pipelines.git.commits;
    expect(commit).toEqual({
      taskId,
      message:
        "Implement: Rename a device\n\nAdded the rename dialog.\n\nIt saves on Enter.\n\nHandover note:\nLeft: the list's refresh.",
      commit: expect.any(String),
      paths,
    });
    const [run] = await runsOf(pipelines, taskId);
    expect(run?.headCommit).toBe(commit?.commit);
    expect(run?.changedFiles).toEqual(paths);
    expect(run?.outcome?.status).toBe("done");
  });

  it("starts the Task's first Stage on the fresh base, telling its Agent", async () => {
    pipelines = await startPipelinesApplication([anAgentSession(aDoneResult())]);
    const taskId = randomUUID();
    const commit = "b".repeat(40);
    pipelines.git.branchUpdates.set(taskId, { kind: "updated", commit });
    pipelines.git.unchanged.add(taskId);

    await walkStages(pipelines, [implement], taskId);

    const [run] = await runsOf(pipelines, taskId);
    expect(run?.headCommit).toBe(commit);
    // The base's merge isn't the Stage's own change.
    expect(run?.changedFiles).toEqual([]);
    expect(pipelines.stageThreads.requests[0]?.work).toContain("up to date with");
  });

  it("fails a Stage that moved HEAD with the reason, commits nothing, and starts no session on it after", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult("Committed it myself.", "Nothing is left.")),
    ]);
    const taskId = randomUUID();
    const branch = aTaskRecord().worktree.branch;
    pipelines.stageThreads.whileWorking = ({ stageName }) => {
      if (stageName === "Review") pipelines.git.move(taskId, { commit: "f".repeat(40), branch });
    };
    const review = goingBackOnFailure(anAgentStage("review", { name: "Review" }), "implement", 1);

    await walkStages(pipelines, [implement, review], taskId);

    const [implemented] = pipelines.git.commits;
    expect(pipelines.git.commits).toHaveLength(1);
    const [, moved, again] = await runsOf(pipelines, taskId);
    const error = `The Stage changed git itself: HEAD moved from ${implemented?.commit.slice(0, 8)} to ffffffff. Only The Office commits a Stage's work, so it stopped here without committing.`;
    expect(moved?.outcome).toEqual({ status: "failed", error, handoverNote: "Nothing is left." });
    expect(moved?.headCommit).toBe(implemented?.commit);
    expect(moved?.changedFiles).toEqual([]);
    expect(pipelines.stageThreads.ended[1]?.closing).toEqual({ kind: "failure", reason: error });
    expect(again?.stageKey).toBe("implement");
    expect(again?.outcome).toEqual({
      status: "failed",
      error: `The Task's worktree isn't where The Office left it: HEAD moved from ${implemented?.commit.slice(0, 8)} to ffffffff. The Stage didn't start.`,
      branchMoved: true,
    });
    expect(again?.changedFiles).toEqual([]);
    expect(pipelines.stageThreads.requests).toHaveLength(2);
  });
});

describe("An Agent Stage with Merge the base first", () => {
  const resolve = anAgentStage("resolve", {
    name: "Resolve",
    brief: "Keep what both sides meant.",
    mergeBaseFirst: true,
  });
  const MERGED = "d".repeat(40);

  it("leaves the conflicts for its Agent, its Brief naming the base and each file on top of the Stage's own, then commits the merge", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult("Kept both renames.")),
    ]);
    const taskId = randomUUID();
    pipelines.publishing.resolveStarts.push({
      kind: "conflicted",
      base: { remote: "origin", branch: "main" },
      conflictedFiles: ["src/index.ts", "src/rename.ts"],
    });

    await walkStages(pipelines, [implement, resolve], taskId);

    const work = pipelines.stageThreads.requests.at(-1)?.work;
    expect(work).toContain(
      "Keep what both sides meant.\n\nThe Task's branch conflicts with main as it now is, which other work moved on. The Office merged main into the branch and left the conflicts in these files:\n\n- src/index.ts\n- src/rename.ts\n",
    );
    expect(pipelines.publishing.resolveCalls).toEqual([
      { call: "start", taskId },
      { call: "finish", taskId },
    ]);
    const [, resolved] = await runsOf(pipelines, taskId);
    expect(resolved?.outcome?.status).toBe("done");
    expect(resolved?.headCommit).toBe(RESOLVED_COMMIT);
  });

  it("commits a clean merge at once and still runs its Agent, whose Brief says the base came in cleanly", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult("Nothing to fix.")),
    ]);
    const taskId = randomUUID();
    pipelines.publishing.resolveStarts.push({
      kind: "merged",
      base: { remote: "origin", branch: "main" },
      commit: MERGED,
    });
    pipelines.stageThreads.whileWorking = ({ stageName }) => {
      if (stageName === "Resolve") pipelines.git.unchanged.add(taskId);
    };

    await walkStages(pipelines, [implement, resolve], taskId);

    expect(pipelines.stageThreads.requests).toHaveLength(2);
    expect(pipelines.stageThreads.requests.at(-1)?.work).toContain(
      "Keep what both sides meant.\n\nThe Office merged main into the Task's branch as the Stage started, and it came in cleanly, with no conflict: the merge is committed already.",
    );
    expect(pipelines.publishing.resolveCalls).toEqual([{ call: "start", taskId }]);
    const [, resolved] = await runsOf(pipelines, taskId);
    expect(resolved?.outcome).toMatchObject({ status: "done", summary: "Nothing to fix." });
    expect(resolved?.headCommit).toBe(MERGED);
  });

  it("fails the Stage when a conflict marker is left, naming the file, and commits nothing", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult("Resolved it.")),
    ]);
    pipelines.publishing.resolveEnds.push({ kind: "markers-left", files: ["src/index.ts"] });

    const taskId = await walkStages(pipelines, [implement, resolve]);

    const [implemented, resolved] = await runsOf(pipelines, taskId);
    expect(resolved?.outcome).toMatchObject({
      status: "failed",
      error:
        "These files still hold conflict markers, so The Office didn't commit the merge:\n- src/index.ts",
    });
    expect(resolved?.headCommit).toBe(implemented?.headCommit);
  });

  it("brought back by a Script Stage's failure, merges only what the base gained since and briefs its Agent with the failure", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult("Kept both renames.")),
      anAgentSession(aDoneResult("Fixed the rename's test.")),
    ]);
    pipelines.commands.commandRuns.push([failing, failing], [passing]);
    // Nothing new on the base: the merge leaves the branch where the committed merge is.
    pipelines.publishing.resolveStarts.push(
      {
        kind: "conflicted",
        base: { remote: "origin", branch: "main" },
        conflictedFiles: ["src/index.ts"],
      },
      { kind: "merged", base: { remote: "origin", branch: "main" }, commit: RESOLVED_COMMIT },
    );

    const taskId = await walkStages(pipelines, [
      implement,
      resolve,
      goingBackOnFailure(aScriptStage("test"), "resolve", 1),
    ]);

    expect(pipelines.publishing.resolveCalls.map(({ call }) => call)).toEqual([
      "start",
      "finish",
      "start",
    ]);
    const again = pipelines.stageThreads.requests.at(-1)?.work;
    expect(again).toContain(
      "Keep what both sides meant.\n\nThe Project's Test failed after The Office merged the base branch into the Task's branch.",
    );
    expect(again).not.toContain("came in cleanly");
    expect(again).not.toContain("left the conflicts in these files");
    const runs = await runsOf(pipelines, taskId);
    expect(runs.map(({ stageKey, outcome }) => [stageKey, outcome?.status])).toEqual([
      ["implement", "done"],
      ["resolve", "done"],
      ["test", "failed"],
      ["resolve", "done"],
      ["test", "done"],
    ]);
  });
});
