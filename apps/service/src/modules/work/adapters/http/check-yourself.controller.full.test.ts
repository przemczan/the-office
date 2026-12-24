import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OPEN_BUG_TASK_FROM_STATEMENT_ACTION, taskSchema } from "@the-office/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { TaskService } from "../../application/task-service.js";
import {
  checkYourselfHttp,
  OUT_OF_REACH,
  parsed,
  YOURS,
} from "../../check-yourself.controller.fixtures.js";
import { TaskPaused } from "../../domain/task-events.js";
import { TaskRepository } from "../../ports/task-repository.js";
import { SessionPeopleForTests } from "../../ports/work-ports.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../../work-application.fixtures.js";
import { READ_TASK } from "../office-tools/work-office-tools.js";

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

const NO_LIST = { statements: [], checked: 0 };
const CTO_SESSION = "cto-session";

function callTool(name: string, input: Record<string, unknown>) {
  work.app.get(SessionPeopleForTests).people.set(CTO_SESSION, "cto");
  const [tool] = work.app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
  if (!tool) throw new Error(`No Office tool ${name}.`);
  return tool.run(input, anOfficeToolCall(CTO_SESSION));
}

describe("a Check yourself list's edges", () => {
  it("leaves the Task as it was, with no list, when saving the list fails", async () => {
    const taskId = await http.aStartedTask(aProjectId());

    await expect(
      work.app.get(TaskService).complete(taskId, [YOURS, { ...OUT_OF_REACH, number: 2 }]),
    ).rejects.toThrow(/check_yourself_statements/);

    expect((await work.app.get(TaskService).read(taskId)).state).toBe("in-progress");
    expect(await http.listOf(taskId)).toEqual(NO_LIST);
  });

  it("keeps no list for a Task held Paused as its Pipeline ended", async () => {
    const taskId = await http.aStartedTask(aProjectId());
    await work.app.get(TaskRepository).update(taskId, (task) => ({
      task: { ...task, state: "paused" },
      event: new TaskPaused(taskId, task.state),
    }));

    const task = await work.app.get(TaskService).complete(taskId, [YOURS]);

    expect(task.state).toBe("paused");
    expect(await http.listOf(taskId)).toEqual(NO_LIST);
  });

  it("is ticked on an archived Task too", async () => {
    const taskId = await http.aDoneTask(aProjectId());
    expect((await sendJson(work, "POST", `/tasks/${taskId}/archive`)).status).toBe(200);

    expect((await parsed(await http.tick(taskId, 4, true))).checked).toBe(1);
  });

  it("is empty for a Task with none, and there is none of an unknown Task", async () => {
    const unknown = randomUUID();

    expect(await http.listOf(await http.aStartedTask(aProjectId()))).toEqual(NO_LIST);
    const responses = [
      await sendJson(work, "GET", `/tasks/${unknown}/check-yourself`),
      await http.tick(unknown, 2, true),
      await http.openBugTask(unknown, 2),
    ];
    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404]);
  });

  it("is in the record read_task answers, and its tool opens a Bug Task as the person", async () => {
    const taskId = await http.aDoneTask(aProjectId());
    const before = await callTool(READ_TASK, { taskId: await http.aStartedTask(aProjectId()) });
    const { statements } = await parsed(await http.tick(taskId, 2, true));

    const opened = await callTool(OPEN_BUG_TASK_FROM_STATEMENT_ACTION.name, { taskId, number: 4 });

    const bugId = (await http.listOf(taskId)).statements[1]?.bugTask?.id;
    expect(opened).toEqual({
      text: `Opened the Bug Task "Not met: The banner shows on the live site." (Task ${bugId}) in Backlog from statement 4.`,
      isError: false,
    });
    const bug = taskSchema.parse(await (await sendJson(work, "GET", `/tasks/${bugId}`)).json());
    expect(bug.createdBy).toMatchObject({ kind: "person", roleKey: "cto" });
    expect((await callTool(READ_TASK, { taskId })).text).toContain(
      [
        "",
        "Check yourself, 1 of 2 checked:",
        "- Statement 2: You check: the banner reads well on a phone.",
        "  Left to the user: the user's own to check",
        `  Checked by the user Ann Lee on ${statements[0]?.ticked?.at}`,
        "- Statement 4: The banner shows on the live site.",
        "  Left to the user: Out of reach of the Agents: No session reaches the live site.",
        "  Not checked yet",
        `  Bug Task opened from it: Not met: The banner shows on the live site. (Task ${bugId})`,
        "",
      ].join("\n"),
    );
    expect(before.text).not.toContain("Check yourself");
  });
});
