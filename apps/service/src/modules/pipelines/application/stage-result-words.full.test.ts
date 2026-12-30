import { describe, expect, it } from "vitest";
import type { Stage } from "../domain/stage.js";
import type { StageRun } from "../domain/stage-run.js";
import type { StageRunRepository } from "../ports/stage-run-repository.js";
import type { TaskStagesRepository } from "../ports/task-stages-repository.js";
import { StageResultWords } from "./stage-result-words.js";
import { promptTemplatesFor } from "../../prompt-templates/index.fixtures.js";
import { PIPELINES_PROMPT_TEMPLATES } from "../domain/pipelines-prompt-templates.js";

const promptTemplates = await promptTemplatesFor(PIPELINES_PROMPT_TEMPLATES);

const stages = [
  { key: "implement", kind: "agent", name: "Implement", role: "oscar" },
  { key: "review", kind: "agent", name: "Review", role: "rui" },
  { key: "gate", kind: "gate", name: "Gate" },
] as unknown as readonly Stage[];

const ENDED_AT = new Date("2026-03-01T10:00:00Z");

function aRun(stageKey: string, summary: string, handoverNote: string, id = "run"): StageRun {
  const outcome = { status: "done", summary, handoverNote };
  return { id, stageKey, outcome, decisions: [], endedAt: ENDED_AT } as unknown as StageRun;
}

function wordsOf(runs: readonly StageRun[]): StageResultWords {
  return new StageResultWords(
    { list: () => Promise.resolve(runs) } as unknown as StageRunRepository,
    { find: () => Promise.resolve({ stages }) } as unknown as TaskStagesRepository,
    promptTemplates,
  );
}

describe("StageResultWords.outlinesOf", () => {
  it("outlines each Task in the order asked, its Stages read together, none for one without", async () => {
    const asked: (readonly string[])[] = [];
    const run = { ...aRun("review", "Looks right.", ""), taskId: "t2", number: 1 };
    const words = new StageResultWords(
      { listOfTasks: () => Promise.resolve([run]) } as unknown as StageRunRepository,
      {
        findAll: (taskIds: readonly string[]) => {
          asked.push(taskIds);
          return Promise.resolve([{ taskId: "t2", stages }]);
        },
      } as unknown as TaskStagesRepository,
      promptTemplates,
    );

    const outlines = await words.outlinesOf(["t1", "t2"]);

    expect(asked).toEqual([["t1", "t2"]]);
    expect(outlines).toMatchObject([
      { taskId: "t1", stages: undefined, runs: [] },
      { taskId: "t2", stages: ["Implement", "Review", "Gate"], runs: [{ stageName: "Review" }] },
    ]);
  });
});

describe("a Task's Stage results, for a person's Thread", () => {
  it("words every run's result and keeps only the person's Handover notes", async () => {
    const words = wordsOf([
      aRun("implement", "Fixed it.", "Left: the logout page."),
      aRun("review", "Looks right.", "Left: nothing."),
    ]);

    await expect(words.of("task", "oscar")).resolves.toEqual({
      lines: [
        "- Implement (Agent Stage): done. Fixed it.",
        "- Review (Agent Stage): done. Looks right.",
      ],
      handoverNotes: ["Left: the logout page."],
    });
  });

  it("gives every Handover note for the whole Task, with its Stage run, Stage and Role", async () => {
    const words = wordsOf([
      aRun("implement", "Fixed it.", "Left: the logout page.", "run-1"),
      aRun("review", "Looks right.", "Left: nothing.", "run-2"),
      aRun("implement", "Fixed the review's finding.", "Left: none.", "run-3"),
    ]);

    await expect(words.ofTask("task")).resolves.toEqual({
      lines: [
        "- Implement (Agent Stage): done. Fixed it.",
        "- Review (Agent Stage): done. Looks right.",
        "- Implement (Agent Stage): done. Fixed the review's finding.",
      ],
      handoverNotes: [
        {
          stageRunId: "run-1",
          stageName: "Implement",
          roleKey: "oscar",
          note: "Left: the logout page.",
          endedAt: ENDED_AT,
        },
        {
          stageRunId: "run-2",
          stageName: "Review",
          roleKey: "rui",
          note: "Left: nothing.",
          endedAt: ENDED_AT,
        },
        {
          stageRunId: "run-3",
          stageName: "Implement",
          roleKey: "oscar",
          note: "Left: none.",
          endedAt: ENDED_AT,
        },
      ],
    });
  });

  it("is empty before any Stage ran", async () => {
    await expect(wordsOf([]).ofTask("task")).resolves.toEqual({ lines: [], handoverNotes: [] });
    await expect(wordsOf([]).of("task", "oscar")).resolves.toEqual({
      lines: [],
      handoverNotes: [],
    });
  });
});
