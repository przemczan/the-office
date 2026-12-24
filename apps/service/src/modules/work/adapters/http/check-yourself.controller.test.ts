import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { taskSchema, workRefusalSchema } from "@the-office/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ANOTHER_SIGNED_IN_FOR_TESTS,
  signedInAs,
} from "../../../../platform/http/signed-in-requests.fixtures.js";
import { TaskService } from "../../application/task-service.js";
import {
  checkYourselfHttp,
  OUT_OF_REACH,
  parsed,
  YOURS,
} from "../../check-yourself.controller.fixtures.js";
import { ANN_LEE } from "../../domain/work.fixtures.js";
import {
  startWorkApplication,
  webEventsOf,
  type WorkApplication,
} from "../../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;
const http = checkYourselfHttp(() => work);

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-check-yourself-"));
  work = await startWorkApplication(officeData);
});

afterAll(async () => {
  await work.app.close();
  await rm(officeData, { recursive: true, force: true });
});

function aProjectId(): string {
  return `project-${randomUUID()}`;
}

describe("a Done Task's Check yourself list", () => {
  it("is saved with the move to Done, in the Definition of Done's order", async () => {
    const taskId = await http.aDoneTask(aProjectId());

    expect((await work.app.get(TaskService).read(taskId)).state).toBe("done");
    expect(await http.listOf(taskId)).toEqual({
      statements: [
        { ...YOURS, why: null, ticked: null, bugTask: null },
        { ...OUT_OF_REACH, ticked: null, bugTask: null },
      ],
      checked: 0,
    });
  });

  it("keeps the first tick's user and time until it is unticked, telling the web of each change", async () => {
    const taskId = await http.aDoneTask(aProjectId());
    work.published.length = 0;

    const ticked = await parsed(await http.tick(taskId, 2, true));
    const again = await parsed(
      await http.tick(taskId, 2, true, signedInAs(ANOTHER_SIGNED_IN_FOR_TESTS)),
    );
    const unticked = await parsed(await http.tick(taskId, 2, false));

    expect(ticked.checked).toBe(1);
    expect(ticked.statements[0]?.ticked).toEqual({
      by: ANN_LEE.kind === "user" ? ANN_LEE.user : null,
      at: expect.any(String),
    });
    expect(ticked.statements[1]?.ticked).toBeNull();
    expect(again).toEqual(ticked);
    expect(unticked.checked).toBe(0);
    expect(unticked.statements[0]?.ticked).toBeNull();
    const changed = { type: "task.check-yourself-changed", taskId };
    expect(webEventsOf(work)).toEqual([changed, changed]);
  });

  it("opens one Bug Task from a statement, holding it and its why and linked back both ways", async () => {
    const projectId = aProjectId();
    const taskId = await http.aDoneTask(projectId);
    work.published.length = 0;

    const response = await http.openBugTask(taskId, 4);

    expect(response.status).toBe(200);
    const bug = taskSchema.parse(await response.json());
    expect(bug).toMatchObject({
      title: "Not met: The banner shows on the live site.",
      projectId,
      state: "backlog",
      kind: "bug",
      priority: "normal",
      causedBy: taskId,
      foundWhileWorkingOn: taskId,
    });
    expect(bug.description).toBe(
      [
        `This statement of the Definition of Done of "Offline banner" isn't met:`,
        "> The banner shows on the live site.",
        "Why it was left to the user to check:",
        "> No session reaches the live site.",
      ].join("\n\n"),
    );
    expect((await http.listOf(taskId)).statements.map(({ bugTask }) => bugTask)).toEqual([
      null,
      { id: bug.id, title: bug.title },
    ]);
    expect(webEventsOf(work)).toContainEqual({ type: "task.check-yourself-changed", taskId });
  });

  it("refuses a second Bug Task, naming the first, also for two calls at once", async () => {
    const projectId = aProjectId();
    const taskId = await http.aDoneTask(projectId);

    const responses = await Promise.all([http.openBugTask(taskId, 2), http.openBugTask(taskId, 2)]);
    responses.push(await http.openBugTask(taskId, 2));

    const opened = responses.filter(({ status }) => status === 200);
    const refused = responses.filter(({ status }) => status === 422);
    expect([opened.length, refused.length]).toEqual([1, 2]);
    const bug = taskSchema.parse(await opened[0]!.json());
    for (const refusal of refused) {
      expect(workRefusalSchema.parse(await refusal.json()).reasons).toEqual([
        `A Bug Task was already opened from this statement: "${bug.title}" (Task ${bug.id}).`,
      ]);
    }
    const inProject = await work.app.get(TaskService).inProject(projectId);
    expect(inProject.filter(({ kind }) => kind === "bug").map(({ id }) => id)).toEqual([bug.id]);
  });

  it("refuses a tick and a Bug Task for a statement not on the list", async () => {
    const taskId = await http.aDoneTask(aProjectId());

    for (const response of [await http.tick(taskId, 1, true), await http.openBugTask(taskId, 1)]) {
      expect(response.status).toBe(422);
      expect(workRefusalSchema.parse(await response.json()).reasons).toEqual([
        "Statement 1 isn't on the Task's Check yourself list.",
      ]);
    }
  });
});
