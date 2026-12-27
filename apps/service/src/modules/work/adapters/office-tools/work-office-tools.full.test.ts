import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CAPTURE_IDEA_TOOL } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { toolBehind } from "../../../../platform/events/tool-behind.js";
import { TaskCreated } from "../../domain/task-events.js";
import { AttachmentService } from "../../application/attachment-service.js";
import { IdeaService } from "../../application/idea-service.js";
import { InitiativeService } from "../../application/initiative-service.js";
import { TaskRecords } from "../../application/task-records.js";
import { TaskService } from "../../application/task-service.js";
import type { Task } from "../../domain/task.js";
import type { AttachmentOwner } from "../../domain/attachment.js";
import { shapingOpeningOf, SHAPING_THREAD_TITLE } from "../../domain/shaping.js";
import { defaultWorkPrompts } from "../../domain/work-prompt-templates.fixtures.js";
import {
  IdeaCardsForTests,
  InitiativeThreadsForTests,
  KnownPeopleForTests,
  SessionInitiativesForTests,
  SessionTasksForTests,
  UNKNOWN_PROJECT,
  UNKNOWN_SESSION,
} from "../../ports/work-ports.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../../work-application.fixtures.js";
import { inArray } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { AttachmentFiles } from "../../ports/attachment-files.js";
import { AttachmentRepository } from "../../ports/attachment-repository.js";
import { aPdf } from "../pdf/pdf.fixtures.js";
import { aZip } from "../zip/zip.fixtures.js";
import { attachments as attachmentRows } from "../postgres/work.schema.js";
import {
  INITIATIVE_PLANNING_OFFICE_TOOLS,
  SHAPING_OFFICE_TOOLS,
} from "../conversations/initiative-thread-records.js";
import { PLANNING_OFFICE_TOOLS } from "../conversations/task-thread-records.js";
import { READ_INITIATIVE } from "./shaping-office-tools.js";
import {
  CREATE_INITIATIVE,
  CREATE_TASK,
  ATTACHMENT_ANSWER_BUDGET,
  LIST_IDEAS,
  LIST_ROADMAPS,
  LIST_TASKS,
  READ_ATTACHMENT,
  READ_IDEA,
  READ_ROADMAP,
  READ_TASK,
} from "./work-office-tools.js";
import { RoadmapService } from "../../application/roadmap-service.js";
import { WaitService } from "../../application/wait-service.js";
import { anOfficeToolCall } from "../../../engine/index.fixtures.js";
import { ANN_LEE, anInitiative, BEN_ITO } from "../../domain/work.fixtures.js";
import { RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";

const CREATED_INITIATIVE_SHAPING_OPENING = shapingOpeningOf(
  defaultWorkPrompts(),
  anInitiative({ originIdeaId: undefined }),
);

/** The Role holding Shapes Initiatives unless a test moves it. */
const CTO = "cto";

let officeData: string;
let work: WorkApplication;
/** The test's own Project: every test file shares the database. */
let projectId: string;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-work-tools-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(officeData);
  projectId = `project-${randomUUID()}`;
});

afterEach(async () => {
  await work.app.close();
});

/** Calls the Office tool as a chat session of the Planner would. */
function call(name: string, input: Record<string, unknown>, sessionId = "planner-session") {
  const [tool] = work.app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
  if (!tool) throw new Error(`No Office tool ${name}.`);
  return tool.run(input, anOfficeToolCall(sessionId));
}

/** The test's Project's one Task, read whole. */
async function theProjectsTask(): Promise<Task | undefined> {
  const tasks = work.app.get(TaskService);
  const [task] = await tasks.inProject(projectId);
  return task && tasks.read(task.id);
}

describe("capture_idea", () => {
  it("captures an Idea in the name of the person in the session", async () => {
    const result = await call(CAPTURE_IDEA_TOOL, {
      title: "Export usage as CSV",
      notes: "For the accountant.",
      projectId,
    });

    expect(result.isError).toBe(false);
    const [idea] = (await work.app.get(IdeaService).list()).filter(
      (candidate) => candidate.projectId === projectId,
    );
    expect(idea).toMatchObject({
      title: "Export usage as CSV",
      notes: "For the accountant.",
      state: "new",
      capturedBy: { kind: "person", roleKey: "planner" },
    });
    expect(result.text).toBe(
      `Captured the Idea "Export usage as CSV" (Idea ${idea?.id}), in the Project ${projectId}. Its card is in this Thread, for the user to plan it from.`,
    );
  });

  it("posts the Idea's card in the chat it was captured in", async () => {
    await call(CAPTURE_IDEA_TOOL, { title: "Weekly usage summary", projectId });

    const [idea] = (await work.app.get(IdeaService).list()).filter(
      (candidate) => candidate.projectId === projectId,
    );
    expect(work.app.get(IdeaCardsForTests).posted).toEqual([
      { sessionId: "planner-session", ideaId: idea?.id },
    ]);
  });

  it("captures one Office-wide, and refuses one without a title with the reason", async () => {
    const officeWide = await call(CAPTURE_IDEA_TOOL, { title: "Nightly updates" });
    const blank = await call(CAPTURE_IDEA_TOOL, { title: " " });

    expect(officeWide.text).toMatch(
      /^Captured the Idea "Nightly updates" \(Idea .+\), Office-wide\. Its card/,
    );
    expect(blank).toEqual({ text: "Give the Idea a title.", isError: true });
  });

  it("refuses a session nobody keeps, with no card", async () => {
    const result = await call(CAPTURE_IDEA_TOOL, { title: "Anything" }, UNKNOWN_SESSION);

    expect(result).toEqual({
      text: "The Office doesn't know whose session this is.",
      isError: true,
    });
    expect(work.app.get(IdeaCardsForTests).posted).toEqual([]);
  });
});

async function aRoadmap() {
  const { roadmap } = await work.app.get(RoadmapService).create(
    {
      name: `Family v1 ${randomUUID()}`,
      goal: "A family can use it daily",
      projectIds: [projectId],
    },
    ANN_LEE,
  );
  return roadmap;
}

async function projectIdeas() {
  return (await work.app.get(IdeaService).list()).filter((idea) => idea.projectId === projectId);
}

describe("capture_idea into a Roadmap", () => {
  it("puts the Idea last in the Roadmap with the Ideas and Initiatives it waits for, and names them", async () => {
    const roadmap = await aRoadmap();
    const sync = await work.app
      .get(IdeaService)
      .capture({ title: "Sync", notes: "", projectId }, ANN_LEE);
    await work.app.get(RoadmapService).addItem(roadmap.id, sync.id, ANN_LEE);
    const { initiative: accounts } = await work.app
      .get(InitiativeService)
      .create({ name: `Accounts ${randomUUID()}`, outcome: "Everyone signs in." }, ANN_LEE);

    const result = await call(CAPTURE_IDEA_TOOL, {
      title: "Sharing",
      projectId,
      roadmapId: roadmap.id,
      waitsFor: [sync.id, accounts.id],
    });

    const sharing = (await projectIdeas()).find(({ title }) => title === "Sharing");
    expect(result).toEqual({
      text: `Captured the Idea "Sharing" (Idea ${sharing?.id}), in the Project ${projectId}, last in the Roadmap "${roadmap.name}" (Roadmap ${roadmap.id}), waiting for the Idea "Sync" (Idea ${sync.id}) and the Initiative "${accounts.name}" (Initiative ${accounts.id}). Its card is in this Thread, for the user to plan it from.`,
      isError: false,
    });
    const read = await work.app.get(RoadmapService).read(roadmap.id);
    expect(read.view.items.map(({ record }) => record.id)).toEqual([sync.id, sharing?.id]);
    const { waitsFor } = await work.app.get(WaitService).waitsOf(sharing?.id ?? "");
    expect(waitsFor.map(({ id }) => id).toSorted()).toEqual([sync.id, accounts.id].toSorted());
    const history = await work.app.get(IdeaService).history(sharing?.id ?? "");
    expect(history.map(({ kind }) => kind)).toEqual(["captured", "roadmap", "wait", "wait"]);
    expect(work.app.get(IdeaCardsForTests).posted).toEqual([
      { sessionId: "planner-session", ideaId: sharing?.id },
    ]);
  });

  it("refuses an unknown Roadmap, an unknown or Dropped wait with every reason, saving nothing", async () => {
    const ideas = work.app.get(IdeaService);
    const dropped = await ideas.capture({ title: "Old plan", notes: "", projectId }, ANN_LEE);
    await ideas.drop(dropped.id, { kind: "user", user: null });
    const unknownRoadmap = randomUUID();
    const unknownRecord = randomUUID();
    const waitsBefore = (await work.app.get(WaitService).waits()).waits.length;

    const result = await call(CAPTURE_IDEA_TOOL, {
      title: "Sharing",
      projectId,
      roadmapId: unknownRoadmap,
      waitsFor: [unknownRecord, dropped.id],
    });

    expect(result).toEqual({
      text: [
        `There is no Roadmap "${unknownRoadmap}".`,
        `There is no Idea or Initiative "${unknownRecord}".`,
        "Old plan is Dropped, so it holds nothing back.",
      ].join(" "),
      isError: true,
    });
    expect((await projectIdeas()).map(({ title }) => title)).toEqual(["Old plan"]);
    expect((await work.app.get(WaitService).waits()).waits).toHaveLength(waitsBefore);
    expect(work.app.get(IdeaCardsForTests).posted).toEqual([]);
  });

  it("refuses an archived Roadmap, and a good wait beside it isn't saved either", async () => {
    const roadmap = await aRoadmap();
    await work.app.get(RoadmapService).archive(roadmap.id, ANN_LEE);
    const sync = await work.app
      .get(IdeaService)
      .capture({ title: "Sync", notes: "", projectId }, ANN_LEE);

    const result = await call(CAPTURE_IDEA_TOOL, {
      title: "Sharing",
      projectId,
      roadmapId: roadmap.id,
      waitsFor: [sync.id],
    });

    expect(result).toEqual({
      text: `The Roadmap ${roadmap.name} is archived: restore it first.`,
      isError: true,
    });
    expect((await projectIdeas()).map(({ title }) => title)).toEqual(["Sync"]);
    expect((await work.app.get(WaitService).waitsOf(sync.id)).waitingForIt).toEqual([]);
    expect((await work.app.get(RoadmapService).read(roadmap.id)).view.items).toEqual([]);
  });

  it("captures as a plain capture with an empty list of waits and no Roadmap", async () => {
    const result = await call(CAPTURE_IDEA_TOOL, {
      title: "Nightly backups",
      projectId,
      waitsFor: [],
    });

    const [idea] = await projectIdeas();
    expect(result.text).toBe(
      `Captured the Idea "Nightly backups" (Idea ${idea?.id}), in the Project ${projectId}. Its card is in this Thread, for the user to plan it from.`,
    );
  });
});

describe("create_task", () => {
  it("tells of the new Task within the call, so the Shelf tool behind it is known", async () => {
    const behind: unknown[] = [];
    work.app.get(EventBus).subscribe(TaskCreated, () => void behind.push(toolBehind()));
    const startedByTool = {
      toolId: "tool-1",
      questionId: "question-1",
      name: "Morning report",
      version: 3,
    };
    const ruling = { rule: () => Promise.resolve({ kind: "run" as const, startedByTool }) };
    const [tool] = work.app.get(OfficeToolRegistry).named([CREATE_TASK], ruling);
    const input = { title: "Update Vite", description: "", projectId, kind: "chore" };

    const { isError } = await tool!.run(input, anOfficeToolCall("planner-session"));

    expect(isError).toBe(false);
    expect(behind).toEqual([startedByTool]);
    const inProject = await work.app.get(TaskService).inProject(projectId);
    const made = inProject.find(({ title }) => title === "Update Vite");
    expect(made?.createdBy).toMatchObject({
      afterTool: { toolId: "tool-1", name: "Morning report", version: 3 },
    });
    expect((await call(READ_TASK, { taskId: made?.id })).text).toContain(
      "after a question the tool Morning report put to them",
    );
  });

  it("creates a Task in Backlog in the person's name, with no Pipeline yet", async () => {
    const result = await call(CREATE_TASK, { title: "Fix the login redirect", projectId });

    const task = await theProjectsTask();
    expect(task).toMatchObject({
      title: "Fix the login redirect",
      description: "",
      state: "backlog",
      priority: "normal",
      pipelineId: undefined,
      createdBy: { kind: "person", roleKey: "planner" },
    });
    expect(result).toEqual({
      text: `Created the Task "Fix the login redirect" (Task ${task?.id}) in Backlog in ${projectId}, with no Pipeline yet: the Planner proposes one, or the user chooses one.`,
      isError: false,
    });
  });

  it("saves the Description the person gives, trimmed", async () => {
    await call(CREATE_TASK, {
      title: "Remember the last Project",
      description: "  The Add Task form should start on the Project I used last.\n",
      projectId,
    });

    const task = await theProjectsTask();
    expect(task?.description).toBe("The Add Task form should start on the Project I used last.");
  });

  it("refuses a Project The Office doesn't know, with every reason", async () => {
    const result = await call(CREATE_TASK, { title: "", projectId: UNKNOWN_PROJECT });

    expect(result).toEqual({
      text: `Give the Task a title. There is no Project "${UNKNOWN_PROJECT}".`,
      isError: true,
    });
  });

  it("takes an optional Plan, with its files and estimate, and an optional Definition of Done", () => {
    const [tool] = work.app.get(OfficeToolRegistry).named([CREATE_TASK], RUN_EVERY_CALL);
    const schema = z.toJSONSchema(tool!.input) as {
      properties: Record<string, unknown>;
      required: string[];
    };

    expect(Object.keys(schema.properties)).toEqual(
      expect.arrayContaining(["plan", "filesToChange", "estimatedTokens", "definitionOfDone"]),
    );
    expect(schema.required.toSorted()).toEqual(["projectId", "title"]);
  });

  it("creates a Task with both parts, Not confirmed, created by the person in the session", async () => {
    const result = await call(CREATE_TASK, {
      title: "Rename the Save button",
      projectId,
      plan: "  Rename it in the editor.\n",
      filesToChange: ["./apps/web/src/editor.tsx"],
      estimatedTokens: 40_000,
      definitionOfDone: [" The button reads Keep. ", "The e2e test passes."],
    });

    const task = await theProjectsTask();
    expect(task).toMatchObject({
      state: "backlog",
      plan: "Rename it in the editor.",
      filesToChange: ["apps/web/src/editor.tsx"],
      estimatedTokens: 40_000,
      planConfirmed: false,
      definitionOfDone: ["The button reads Keep.", "The e2e test passes."],
      definitionOfDoneConfirmed: false,
      createdBy: { kind: "person", roleKey: "planner" },
    });
    expect(result).toEqual({
      text: `Created the Task "Rename the Save button" (Task ${task?.id}) in Backlog in ${projectId}, with no Pipeline yet: the Planner proposes one, or the user chooses one. Its Plan and Definition of Done are Not confirmed until the user confirms each on the Task page.`,
      isError: false,
    });
    expect(await work.app.get(TaskRecords).recordText(task!.id)).toContain(
      "created in Backlog, by the person in the Role planner",
    );
  });

  it.each([
    ["a Plan alone", { plan: "Do it." }, HALF_A_PAIR],
    ["a Definition of Done alone", { definitionOfDone: ["It is done."] }, HALF_A_PAIR],
    [
      "files to change without a Plan",
      { filesToChange: ["src"] },
      "Files to change and a token estimate are part of the Plan: give them only with a Plan.",
    ],
    [
      "an estimate with a Definition of Done but no Plan",
      { estimatedTokens: 1_000, definitionOfDone: ["It is done."] },
      `${HALF_A_PAIR} Files to change and a token estimate are part of the Plan: give them only with a Plan.`,
    ],
  ])("refuses %s with the reason, and creates no Task", async (_case, parts, reason) => {
    const result = await call(CREATE_TASK, { title: "Half planned", projectId, ...parts });

    expect(result).toEqual({ text: reason, isError: true });
    expect(await work.app.get(TaskService).inProject(projectId)).toEqual([]);
  });

  it("refuses an empty Plan or statement with every reason, and creates no Task", async () => {
    const result = await call(CREATE_TASK, {
      title: "Planned badly",
      projectId,
      plan: " ",
      definitionOfDone: ["It works.", " "],
    });

    expect(result).toEqual({
      text: "The Plan can't be empty. A statement of the Definition of Done can't be empty.",
      isError: true,
    });
    expect(await work.app.get(TaskService).inProject(projectId)).toEqual([]);
  });
});

/** The test's Project's Task titled `title`, read whole. */
async function taskTitled(title: string): Promise<Task | undefined> {
  const tasks = work.app.get(TaskService);
  const summary = (await tasks.inProject(projectId)).find((each) => each.title === title);
  return summary && tasks.read(summary.id);
}

/** The test's Project's Idea titled `title`. */
async function ideaTitled(title: string) {
  return (await work.app.get(IdeaService).list()).find(
    (idea) => idea.projectId === projectId && idea.title === title,
  );
}

describe("found while working on", () => {
  /** A person's Thread on a Task, by its session. */
  const ON_A_TASK = "session-on-a-task";

  /** A Task the session's Thread is on, made in the test's Project. */
  async function aThreadOnATask(): Promise<Task> {
    const home = await work.app
      .get(TaskService)
      .create({ title: "Passkeys on the sign-in page", projectId, priority: "normal" }, ANN_LEE);
    work.app.get(SessionTasksForTests).tasks.set(ON_A_TASK, home.id);
    return home;
  }

  it("create_task in a person's Thread on a Task creates one found while working on it, of any Kind", async () => {
    const home = await aThreadOnATask();

    const result = await call(
      CREATE_TASK,
      { title: "Rename the Save button", projectId, kind: "chore" },
      ON_A_TASK,
    );

    const task = await taskTitled("Rename the Save button");
    expect(task).toMatchObject({ kind: "chore", foundWhileWorkingOn: home.id });
    expect(result).toEqual({
      text: `Created the Task "Rename the Save button" (Task ${task?.id}) in Backlog in ${projectId}, found while working on "Passkeys on the sign-in page" (Task ${home.id}), with no Pipeline yet: the Planner proposes one, or the user chooses one.`,
      isError: false,
    });
    expect((await call(READ_TASK, { taskId: task!.id })).text).toContain(
      `- Found while working on: Passkeys on the sign-in page (Task ${home.id}), Backlog; read_task reads it`,
    );
  });

  it("create_task with taskId null links to nothing, and with another Task's id to that one", async () => {
    await aThreadOnATask();
    const other = await aTaskNamed("Add the session store");

    await call(CREATE_TASK, { title: "Unlinked", projectId, taskId: null }, ON_A_TASK);
    await call(CREATE_TASK, { title: "Linked elsewhere", projectId, taskId: other.id }, ON_A_TASK);

    expect((await taskTitled("Unlinked"))?.foundWhileWorkingOn).toBeUndefined();
    expect((await taskTitled("Linked elsewhere"))?.foundWhileWorkingOn).toBe(other.id);
  });

  it("refuses a taskId no Task has, creating nothing", async () => {
    const unknown = randomUUID();

    const task = await call(CREATE_TASK, { title: "Nowhere", projectId, taskId: unknown });
    const idea = await call(CAPTURE_IDEA_TOOL, { title: "Nowhere", projectId, taskId: unknown });

    const refusal = `There is no Task ${unknown}; give a Task's id as list_tasks gives it, or null for none.`;
    expect(task).toEqual({ text: refusal, isError: true });
    expect(idea).toEqual({ text: refusal, isError: true });
    expect(await taskTitled("Nowhere")).toBeUndefined();
    expect(await ideaTitled("Nowhere")).toBeUndefined();
  });

  it("capture_idea in a person's Thread on a Task captures an Idea found while working on it", async () => {
    const home = await aThreadOnATask();

    const result = await call(CAPTURE_IDEA_TOOL, { title: "Voice notes", projectId }, ON_A_TASK);

    const idea = await ideaTitled("Voice notes");
    expect(idea?.foundWhileWorkingOn).toBe(home.id);
    expect(result.text).toBe(
      `Captured the Idea "Voice notes" (Idea ${idea?.id}), in the Project ${projectId}, found while working on "Passkeys on the sign-in page" (Task ${home.id}). Its card is in this Thread, for the user to plan it from.`,
    );
    expect((await call(READ_IDEA, { ideaId: idea!.id })).text).toContain(
      `- Found while working on: Passkeys on the sign-in page (Task ${home.id}), Backlog; read_task reads it`,
    );
  });

  it("capture_idea with taskId null links to nothing", async () => {
    await aThreadOnATask();

    await call(CAPTURE_IDEA_TOOL, { title: "Unlinked", projectId, taskId: null }, ON_A_TASK);

    expect((await ideaTitled("Unlinked"))?.foundWhileWorkingOn).toBeUndefined();
  });

  it.each([
    ["a Thread on an Initiative", "session-on-an-initiative"],
    ["a chat", "planner-session"],
  ])("in %s, both link to nothing", async (_where, sessionId) => {
    work.app
      .get(SessionInitiativesForTests)
      .initiatives.set("session-on-an-initiative", randomUUID());

    const task = await call(CREATE_TASK, { title: "Export as CSV", projectId }, sessionId);
    const idea = await call(CAPTURE_IDEA_TOOL, { title: "Export as PDF", projectId }, sessionId);

    expect(task.text).not.toContain("found while working on");
    expect(idea.text).not.toContain("found while working on");
    expect((await taskTitled("Export as CSV"))?.foundWhileWorkingOn).toBeUndefined();
    expect((await ideaTitled("Export as PDF"))?.foundWhileWorkingOn).toBeUndefined();
  });

  it("takes taskId as optional on both tools", () => {
    for (const name of [CREATE_TASK, CAPTURE_IDEA_TOOL]) {
      const [tool] = work.app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
      const schema = z.toJSONSchema(tool!.input) as {
        properties: Record<string, unknown>;
        required: string[];
      };
      expect(Object.keys(schema.properties)).toContain("taskId");
      expect(schema.required).not.toContain("taskId");
    }
  });
});

/** A title of its own: every test file shares the database. */
function ownTitle(name: string): string {
  return `${name} ${randomUUID()}`;
}

/** The Initiative create_initiative made under `name`. */
async function created(name: string) {
  return (await work.app.get(InitiativeService).list()).find(
    (initiative) => initiative.name === name,
  );
}

describe("create_initiative", () => {
  it("takes a title and an outcome, both required, and nothing else", () => {
    const [tool] = work.app.get(OfficeToolRegistry).named([CREATE_INITIATIVE], RUN_EVERY_CALL);
    const schema = z.toJSONSchema(tool!.input) as {
      properties: Record<string, unknown>;
      required: string[];
    };

    expect(Object.keys(schema.properties)).toEqual(["title", "outcome"]);
    expect(schema.required).toEqual(["title", "outcome"]);
  });

  it("is no planning, shaping or Initiative planning session's own tool, but the person's", () => {
    for (const tools of [
      PLANNING_OFFICE_TOOLS,
      SHAPING_OFFICE_TOOLS,
      INITIATIVE_PLANNING_OFFICE_TOOLS,
    ]) {
      expect(tools).not.toContain(CREATE_INITIATIVE);
    }
  });

  it("creates an Initiative being shaped in the person's name, from no Idea", async () => {
    const name = ownTitle("Single sign-on");
    const result = await call(CREATE_INITIATIVE, {
      title: ` ${name} `,
      outcome: " People sign in once, in the admin panel and the shop. ",
    });

    const initiative = await created(name);
    expect(initiative).toMatchObject({
      state: "shaping",
      outcome: "People sign in once, in the admin panel and the shop.",
      originIdeaId: undefined,
      createdBy: { kind: "person", roleKey: "planner" },
    });
    expect(result).toEqual({
      text: `Created the Initiative "${name}" (Initiative ${initiative?.id}), being shaped: it waits for the user's Confirm on its page. Its shaping Thread with The cto is open, where its Tasks are agreed.`,
      isError: false,
    });
  });

  it("opens its shaping Thread with the CTO, with an opening that names no Idea", async () => {
    const name = ownTitle("Usage export");
    await call(CREATE_INITIATIVE, { title: name, outcome: "Usage exports as CSV." });

    const initiative = await created(name);
    expect(work.app.get(InitiativeThreadsForTests).opened).toEqual([
      {
        initiativeId: initiative?.id,
        roleKey: CTO,
        title: SHAPING_THREAD_TITLE,
        opening: CREATED_INITIATIVE_SHAPING_OPENING,
      },
    ]);
    expect(CREATED_INITIATIVE_SHAPING_OPENING).not.toContain("Idea");
  });

  it("stands without a CTO, and the user's Thread started later has the same opening", async () => {
    work.app.get(KnownPeopleForTests).vacant.add(CTO);
    const name = ownTitle("Dark mode");
    const result = await call(CREATE_INITIATIVE, { title: name, outcome: "Every page has one." });

    expect(result.text).toContain(
      "Nobody holds Shapes Initiatives, so its shaping Thread waits: the user chooses who in Settings › Duties, then starts it on its page.",
    );
    const initiative = await created(name);
    expect(initiative?.state).toBe("shaping");
    expect(work.app.get(InitiativeThreadsForTests).opened).toEqual([]);

    work.app.get(KnownPeopleForTests).vacant.delete(CTO);
    await work.app.get(InitiativeService).startShapingThread(initiative?.id ?? "");
    expect(work.app.get(InitiativeThreadsForTests).opened).toEqual([
      expect.objectContaining({ opening: CREATED_INITIATIVE_SHAPING_OPENING }),
    ]);
  });

  it("opens its shaping Thread with whoever holds Shapes Initiatives, naming them", async () => {
    work.app.get(KnownPeopleForTests).hold("shapes-initiatives", "architect");
    const name = ownTitle("Audit trail");
    const result = await call(CREATE_INITIATIVE, { title: name, outcome: "Every change is kept." });

    const initiative = await created(name);
    expect(result.text).toContain(
      "Its shaping Thread with The architect is open, where its Tasks are agreed.",
    );
    expect(work.app.get(InitiativeThreadsForTests).opened).toEqual([
      expect.objectContaining({ initiativeId: initiative?.id, roleKey: "architect" }),
    ]);
  });

  it("says nobody holds Shapes Initiatives while it is unheld, even with a CTO hired", async () => {
    work.app.get(KnownPeopleForTests).hold("shapes-initiatives", undefined);
    const name = ownTitle("Price list");
    const result = await call(CREATE_INITIATIVE, { title: name, outcome: "Prices in one place." });

    expect(result).toMatchObject({ isError: false });
    expect(result.text).toContain("Nobody holds Shapes Initiatives");
    expect((await created(name))?.state).toBe("shaping");
    expect(work.app.get(InitiativeThreadsForTests).opened).toEqual([]);
  });

  it("says its shaping Thread didn't open when the holder's Thread fails", async () => {
    work.app.get(InitiativeThreadsForTests).failure = new Error("The engine is down.");
    const name = ownTitle("Export queue");
    const result = await call(CREATE_INITIATIVE, { title: name, outcome: "Exports queue up." });

    expect(result.text).toContain(
      "Its shaping Thread with The cto didn't open: the user starts it on its page.",
    );
    expect((await created(name))?.state).toBe("shaping");
  });

  it("refuses a blank title or outcome with every reason, and creates nothing", async () => {
    const before = (await work.app.get(InitiativeService).list()).length;
    const result = await call(CREATE_INITIATIVE, { title: " ", outcome: "" });

    expect(result).toEqual({
      text: "Give the Initiative a title. Write what must be true once the Initiative is done.",
      isError: true,
    });
    expect(await work.app.get(InitiativeService).list()).toHaveLength(before);
  });

  it("refuses a title longer than one line or the title limit, as an Idea's is", async () => {
    const tooLong = await call(CREATE_INITIATIVE, { title: "x".repeat(121), outcome: "Faster." });
    const twoLines = await call(CREATE_INITIATIVE, { title: "One\nTwo", outcome: "Faster." });

    expect(tooLong).toEqual({
      text: "An Initiative's title may be at most 120 characters.",
      isError: true,
    });
    expect(twoLines).toEqual({ text: "An Initiative's title must be one line.", isError: true });
  });

  it("reads back with no Shaped from line in its record", async () => {
    const name = ownTitle("Faster board");
    await call(CREATE_INITIATIVE, { title: name, outcome: "The board opens in a second." });
    const initiative = await created(name);

    const record = await call(READ_INITIATIVE, { initiativeId: initiative?.id });

    expect(record.isError).toBe(false);
    expect(record.text).toContain(`${name} (Initiative ${initiative?.id})`);
    expect(record.text).toContain("The board opens in a second.");
    expect(record.text).not.toContain("Shaped from");
  });
});

const HALF_A_PAIR =
  "Give both the Plan and the Definition of Done, or neither: Ready needs both, so one alone helps nobody.";

describe("reading Tasks and Ideas", () => {
  it("lists a Project's Tasks and reads one's record with its Attachments", async () => {
    const tasks = work.app.get(TaskService);
    const task = await tasks.create(
      { title: "Fix the login redirect", projectId, priority: "high" },
      ANN_LEE,
    );
    await tasks.create(
      { title: "Elsewhere", projectId: `project-${randomUUID()}`, priority: "normal" },
      ANN_LEE,
    );
    await work.app
      .get(AttachmentService)
      .addLink(
        { kind: "task", taskId: task.id },
        { name: "Spec", url: "https://example.com/spec" },
        ANN_LEE,
      );

    const list = await call(LIST_TASKS, { projectId });
    const record = await call(READ_TASK, { taskId: task.id });

    expect(list.text).toBe(
      `- Fix the login redirect (Task ${task.id}) · Project ${projectId} · Backlog · high priority`,
    );
    expect(record.text).toContain(`Fix the login redirect (Task ${task.id})`);
    expect(record.text).toContain("Plan:\nNo Plan yet.");
    expect(record.text).toContain("Definition of Done:\nNot written yet.");
    expect(record.text).toContain("Attachments:\n- Spec (link to https://example.com/spec)");
  });

  it("leaves an archived Task out of the list, and reads its record saying it is archived", async () => {
    const tasks = work.app.get(TaskService);
    const onBoard = await tasks.create(
      { title: "On the board", projectId, priority: "normal" },
      ANN_LEE,
    );
    const finished = await tasks.create(
      { title: "Finished", projectId, priority: "normal" },
      ANN_LEE,
    );
    await tasks.drop(finished.id, ANN_LEE);
    const archived = await tasks.archive(finished.id, BEN_ITO);

    const list = await call(LIST_TASKS, { projectId });
    const record = await call(READ_TASK, { taskId: finished.id });

    expect(list.text).toBe(
      `- On the board (Task ${onBoard.id}) · Project ${projectId} · Backlog · normal priority`,
    );
    expect(record.text).toContain(
      `- Archived by the user Ben Ito on ${archived.archivedAt?.toISOString()}: off the board, its state as it was`,
    );
  });

  it("lists the Ideas and reads one's record", async () => {
    const idea = await work.app
      .get(IdeaService)
      .capture({ title: "Voice notes", notes: "From the phone.", projectId: undefined }, ANN_LEE);

    const list = await call(LIST_IDEAS, {});
    const record = await call(READ_IDEA, { ideaId: idea.id });

    expect(list.text).toContain(`- Voice notes (Idea ${idea.id}) · Office-wide · new`);
    expect(record.text).toContain("- Office-wide; new");
    expect(record.text).toContain("- Captured by the user Ann Lee on");
    expect(record.text).toContain("Notes:\nFrom the phone.");
  });

  it("answers a Task or an Idea that isn't there as an error the person can read", async () => {
    const missing = randomUUID();

    await expect(call(READ_TASK, { taskId: missing })).resolves.toEqual({
      text: `There is no Task "${missing}".`,
      isError: true,
    });
    await expect(call(READ_IDEA, { ideaId: missing })).resolves.toEqual({
      text: `There is no Idea "${missing}".`,
      isError: true,
    });
  });
});

/** One rule of a minified style sheet, all on one line. */
function minifiedRule(index: number): string {
  return `.r${index}{color:#${String(index).padStart(6, "0")}}`;
}

/** Attaches a document to its owner. */
function addDocument(owner: AttachmentOwner, name: string, content: string) {
  return addFile(owner, name, "text/markdown", content);
}

/** Attaches a file to its owner, as the user uploads it. */
function addFile(
  owner: AttachmentOwner,
  name: string,
  mediaType: string,
  content: string | Uint8Array,
) {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  return work.app
    .get(AttachmentService)
    .addFile(owner, { name, mediaType, content: bytes }, ANN_LEE);
}

/** The fromLine an answer's last words say to read or search on with, if it goes on. */
function fromLineToGoOn(goOn: "Read on" | "Search on", answer: string): string | undefined {
  return new RegExp(`${goOn} with fromLine (\\d+)\\.$`).exec(answer)?.[1];
}

function aTaskNamed(title: string) {
  return work.app.get(TaskService).create({ title, projectId, priority: "normal" }, ANN_LEE);
}

describe("list_roadmaps and read_roadmap", () => {
  it("list each Roadmap with its progress, and read one's items in order with their states and waits", async () => {
    const roadmaps = work.app.get(RoadmapService);
    const ideas = work.app.get(IdeaService);
    const waits = work.app.get(WaitService);
    const read = await roadmaps.create(
      {
        name: `Family v1 ${randomUUID()}`,
        goal: "A family can use it daily",
        projectIds: [projectId],
      },
      ANN_LEE,
    );
    const { roadmap } = read;
    const shaped = await ideas.capture({ title: "Sync", notes: "", projectId }, ANN_LEE);
    const later = await ideas.capture({ title: "Sharing", notes: "", projectId }, ANN_LEE);
    const outside = await ideas.capture(
      { title: "Accounts", notes: "", projectId: undefined },
      ANN_LEE,
    );
    const dropped = await ideas.capture({ title: "Old plan", notes: "", projectId }, ANN_LEE);
    await roadmaps.addItem(roadmap.id, later.id, ANN_LEE);
    await roadmaps.addItem(roadmap.id, shaped.id, ANN_LEE);
    await roadmaps.addItem(roadmap.id, dropped.id, ANN_LEE);
    const initiative = await work.app.get(InitiativeService).shape(shaped.id, ANN_LEE);
    await waits.addWait(later.id, initiative.id, ANN_LEE);
    await waits.addWait(initiative.id, outside.id, ANN_LEE);
    await ideas.drop(dropped.id, { kind: "user", user: null });

    const list = await call(LIST_ROADMAPS, {});
    const one = await call(READ_ROADMAP, { roadmapId: roadmap.id });
    const idea = await call(READ_IDEA, { ideaId: later.id });

    expect(list.text).toContain(
      [
        `${roadmap.name} (Roadmap ${roadmap.id})`,
        "- Goal: A family can use it daily",
        `- Projects: ${projectId}`,
        "- Progress: 0 of 2 done",
        "- Waiting: 2",
      ].join("\n"),
    );
    expect(one.text).toContain(
      [
        "Items, in the order they can be done:",
        `1. the Initiative ${initiative.name} (Initiative ${initiative.id}): Waiting · Shaping; no Project yet`,
        `   - Waits for the Idea Accounts (Idea ${outside.id}): still holding it back, outside this Roadmap`,
        `2. the Idea Sharing (Idea ${later.id}): Waiting; ${projectId}`,
        `   - Waits for the Initiative ${initiative.name} (Initiative ${initiative.id}): still holding it back`,
        `3. the Idea Old plan (Idea ${dropped.id}): Dropped; ${projectId}`,
      ].join("\n"),
    );
    expect(idea.text).toContain(
      `- Roadmap: ${roadmap.name} (${roadmap.id}); read_roadmap reads it`,
    );
    expect(idea.text).toContain(`Added to the Roadmap ${roadmap.name}, by the user Ann Lee`);
    expect(await call(READ_ROADMAP, { roadmapId: later.id })).toEqual({
      text: `There is no Roadmap "${later.id}".`,
      isError: true,
    });
  });
});

describe("read_attachment", () => {
  it("reads any Task's document, in a session on no Task, naming the Task it belongs to", async () => {
    const other = await aTaskNamed("Add the session store");
    const notes = await addDocument({ kind: "task", taskId: other.id }, "notes.md", "# Notes");

    await expect(
      call(READ_ATTACHMENT, { attachmentId: notes.id }, "chat-on-no-task"),
    ).resolves.toEqual({
      text: `Attached to Task ${other.id}: Add the session store.\n\nnotes.md (document, text/markdown, 7 bytes), 1 line:\n\n     1→# Notes\n\nLine 1 of 1: the end of the file.`,
      isError: false,
    });
  });

  it("reads an archived Task's document, saying the Task is archived", async () => {
    const tasks = work.app.get(TaskService);
    const finished = await aTaskNamed("Finished");
    const notes = await addDocument({ kind: "task", taskId: finished.id }, "notes.md", "Done.");
    await tasks.drop(finished.id, ANN_LEE);
    await tasks.archive(finished.id, ANN_LEE);

    const result = await call(READ_ATTACHMENT, { attachmentId: notes.id });

    expect(result.text).toBe(
      `Attached to Task ${finished.id}: Finished (archived).\n\nnotes.md (document, text/markdown, 5 bytes), 1 line:\n\n     1→Done.\n\nLine 1 of 1: the end of the file.`,
    );
  });

  it("reads an Idea's and an Initiative's document, naming each owner", async () => {
    const ideas = work.app.get(IdeaService);
    const idea = await ideas.capture(
      { title: "Voice notes", notes: "", projectId: undefined },
      ANN_LEE,
    );
    const ideaNotes = await addDocument({ kind: "idea", ideaId: idea.id }, "idea.md", "Idea.");
    const origin = await ideas.capture(
      { title: "Usage exports", notes: "", projectId: undefined },
      ANN_LEE,
    );
    const initiative = await work.app.get(InitiativeService).shape(origin.id, ANN_LEE);
    const outcome = await addDocument(
      { kind: "initiative", initiativeId: initiative.id },
      "outcome.md",
      "Outcome.",
    );

    const ideaRead = await call(READ_ATTACHMENT, { attachmentId: ideaNotes.id });
    const initiativeRead = await call(READ_ATTACHMENT, { attachmentId: outcome.id });

    expect(ideaRead.text).toBe(
      `Attached to Idea ${idea.id}: Voice notes.\n\nidea.md (document, text/markdown, 5 bytes), 1 line:\n\n     1→Idea.\n\nLine 1 of 1: the end of the file.`,
    );
    expect(initiativeRead.text).toBe(
      `Attached to Initiative ${initiative.id}: ${initiative.name}.\n\noutcome.md (document, text/markdown, 8 bytes), 1 line:\n\n     1→Outcome.\n\nLine 1 of 1: the end of the file.`,
    );
  });

  it("reads a slice of a document by its lines, saying where it goes on", async () => {
    const task = await aTaskNamed("Notes");
    const notes = await addDocument(
      { kind: "task", taskId: task.id },
      "notes.md",
      "one\r\ntwo\r\nthree\r\nfour\r\n",
    );

    const result = await call(READ_ATTACHMENT, {
      attachmentId: notes.id,
      fromLine: 2,
      lineCount: 2,
    });

    expect(result.text).toBe(
      `Attached to Task ${task.id}: Notes.\n\nnotes.md (document, text/markdown, 23 bytes), 4 lines:\n\n     2→two\n     3→three\n\nLines 2–3 of 4. Read on with fromLine 4.`,
    );
  });

  it("searches a document for a phrase, with the lines around each match", async () => {
    const task = await aTaskNamed("Notes");
    const notes = await addDocument(
      { kind: "task", taskId: task.id },
      "notes.md",
      ["Intro", "The Z 7II downloads RAW.", "Middle", "Gap", "Gap", "Gap", "raw again", "End"].join(
        "\n",
      ),
    );

    const result = await call(READ_ATTACHMENT, {
      attachmentId: notes.id,
      search: "RAW",
      contextLines: 1,
    });

    expect(result.text).toBe(
      [
        `Attached to Task ${task.id}: Notes.\n\nnotes.md (document, text/markdown, 63 bytes), 8 lines:\n`,
        "     1-Intro",
        "     2:The Z 7II downloads RAW.",
        "     3-Middle",
        "--",
        "     6-Gap",
        "     7:raw again",
        "     8-End",
        "",
        "2 matches shown, up to line 7; none after it: the search reached the end of the file.",
      ].join("\n"),
    );
  });

  it("reads a document far larger than an answer in slices and searches, each within the budget", async () => {
    const task = await aTaskNamed("Long report");
    const lines = Array.from(
      { length: 3_000 },
      (_, index) =>
        `Line ${index + 1} of the report, about cameras on USB${index % 100 === 0 ? " and PTP" : ""}.`,
    );
    const report = await addDocument(
      { kind: "task", taskId: task.id },
      "report.md",
      lines.join("\n"),
    );
    expect(report.kind === "document" && report.size).toBeGreaterThan(100_000);

    const read = async (input: Record<string, unknown>) => {
      const { text, isError } = await call(READ_ATTACHMENT, { attachmentId: report.id, ...input });
      expect(isError).toBe(false);
      expect(text.length).toBeLessThanOrEqual(ATTACHMENT_ANSWER_BUDGET);
      expect(text).toContain("3,000 lines:");
      return text;
    };

    // Read by its id alone, the start; then on from where each answer says, to the end.
    let text = await read({});
    expect(text).toContain("     1→Line 1 of the report");
    let readOn = fromLineToGoOn("Read on", text);
    const slices = [text];
    while (readOn !== undefined) {
      text = await read({ fromLine: Number(readOn), lineCount: 1_000 });
      expect(text).toContain(`${readOn.padStart(6)}→Line ${readOn} of the report`);
      slices.push(text);
      readOn = fromLineToGoOn("Read on", text);
    }
    expect(slices.length).toBeGreaterThan(3);
    expect(text).toMatch(/–3000 of 3,000: the end of the file\.$/);

    // A search pages the same way, and a match's line number starts a slice at that line.
    const search = await read({ search: "and ptp" });
    expect(search).toContain("  2901:Line 2901 of the report");
    expect(search).toMatch(/30 matches shown, up to line 2901; none after it/);
    const fromMatch = await read({ fromLine: 2901, lineCount: 1 });
    expect(fromMatch).toContain("  2901→Line 2901 of the report, about cameras on USB and PTP.");

    const everyLine = await read({ search: "the report" });
    const searchOn = fromLineToGoOn("Search on", everyLine) ?? "";
    expect(searchOn).not.toBe("");
    const next = await read({ search: "the report", fromLine: Number(searchOn) });
    expect(next).toContain(`${searchOn.padStart(6)}:Line ${searchOn} of the report`);
  });

  it("reads a text file that isn't Markdown by its lines, in slices and searches", async () => {
    const task = await aTaskNamed("Themes");
    const css = ":root {\n  --accent: #0a84ff;\n}\n.dark {\n  --accent: #409cff;\n}\n";
    const themes = await addFile({ kind: "task", taskId: task.id }, "themes.css", "text/css", css);
    const settings = await addFile(
      { kind: "task", taskId: task.id },
      "settings.json",
      "application/json",
      '{\n  "theme": "dark"\n}',
    );

    const slice = await call(READ_ATTACHMENT, { attachmentId: themes.id, fromLine: 4 });
    const search = await call(READ_ATTACHMENT, { attachmentId: themes.id, search: "--ACCENT" });
    const json = await call(READ_ATTACHMENT, { attachmentId: settings.id });

    expect(themes).toMatchObject({ kind: "file", text: true });
    expect(slice.text).toBe(
      `Attached to Task ${task.id}: Themes.\n\nthemes.css (text file, text/css, 62 bytes), 6 lines:\n\n     4→.dark {\n     5→  --accent: #409cff;\n     6→}\n\nLines 4–6 of 6: the end of the file.`,
    );
    expect(search.text).toContain(
      "     2:  --accent: #0a84ff;\n     3-}\n     4-.dark {\n     5:  --accent: #409cff;",
    );
    expect(search.text).toMatch(/2 matches shown, up to line 5; none after it/);
    expect(json.text).toContain(
      'settings.json (text file, application/json, 21 bytes), 3 lines:\n\n     1→{\n     2→  "theme": "dark"\n     3→}',
    );
  });

  it("reads a line longer than an answer to its end, each cut saying where to read on", async () => {
    const task = await aTaskNamed("Minified");
    const line = Array.from({ length: 6_000 }, (_, index) => minifiedRule(index)).join("");
    const minified = await addFile(
      { kind: "task", taskId: task.id },
      "app.min.css",
      "text/css",
      `${line}\n/* end */`,
    );
    expect(line.length).toBeGreaterThan(ATTACHMENT_ANSWER_BUDGET * 4);

    // Read by its id alone, then on from where each cut note says, to the end.
    const answers: string[] = [];
    let read: Record<string, unknown> = { attachmentId: minified.id };
    for (;;) {
      const { text, isError } = await call(READ_ATTACHMENT, read);
      expect(isError).toBe(false);
      answers.push(text);
      const readOn = /Read on with fromLine (\d+) and fromCharacter (\d+)\.$/.exec(text);
      if (readOn === null) break;
      read = {
        attachmentId: minified.id,
        fromLine: Number(readOn[1]),
        fromCharacter: Number(readOn[2]),
      };
    }

    expect(answers.length).toBeGreaterThan(4);
    for (const answer of answers) {
      expect(answer.length).toBeLessThanOrEqual(ATTACHMENT_ANSWER_BUDGET);
    }
    for (const cut of answers.slice(0, -1)) {
      expect(cut).toMatch(
        /\n\nLine 1 of 2(, line 1 from character [\d,]+)?\. Line 1 is longer than one answer can hold, so it is cut: these are its characters [\d,]+–[\d,]+ of [\d,]+\. Read on with fromLine 1 and fromCharacter \d+\.$/,
      );
    }
    const last = answers.at(-1) ?? "";
    expect(last).toMatch(/Lines 1–2 of 2, line 1 from character [\d,]+: the end of the file\.$/);
    expect(last).toContain("     2→/* end */");
    const shown = answers.map((answer) => /^ {5}1→(.*)$/m.exec(answer)?.[1] ?? "").join("");
    expect(shown).toBe(line);
  });

  it("says when fromCharacter is past the line's end, and refuses it with a search", async () => {
    const task = await aTaskNamed("Short");
    const short = await addFile({ kind: "task", taskId: task.id }, "a.txt", "text/plain", "abc\nd");

    const past = await call(READ_ATTACHMENT, {
      attachmentId: short.id,
      fromLine: 1,
      fromCharacter: 9,
    });
    const searched = await call(READ_ATTACHMENT, {
      attachmentId: short.id,
      search: "a",
      fromCharacter: 2,
    });

    expect(past.text).toMatch(
      /Line 1 has 3 characters; fromCharacter 9 is past its end\. Read on with fromLine 2\.$/,
    );
    expect(searched).toEqual({
      text: "fromCharacter reads on in one line of a slice; leave it out of a search, or leave out search to read the line on.",
      isError: true,
    });
  });

  it("reads a PDF's text by its lines, a marker before each page, and says a scan has none", async () => {
    const task = await aTaskNamed("Manuals");
    const manual = await addFile(
      { kind: "task", taskId: task.id },
      "manual.pdf",
      "application/pdf",
      aPdf(["Connect the camera by USB.", "Open the shutter (bulb)."]),
    );
    const scan = await addFile(
      { kind: "task", taskId: task.id },
      "scan.pdf",
      "application/pdf",
      aPdf(["", ""]),
    );

    const read = await call(READ_ATTACHMENT, { attachmentId: manual.id });
    const searched = await call(READ_ATTACHMENT, { attachmentId: manual.id, search: "shutter" });
    const scanRead = await call(READ_ATTACHMENT, { attachmentId: scan.id });

    expect(manual).toMatchObject({ kind: "file", text: false });
    expect(read.text).toMatch(
      /^Attached to Task [^\n]+: Manuals\.\n\nmanual\.pdf \(file, application\/pdf, \d+ bytes\), its text in 4 lines, a marker line before each page:\n\n/,
    );
    expect(read.text).toContain(
      "     1→--- Page 1 of 2 ---\n     2→Connect the camera by USB.\n     3→--- Page 2 of 2 ---\n     4→Open the shutter (bulb).\n\nLines 1–4 of 4: the end of the file.",
    );
    expect(searched.text).toContain("     4:Open the shutter (bulb).");
    expect(scanRead.text).toMatch(
      /scan\.pdf \(file, application\/pdf, \d+ bytes\)\. This PDF has no text to read, as a scanned one has none; ask the user what it holds if you need to know\.$/,
    );
  });

  it("reads a text file and a PDF attached before files were judged, once the start judges them", async () => {
    const task = await aTaskNamed("Before");
    const owner = { kind: "task", taskId: task.id } as const;
    const themes = await addFile(owner, "themes.css", "text/css", ":root {}\n");
    const manual = await addFile(owner, "manual.pdf", "application/pdf", aPdf(["Page one."]));
    const database = work.app.get<Database>(DATABASE);
    await database
      .update(attachmentRows)
      .set({ text: null })
      .where(inArray(attachmentRows.id, [themes.id, manual.id]));
    await work.app.get(AttachmentFiles).remove(manual.id);
    await work.app.get(AttachmentFiles).save(manual.id, aPdf(["Page one."]));
    const unjudged = await call(READ_ATTACHMENT, { attachmentId: themes.id });
    expect(unjudged.text).toContain("it can't be read");

    await work.app.get(AttachmentService).judgeFilesAttachedBefore();

    const themesRead = await call(READ_ATTACHMENT, { attachmentId: themes.id });
    const manualRead = await call(READ_ATTACHMENT, { attachmentId: manual.id });
    expect(themesRead.text).toContain("themes.css (text file, text/css, 9 bytes), 1 line:");
    expect(manualRead.text).toContain("     2→Page one.");
    const left = await work.app.get(AttachmentRepository).filesNotJudged();
    expect(left.map(({ id }) => id)).not.toContain(themes.id);
  });

  it("gives a link's address, an image's picture, and any other file's name, kind and size", async () => {
    const task = await aTaskNamed("Mockups");
    const attachments = work.app.get(AttachmentService);
    const link = await attachments.addLink(
      { kind: "task", taskId: task.id },
      { name: "Spec", url: "https://example.com/spec" },
      ANN_LEE,
    );
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    const image = await addFile({ kind: "task", taskId: task.id }, "screen.png", "image/png", png);
    const archive = await addFile(
      { kind: "task", taskId: task.id },
      "export.bin",
      "application/octet-stream",
      new Uint8Array([80, 75, 3, 4, 0, 0]),
    );

    const linkRead = await call(READ_ATTACHMENT, { attachmentId: link.id });
    const imageRead = await call(READ_ATTACHMENT, { attachmentId: image.id, search: "png" });
    const fileRead = await call(READ_ATTACHMENT, { attachmentId: archive.id, fromLine: 5 });

    expect(linkRead.text).toBe(
      `Attached to Task ${task.id}: Mockups.\n\nSpec (link to https://example.com/spec). The Office keeps its address only; fetch it if you need what it says.`,
    );
    expect(imageRead).toEqual({
      text: `Attached to Task ${task.id}: Mockups.\n\nscreen.png (image, image/png, 12 bytes).`,
      isError: false,
      pictures: [{ name: "screen.png", mediaType: "image/png", content: Buffer.from(png) }],
    });
    expect(fileRead.text).toBe(
      `Attached to Task ${task.id}: Mockups.\n\nexport.bin (file, application/octet-stream, 6 bytes). It is neither text, a PDF nor an image, so it can't be read; ask the user what it holds if you need to know.`,
    );
  });

  it("unzips a zip as it reads it: the files it holds, then one of them by its path", async () => {
    const task = await aTaskNamed("Exports");
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    const zip = await aZip({
      "logs/": "",
      "logs/run.log": "started\nfailed: timeout\nstopped\n",
      "manual.pdf": aPdf(["Open the shutter."]),
      "logs/screen.png": png,
      "data.bin": new Uint8Array([0, 1, 2]),
    });
    const archive = await addFile(
      { kind: "task", taskId: task.id },
      "export.zip",
      "application/x-zip-compressed",
      zip,
    );
    const opening = `Attached to Task ${task.id}: Exports.\n\nexport.zip (file, application/x-zip-compressed, ${zip.byteLength} bytes)`;

    const list = await call(READ_ATTACHMENT, { attachmentId: archive.id });
    const log = await call(READ_ATTACHMENT, {
      attachmentId: archive.id,
      entry: "logs/run.log",
      search: "failed",
      contextLines: 0,
    });
    const manual = await call(READ_ATTACHMENT, { attachmentId: archive.id, entry: "manual.pdf" });
    const screen = await call(READ_ATTACHMENT, {
      attachmentId: archive.id,
      entry: "logs/screen.png",
    });
    const data = await call(READ_ATTACHMENT, { attachmentId: archive.id, entry: "data.bin" });

    expect(list.text).toBe(
      `${opening}, a zip of 4 files, each by its path and size; read one with entry:\n\n     1→logs/run.log (32 bytes)\n     2→manual.pdf (${aPdf(["Open the shutter."]).byteLength} bytes)\n     3→logs/screen.png (12 bytes)\n     4→data.bin (3 bytes)\n\nLines 1–4 of 4: the end of the file.`,
    );
    expect(log.text).toContain(
      `${opening}, a zip.\n\nIn it, logs/run.log (32 bytes), 3 lines:\n\n`,
    );
    expect(log.text).toContain("     2:failed: timeout");
    expect(manual.text).toContain("In it, manual.pdf (");
    expect(manual.text).toContain("     1→--- Page 1 of 1 ---\n     2→Open the shutter.");
    expect(screen).toEqual({
      text: `${opening}, a zip.\n\nIn it, logs/screen.png (12 bytes).`,
      isError: false,
      pictures: [{ name: "screen.png", mediaType: "image/png", content: png }],
    });
    expect(data.text).toBe(
      `${opening}, a zip.\n\nIn it, data.bin (3 bytes). It is neither text, a PDF nor an image, so it can't be read.`,
    );
  });

  it("refuses a path the zip doesn't hold, entry on a file that is no zip, and a broken zip", async () => {
    const task = await aTaskNamed("Broken");
    const owner = { kind: "task", taskId: task.id } as const;
    const archive = await addFile(
      owner,
      "export.zip",
      "application/zip",
      await aZip({ "a.txt": "a" }),
    );
    const notes = await addDocument(owner, "notes.md", "Notes.");
    const broken = await addFile(
      owner,
      "broken.zip",
      "application/zip",
      new Uint8Array([80, 75, 3, 4, 0, 0]),
    );

    await expect(
      call(READ_ATTACHMENT, { attachmentId: archive.id, entry: "b.txt" }),
    ).resolves.toEqual({
      text: 'This zip holds no file "b.txt"; read it without entry for the files it holds.',
      isError: true,
    });
    await expect(
      call(READ_ATTACHMENT, { attachmentId: notes.id, entry: "a.txt" }),
    ).resolves.toEqual({
      text: "entry reads one file in a zip, and this Attachment is no zip; leave entry out.",
      isError: true,
    });
    await expect(call(READ_ATTACHMENT, { attachmentId: broken.id })).resolves.toEqual({
      text: "The Office can't open this zip, so it can't be read.",
      isError: true,
    });
  });

  it("refuses an Attachment that isn't there", async () => {
    const missing = randomUUID();

    await expect(call(READ_ATTACHMENT, { attachmentId: missing })).resolves.toEqual({
      text: `There is no Attachment "${missing}".`,
      isError: true,
    });
  });
});

describe("linked records", () => {
  it("read_task names the Tasks it waits for and that wait for it, archived and dropped ones marked", async () => {
    const tasks = work.app.get(TaskService);
    const blocker = await aTaskNamed("Add the session store");
    const dropped = await aTaskNamed("Old approach");
    const task = await aTaskNamed("Remember me");
    const waiting = await aTaskNamed("Sign out everywhere");
    await tasks.addDependency(task.id, blocker.id);
    await tasks.addDependency(task.id, dropped.id);
    await tasks.addDependency(waiting.id, task.id);
    await tasks.drop(dropped.id, ANN_LEE);
    await tasks.archive(dropped.id, ANN_LEE);

    const record = await call(READ_TASK, { taskId: task.id });

    expect(record.text).toContain(
      [
        "Linked records:",
        `- Waits for: Add the session store (Task ${blocker.id}), Backlog; read_task reads it`,
        `- Waits for: Old approach (Task ${dropped.id}), Dropped, so it no longer blocks, archived; read_task reads it`,
        `- Waiting for it: Sign out everywhere (Task ${waiting.id}), Backlog; read_task reads it`,
      ].join("\n"),
    );
  });

  it("read_task names the Idea it was shaped from, and read_idea the Task it was shaped into", async () => {
    const idea = await work.app
      .get(IdeaService)
      .capture({ title: "Voice notes", notes: "", projectId }, ANN_LEE);
    const task = await work.app.get(IdeaService).shape(idea.id, projectId, ANN_LEE);

    const taskRecord = await call(READ_TASK, { taskId: task.id });
    const ideaRecord = await call(READ_IDEA, { ideaId: idea.id });

    expect(taskRecord.text).toContain(
      `- Shaped from: Voice notes (Idea ${idea.id}), in the Project ${projectId}, shaped; read_idea reads it`,
    );
    expect(ideaRecord.text).toContain(
      `- Shaped into: Voice notes (Task ${task.id}), Backlog; read_task reads it`,
    );
  });

  it("read_task names its Initiative, read_idea the Initiative it was shaped into, and read_initiative its Idea, a dropped one marked", async () => {
    const idea = await work.app
      .get(IdeaService)
      .capture({ title: "Usage exports", notes: "", projectId }, ANN_LEE);
    const initiatives = work.app.get(InitiativeService);
    const initiative = await initiatives.shape(idea.id, ANN_LEE);
    const task = await initiatives.addTask(
      initiative.id,
      { title: "Export as CSV", projectId, priority: "normal" },
      [],
      ANN_LEE,
    );
    await initiatives.drop(initiative.id, ANN_LEE);

    const taskRecord = await call(READ_TASK, { taskId: task.id });
    const ideaRecord = await call(READ_IDEA, { ideaId: idea.id });
    const initiativeRecord = await call(READ_INITIATIVE, { initiativeId: initiative.id });

    const initiativeLine = `${initiative.name} (Initiative ${initiative.id}), dropped; read_initiative reads it`;
    expect(taskRecord.text).toContain(`- Part of: ${initiativeLine}`);
    expect(ideaRecord.text).toContain(`- Shaped into: ${initiativeLine}`);
    expect(initiativeRecord.text).toContain(
      `- Shaped from: Usage exports (Idea ${idea.id}), in the Project ${projectId}, shaped; read_idea reads it`,
    );
  });
});
