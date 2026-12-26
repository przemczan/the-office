import type { ExperimentTries, ExperimentTryTaskDraft } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { experimentsApp } from "../../experiments-app.fixtures.js";

const office = experimentsApp();
const { send, called, startedTrying, ended, checkouts, tasks } = office;

/** Try 1 is kept at 8, try 2 undone at 9, try 3 kept at 6, from 10 at the start. */
async function threeTries(): Promise<string> {
  // The start twice, try 1, the best again before it is kept, try 2, try 3 and the best again.
  checkouts.outputs.set("run test", [
    "score: 10s",
    "score: 10s",
    "score: 8s",
    "score: 10s",
    "score: 9s",
    "score: 6s",
    "score: 8s",
  ]);
  const id = await startedTrying({ tries: 3 });
  await ended(id);
  return id;
}

async function draftOf(id: string, number: number): Promise<ExperimentTryTaskDraft> {
  const response = await send("GET", `/experiments/${id}/tries/${number}/task-draft`);
  expect(response.status).toBe(200);
  return (await response.json()) as ExperimentTryTaskDraft;
}

describe("a Task from a try", () => {
  it("fills in the goal, the scores, the change, its reason and what was kept before it", async () => {
    const id = await threeTries();
    const draft = await draftOf(id, 3);
    expect(draft).toMatchObject({
      title: "Change 3",
      baseBranch: "main",
      newCommits: 0,
      conflictedFiles: [],
      whyUndone: null,
      keptBefore: 1,
    });
    expect(draft.description).toBe(
      [
        "Make them faster.",
        `The Experiment [Faster unit tests](/work/experiments/${id}) scored this change 6s, from 10s at the start (40% lower).`,
        "The change (try 3): Change 3",
        "It should help.",
        "It also holds, from earlier tries:\n- Try 1: Change 1",
        "Measured on the base branch at commit c0ffee, where the Experiment started.",
      ].join("\n\n"),
    );
  });

  it("warns of an undone try and of a base branch the change no longer fits", async () => {
    const id = await threeTries();
    checkouts.fit = { baseBranch: "main", newCommits: 34, conflictedFiles: ["src/a.ts"] };
    const draft = await draftOf(id, 2);
    expect(draft).toMatchObject({ newCommits: 34, conflictedFiles: ["src/a.ts"] });
    expect(draft.whyUndone).toContain("The score didn't improve");
  });

  it("keeps the change for the Task's branch, and shows the Task on its try", async () => {
    const id = await threeTries();
    const response = await send("POST", `/experiments/${id}/tries/3/task`, { title: "Faster" });
    expect(response.status).toBe(201);
    const task = (await response.json()) as { id: string };
    expect(task).toEqual({ id: task.id, title: "Faster", state: "backlog" });
    expect(tasks.made).toMatchObject([
      { projectId: office.projectId, number: 3, by: { kind: "user" }, experiment: { id } },
    ]);
    expect(tasks.made[0]?.description).toContain("Change 3");
    expect([...checkouts.startingChanges]).toEqual([
      [task.id, { startedFrom: "c0ffee", commit: "try-3" }],
    ]);
    const { tries } = (await (
      await send("GET", `/experiments/${id}/tries`)
    ).json()) as ExperimentTries;
    expect(tries.map((each) => each.task)).toEqual([null, null, task]);
  });

  it("makes one Task at a time, and another once that one is Dropped", async () => {
    const id = await threeTries();
    const path = `/experiments/${id}/tries/1/task`;
    expect((await send("POST", path, {})).status).toBe(201);
    const again = await send("POST", path, {});
    expect(again.status).toBe(422);
    expect(((await again.json()) as { message: string }).message).toContain("has a Task already");
    tasks.drop();
    expect((await send("POST", path, {})).status).toBe(201);
  });

  it("leaves no change behind when the Task is refused", async () => {
    const id = await threeTries();
    expect((await send("POST", `/experiments/${id}/tries/1/task`, { title: "" })).status).toBe(422);
    expect(checkouts.startingChanges.size).toBe(0);
  });

  it("is refused for a try with no score, and for no try", async () => {
    checkouts.outputs.set("run test", ["score: 10", "score: 10", "nothing"]);
    const id = await startedTrying({ tries: 1 });
    await ended(id);
    expect((await send("GET", `/experiments/${id}/tries/1/task-draft`)).status).toBe(422);
    expect((await send("POST", `/experiments/${id}/tries/9/task`, {})).status).toBe(404);
  });

  it("is an Agent's too, whose refusals are answered in words", async () => {
    const id = await threeTries();
    const made = await called("create_task_from_try", { experimentId: id, number: 1 });
    expect(made.isError).toBe(false);
    expect(made.text).toContain("Made the Task Change 1");
    expect(tasks.made[0]?.by).toMatchObject({ kind: "person", roleKey: "cto" });
    expect(await called("create_task_from_try", { experimentId: id, number: 9 })).toEqual({
      text: "The Experiment has no try 9.",
      isError: true,
    });
  });

  it("loses only its link when the Experiment is removed", async () => {
    const id = await threeTries();
    expect((await send("DELETE", `/experiments/${id}`)).status).toBe(204);
    expect(tasks.forgotten).toEqual([id]);
  });
});
