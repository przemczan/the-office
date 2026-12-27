import type { INestApplication } from "@nestjs/common";
import { SHELF_TOOL_TASKS_PAGE_SIZE } from "@the-office/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { PostgresRefusedSitesRepository } from "../adapters/postgres/postgres-refused-sites-repository.js";
import { PostgresSavedDataRepository } from "../adapters/postgres/postgres-saved-data-repository.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { PostgresToolCreatesRepository } from "../adapters/postgres/postgres-tool-creates-repository.js";
import { TASKS_A_PAGE, type OfficeRead, type TaskPlace } from "../domain/office-read.js";
import type { AccessKey } from "../domain/tool-access.js";
import type { ToolCallRefused } from "../domain/tool-call.js";
import { Internet } from "../ports/internet.js";
import { SavedDataRepository } from "../ports/saved-data-repository.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import {
  A_USER,
  aTaskRecord,
  EchoingInternet,
  officeRecords,
  EVERYWHERE,
  inProjects,
  officeRecordStandIns,
  SwitchedAlarm,
  pickedForAll,
  RecordedStats,
  RECORDS,
  TOOL_QUESTIONS_PROVIDERS,
  TOOL_SECRETS_PROVIDERS,
} from "../shelf-tools.fixtures.js";
import { toolFilesProviders } from "../tool-files.fixtures.js";
import { OfficeReads } from "./office-reads.js";
import { InstalledAppReads } from "./installed-app-reads.js";
import { RepositoryReads } from "./repository-reads.js";
import { ThreadAndAttachmentReads } from "./thread-and-attachment-reads.js";
import { RefusedSites } from "./refused-sites.js";
import { ShelfTools } from "./shelf-tools.js";
import { ToldCauses } from "./told-causes.js";
import { ToolCalls } from "./tool-calls.js";
import { ToolCreates } from "./tool-creates.js";
import { PostgresToolNotificationsRepository } from "../adapters/postgres/postgres-tool-notifications-repository.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";
import { ToolNotifications } from "./tool-notifications.js";

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const BY_CTO = {
  author: { kind: "person", roleKey: "cto" },
  threadId: null,
  rights: {
    web: true,
    anyCommand: true,
    captureIdeas: true,
    createTasks: true,
    changeWork: true,
    moveWork: true,
    readFiles: true,
    writeFiles: true,
    lookAtApps: true,
    closedApps: { status: [], logs: [] },
  },
} as const;
const PAGE = "7a4c5a0e-1b0c-4a53-9d0f-0c7c3f1f2a11";
const UNKNOWN_TASK = "10000000-0000-4000-8000-00000000ffff";

const OVER_TIME = { call: "read.stats-over-time", range: "7d", split: "model" } as const;
/** Each reading access, with every call it opens. */
const CALLS = {
  "read-projects": [{ call: "read.projects" }],
  "read-tasks": [{ call: "read.tasks" }, { call: "read.task", id: RECORDS.shownTask }],
  "read-initiatives": [{ call: "read.initiatives" }, { call: "read.roadmaps" }],
  "read-ideas": [{ call: "read.ideas" }],
  "read-stats": [{ call: "read.stats" }, OVER_TIME],
} satisfies Partial<Record<AccessKey, readonly OfficeRead[]>>;
type ReadingKey = keyof typeof CALLS;
const READING = Object.keys(CALLS) as ReadingKey[];

const stats = new RecordedStats();
let app: INestApplication;
let database: FreshTestDatabase;
let tools: ShelfTools;
let calls: ToolCalls;

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      { provide: SavedDataRepository, useClass: PostgresSavedDataRepository },
      { provide: ToolCreatesRepository, useClass: PostgresToolCreatesRepository },
      { provide: RefusedSitesRepository, useClass: PostgresRefusedSitesRepository },
      ...TOOL_SECRETS_PROVIDERS,
      ...TOOL_QUESTIONS_PROVIDERS,
      { provide: Internet, useValue: new EchoingInternet() },
      ...officeRecordStandIns(stats),
      ...toolFilesProviders(),
      OfficeReads,
      { provide: OfficeAlarm, useValue: new SwitchedAlarm() },
      InstalledAppReads,
      RepositoryReads,
      ThreadAndAttachmentReads,
      ShelfTools,
      ToldCauses,
      RefusedSites,
      { provide: ToolNotificationsRepository, useClass: PostgresToolNotificationsRepository },
      ToolNotifications,
      ToolCalls,
      ToolCreates,
    ],
  }));
  tools = app.get(ShelfTools);
  calls = app.get(ToolCalls);
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

beforeEach(() => {
  stats.asked.length = 0;
  stats.grafana = true;
});

function declaring(keys: readonly ReadingKey[]) {
  const access = Object.fromEntries(keys.map((key) => [key, "To show it."]));
  const declaration = JSON.stringify({ format: 1, page: "index.html", access });
  const write = [
    { path: "tool.json", text: declaration },
    { path: "index.html", text: "<p>Overview</p>" },
  ];
  return { changed: "Declares it.", files: { write, edit: [], remove: [] } };
}

/** A tool in use that asks for `asked`, allowed `allowed` of it. */
async function aTool(
  asked: readonly ReadingKey[] = READING,
  allowed: readonly ReadingKey[] = asked,
): Promise<string> {
  const details = { name: "Overview", whatItDoes: "Shows it.", icon: "table", colour: "teal" };
  const { id } = await tools.create(details, declaring(asked), BY_CTO);
  const access = Object.fromEntries(allowed.map((key) => [key, "allowed" as const]));
  await tools.useReviewed(id, 1, { access, projects: pickedForAll(access) }, A_USER);
  return id;
}

function read(toolId: string, call: OfficeRead, version = 1): Promise<unknown> {
  return calls.answer({ toolId, version, page: PAGE, openedBy: ANN.user }, call);
}

const tagsOf = (project: string) => ({ call: "repository.tags", project, page: 1 }) as const;
const opened = (toolId: string) => ({ toolId, version: 1, page: PAGE, openedBy: ANN.user });

/** A tool allowed every reading, kept to these Projects. */
async function narrowed(projects: readonly string[] = ["shown"]): Promise<string> {
  const id = await aTool();
  await tools.setProjects(id, READING, inProjects(...projects), A_USER);
  return id;
}

describe("the access a read needs", { timeout: 30_000 }, () => {
  it("doesn't work while no Project is picked for its row", async () => {
    const id = await narrowed([]);
    await expect(read(id, { call: "read.ideas" })).rejects.toMatchObject({ code: "no-projects" });

    await tools.setProjects(id, ["read-ideas"], { projects: [], officeWide: true }, A_USER);
    expect(await read(id, { call: "read.ideas" })).toMatchObject({
      ideas: [{ id: RECORDS.officeWideIdea }],
    });
    await expect(read(id, { call: "read.tasks" })).rejects.toMatchObject({ code: "no-projects" });
  });

  it("leaves the whole Office's figures out of Every Project without Office-wide", async () => {
    const id = await aTool();
    await tools.setProjects(id, ["read-stats"], { projects: null, officeWide: false }, A_USER);
    expect(await read(id, { call: "read.stats" })).toMatchObject({ stats: { days: null } });
  });

  it("is refused to a tool that wasn't allowed it, in words for the user", async () => {
    const id = await aTool(READING, []);
    for (const made of READING.flatMap((key): readonly OfficeRead[] => CALLS[key])) {
      await expect(read(id, made)).rejects.toMatchObject({ code: "not-allowed" });
    }
    await expect(read(id, { call: "read.tasks" })).rejects.toThrow(
      "This tool may not read The Office's Tasks.",
    );
  });

  it.each(READING)("%s opens its own calls and no others", async (allowed) => {
    const id = await aTool(READING, [allowed]);
    for (const key of READING) {
      for (const made of CALLS[key]) {
        const outcome = await read(id, made).then(
          () => "answered",
          (refused: ToolCallRefused) => refused.code,
        );
        expect(outcome).toBe(key === allowed ? "answered" : "not-allowed");
      }
    }
  });

  it("lets a tool read the repositories of the Projects picked for it alone", async () => {
    const files = declaring([]).files;
    const declaration = JSON.stringify({
      format: 1,
      page: "index.html",
      access: { "read-repository": "To list the tags." },
      sites: {},
    });
    const details = { name: "Radar", whatItDoes: "Shows it.", icon: "table", colour: "teal" };
    const write = [{ path: "tool.json", text: declaration }, ...files.write.slice(1)];
    const { id } = await tools.create(
      details,
      { changed: "Made it.", files: { ...files, write } },
      BY_CTO,
    );
    await tools.useReviewed(id, 1, { access: {}, projects: {} }, A_USER);
    await expect(calls.answer(opened(id), tagsOf("shown"))).rejects.toMatchObject({
      code: "not-allowed",
      message: "This tool may not read a Project's repository.",
    });

    const access = { "read-repository": "allowed" } as const;
    const { id: allowed } = await tools.create(
      { ...details, name: "Radar 2" },
      { changed: "Made it.", files: { ...files, write } },
      BY_CTO,
    );
    await tools.useReviewed(
      allowed,
      1,
      {
        access,
        projects: pickedForAll(access, inProjects("shown")),
      },
      A_USER,
    );
    expect(await calls.answer(opened(allowed), tagsOf("shown"))).toMatchObject({
      repository: "a/b",
      content: { nextPage: 2 },
    });
    await expect(calls.answer(opened(allowed), tagsOf("outside"))).rejects.toMatchObject({
      code: "not-available",
    });

    await tools.setProjects(allowed, ["read-repository"], inProjects(), A_USER);
    await expect(calls.answer(opened(allowed), tagsOf("shown"))).rejects.toMatchObject({
      code: "no-projects",
    });
  });

  it("is gone from the next call on once a user took it back", async () => {
    const id = await aTool(["read-tasks", "read-ideas"]);
    await expect(read(id, { call: "read.tasks" })).resolves.toBeDefined();

    await tools.takeBackAccess(id, "read-tasks");

    for (const made of CALLS["read-tasks"]) {
      await expect(read(id, made)).rejects.toMatchObject({ code: "not-allowed" });
    }
    await expect(read(id, { call: "read.ideas" })).resolves.toBeDefined();
  });

  it("never passes what the tool declared, even when a user would give it", async () => {
    const id = await aTool(["read-projects"]);

    await expect(tools.giveAccess(id, 1, "read-tasks", "allowed", A_USER)).rejects.toThrow(
      "Version 1 doesn't ask for this access.",
    );
    await expect(read(id, { call: "read.tasks" })).rejects.toMatchObject({ code: "not-allowed" });
    await expect(read(id, { call: "read.projects" })).resolves.toBeDefined();
  });

  it("is that of the version in use, for a page left open at an earlier one too", async () => {
    const id = await aTool(["read-projects", "read-tasks"]);
    await tools.change(id, 1, declaring(["read-projects"]), BY_CTO);

    await expect(read(id, { call: "read.tasks" }, 1)).rejects.toMatchObject({
      code: "not-allowed",
    });
    await expect(read(id, { call: "read.projects" }, 1)).resolves.toBeDefined();
  });

  it("does nothing for a tool switched off or removed", async () => {
    const id = await aTool();
    await tools.switchOff(id, ANN);
    await expect(read(id, { call: "read.projects" })).rejects.toMatchObject({
      code: "switched-off",
    });
    await tools.remove(id, ANN);
    await expect(read(id, { call: "read.projects" })).rejects.toMatchObject({
      code: "switched-off",
    });
  });
});

describe("a tool kept to chosen Projects", { timeout: 30_000 }, () => {
  it("reads those Projects alone, with no sign-in in a repository's address", async () => {
    expect(await read(await narrowed(), { call: "read.projects" })).toEqual({
      projects: [
        {
          id: "shown",
          name: "Shown",
          mark: { label: "AB", colour: "teal" },
          repositoryAddress: "https://example.com/a/b.git",
        },
      ],
    });
  });

  it("reads the Tasks in them, and one outside as one that isn't there", async () => {
    const id = await narrowed();
    const none = { tasks: [], next: null };
    const idsOf = async (call: OfficeRead) =>
      ((await read(id, call)) as { tasks: { id: string }[] }).tasks.map((task) => task.id);

    expect(await idsOf({ call: "read.tasks" })).toEqual([RECORDS.shownTask]);
    expect(await idsOf({ call: "read.tasks", project: "shown" })).toEqual([RECORDS.shownTask]);
    expect(await idsOf({ call: "read.tasks", initiative: RECORDS.bothInitiative })).toEqual([
      RECORDS.shownTask,
    ]);
    expect(await read(id, { call: "read.tasks", project: "outside" })).toEqual(none);
    expect(await read(id, { call: "read.tasks", project: "no-such" })).toEqual(none);

    const outside = await read(id, { call: "read.task", id: RECORDS.outsideTask });
    expect(outside).toEqual(await read(id, { call: "read.task", id: UNKNOWN_TASK }));
    expect(outside).toEqual({ task: null });
    expect(await read(id, { call: "read.task", id: RECORDS.shownTask })).toMatchObject({
      task: { plan: "How." },
    });
  });

  it("reads the Initiatives with a Task in them, and of each what is in them", async () => {
    expect(await read(await narrowed(), { call: "read.initiatives" })).toEqual({
      initiatives: [
        {
          id: RECORDS.bothInitiative,
          name: "Stats",
          state: "active",
          outcome: "Better.",
          projectIds: ["shown"],
          taskIds: [RECORDS.shownTask],
        },
      ],
    });
  });

  it("reads the Roadmaps in them, their items there, and no wait for a record outside", async () => {
    expect(await read(await narrowed(), { call: "read.roadmaps" })).toEqual({
      roadmaps: [
        {
          id: RECORDS.shownRoadmap,
          name: "2027",
          state: "open",
          goal: "Grow.",
          projectIds: ["shown"],
          items: [
            { kind: "idea", id: RECORDS.shownIdea, state: "ready-to-shape" },
            { kind: "initiative", id: RECORDS.bothInitiative, state: "waiting" },
          ],
        },
      ],
    });
  });

  it("reads the Ideas in them, and no Office-wide one", async () => {
    expect(await read(await narrowed(), { call: "read.ideas" })).toMatchObject({
      ideas: [{ id: RECORDS.shownIdea }],
    });
  });

  it("reads Stats of them alone, without the whole Office's days", async () => {
    const id = await narrowed();
    expect(await read(id, { call: "read.stats" })).toMatchObject({ stats: { days: null } });
    const overTime = await read(id, OVER_TIME);

    expect(stats.asked).toEqual([["shown"], ["shown"]]);
    expect(overTime).toMatchObject({
      stats: {
        costliestTasks: [{ taskId: RECORDS.shownTask }],
        costliestInitiatives: [{ initiativeId: RECORDS.shownInitiative }],
      },
    });
  });

  it("reads nothing, never everything, once none of its Projects is there", async () => {
    const id = await narrowed(["removed"]);
    expect(await read(id, { call: "read.projects" })).toEqual({ projects: [] });
    expect(await read(id, { call: "read.tasks" })).toEqual({ tasks: [], next: null });
    expect(await read(id, { call: "read.initiatives" })).toEqual({ initiatives: [] });
    expect(await read(id, { call: "read.roadmaps" })).toEqual({ roadmaps: [] });
    expect(await read(id, { call: "read.ideas" })).toEqual({ ideas: [] });
    await read(id, { call: "read.stats" });
    await read(id, OVER_TIME);
    expect(stats.asked).toEqual([["removed"], []]);
  });
});

describe("a tool that reads every Project", { timeout: 30_000 }, () => {
  it("reads every record, Office-wide ones and the whole Office's days included", async () => {
    const id = await aTool();
    expect(await read(id, { call: "read.initiatives" })).toMatchObject({
      initiatives: [{ taskIds: [RECORDS.shownTask, RECORDS.outsideTask] }, {}, { taskIds: [] }],
    });
    expect(await read(id, { call: "read.ideas" })).toMatchObject({
      ideas: [{}, {}, { projectId: null }],
    });
    expect(await read(id, { call: "read.roadmaps" })).toMatchObject({
      roadmaps: [{ items: [{ state: "waiting" }, {}, {}] }, {}],
    });
    expect(await read(id, { call: "read.stats" })).toMatchObject({
      stats: { days: [{ day: "2026-12-01" }] },
    });
    expect(stats.asked).toEqual(["all"]);
  });

  it("gets a Project's id, never its name, from usage split by Project", async () => {
    const answered = await read(await aTool(["read-stats"]), { ...OVER_TIME, split: "project" });
    expect(answered).toMatchObject({
      stats: {
        usage: [
          {
            groups: [
              { name: "shown", tokens: 100 },
              { name: "unknown", tokens: 200, estimatedCostUsd: 2 },
              { name: "", tokens: 100 },
            ],
          },
        ],
      },
    });
  });

  it("hears that Stats over time aren't available while no Grafana answers", async () => {
    stats.grafana = false;
    expect(await read(await aTool(), OVER_TIME)).toEqual({ stats: { state: "not-available" } });
  });
});

describe("OfficeReads", () => {
  it("gives the Tasks a page at a time, each once", async () => {
    expect(TASKS_A_PAGE).toBe(SHELF_TOOL_TASKS_PAGE_SIZE);
    const records = Array.from({ length: TASKS_A_PAGE * 2 }, (_, at) =>
      aTaskRecord(`task-${at}`, "shown", new Date(Date.UTC(2026, 0, 1) - at * 1000)),
    );
    const office = officeRecords(stats, records);
    const reads = new OfficeReads(office.projects, office.work, office.stats);
    interface TasksPage {
      readonly tasks: readonly { readonly id: string }[];
      readonly next: TaskPlace | null;
    }

    const first = (await reads.answer({ call: "read.tasks" }, EVERYWHERE)) as TasksPage;
    const after = first.next ?? undefined;
    const second = (await reads.answer({ call: "read.tasks", after }, EVERYWHERE)) as TasksPage;

    expect(first.tasks).toHaveLength(TASKS_A_PAGE);
    expect([...first.tasks, ...second.tasks].map(({ id }) => id)).toEqual(
      records.map(({ id }) => id),
    );
    expect(second.next).toBeNull();
  });

  it("asks no figures by a name a chosen Project shares with one outside", async () => {
    const mark = { label: "A", colour: "teal" };
    const named = (id: string, name: string) => ({ id, name, mark, repositoryUrl: null });
    const projects = [named("one", "Site"), named("two", "Site"), named("three", "App")];
    const reads = new OfficeReads({ list: async () => projects }, officeRecords().work, stats);

    await reads.answer(OVER_TIME, inProjects("one", "three"));
    await reads.answer(OVER_TIME, inProjects("one", "two"));

    expect(stats.asked).toEqual([["three"], ["one", "two"]]);
  });
});
