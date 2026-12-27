import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
} from "@the-office/contracts/shelf-tool-access-list";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../platform/database/database.js";
import { runWithToolBehind } from "../../../platform/events/tool-behind.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { PostgresBackgroundRepository } from "../adapters/postgres/postgres-background-repository.js";
import { PostgresRefusedSitesRepository } from "../adapters/postgres/postgres-refused-sites-repository.js";
import { PostgresSavedDataRepository } from "../adapters/postgres/postgres-saved-data-repository.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { PostgresToolCreatesRepository } from "../adapters/postgres/postgres-tool-creates-repository.js";
import { shelfToolEvents } from "../adapters/postgres/shelf-tools.schema.js";
import {
  BETWEEN_STARTS_MS,
  FAILED_RUNS_IN_A_ROW,
  RUNS_AN_HOUR,
  RUNS_AT_ONCE,
  WAITING_EVENTS,
} from "../domain/background-limits.js";
import { ShelfToolBackgroundStopped, ShelfToolTold } from "../domain/shelf-tool-events.js";
import type { RowProjects } from "../domain/row-projects.js";
import type { ToolAccess } from "../domain/tool-access.js";
import type { ToolEventKind } from "../domain/tool-event.js";
import { BackgroundContainers } from "../ports/background-containers.js";
import { BackgroundRepository } from "../ports/background-repository.js";
import { Internet } from "../ports/internet.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { OfficeWork } from "../ports/office-records.js";
import { SavedDataRepository } from "../ports/saved-data-repository.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import {
  A_USER,
  aTaskRecord,
  EchoingInternet,
  EVERYWHERE,
  inProjects,
  ATTACHMENTS,
  INSTALLED_APPS,
  THREADS,
  officeRecordStandIns,
  pickedForAll,
  RecordedCreates,
  RECORDS,
  ScriptedContainers,
  SwitchedAlarm,
  untilStopped,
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
import { TOLD_CAUSES_MS, ToldCauses } from "./told-causes.js";
import { ToolCalls } from "./tool-calls.js";
import { ToolCreates } from "./tool-creates.js";
import { ToolQuestions } from "./tool-questions.js";
import { ToolEvents } from "./tool-events.js";
import { ToolRecord } from "./tool-record.js";
import { ToolRuns, TRIED_AGAIN_MS } from "./tool-runs.js";
import { PostgresToolNotificationsRepository } from "../adapters/postgres/postgres-tool-notifications-repository.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";
import { ToolScheduleClock } from "./tool-schedule-clock.js";
import { ToolNotifications } from "./tool-notifications.js";

const NOW = new Date("2026-12-26T10:00:00.000Z");
const ANN = { userId: "user-ann", name: "Ann Lee" };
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
const BROKEN = {
  kind: "failed",
  error: { message: "It is broken\0", file: "radar.js", line: 3 },
} as const;
const EVERYTHING: ToolAccess = {
  "read-tasks": "allowed",
  "read-ideas": "allowed",
  "create-tasks": "allowed",
  "run-in-background": "allowed",
};

/** One start of The Office, over the test's database. */
interface Office {
  readonly app: INestApplication;
  readonly containers: ScriptedContainers;
  readonly alarm: SwitchedAlarm;
  readonly creates: RecordedCreates;
  readonly schedule: ManualSchedule;
  readonly told: ShelfToolTold[];
  readonly stopped: ShelfToolBackgroundStopped[];
}

let database: FreshTestDatabase;
let office: Office;

beforeEach(async () => {
  database = await freshTestDatabase();
  office = await startOffice();
});

afterEach(async () => {
  await office.app.close();
  await database.drop();
});

async function startOffice(at = NOW, isTestInstance = false): Promise<Office> {
  const containers = new ScriptedContainers();
  const alarm = new SwitchedAlarm();
  const creates = new RecordedCreates();
  const { app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      { provide: SavedDataRepository, useClass: PostgresSavedDataRepository },
      { provide: ToolCreatesRepository, useClass: PostgresToolCreatesRepository },
      { provide: RefusedSitesRepository, useClass: PostgresRefusedSitesRepository },
      ...TOOL_SECRETS_PROVIDERS,
      ...TOOL_QUESTIONS_PROVIDERS,
      { provide: BackgroundRepository, useClass: PostgresBackgroundRepository },
      { provide: BackgroundContainers, useValue: containers },
      { provide: OfficeAlarm, useValue: alarm },
      { provide: Internet, useValue: new EchoingInternet() },
      { provide: OfficeTestInstance, useValue: new OfficeTestInstance(isTestInstance) },
      ...officeRecordStandIns(undefined, creates),
      ...toolFilesProviders(),
      OfficeReads,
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
      ToolEvents,
      ToolRecord,
      ToolRuns,
      ToolScheduleClock,
    ],
  });
  const schedule: ManualSchedule = app.get(Schedule);
  schedule.setTime(at);
  const told: ShelfToolTold[] = [];
  const stopped: ShelfToolBackgroundStopped[] = [];
  app.get(EventBus).subscribe(ShelfToolTold, (event) => void told.push(event));
  app.get(EventBus).subscribe(ShelfToolBackgroundStopped, (event) => void stopped.push(event));
  await app.get(ToolRuns).begin();
  return { app, containers, alarm, creates, schedule, told, stopped };
}

/** The Office stopped as an update stops it, and started again. */
async function restart(isTestInstance = false): Promise<void> {
  const at = office.schedule.now();
  await office.app.close();
  office = await startOffice(at, isTestInstance);
}

const PRIVATE_READINGS = new Set<string>(
  SHELF_TOOL_ACCESS_KEYS.filter((key) => shelfToolAccessEntry(key).isPrivate),
);

async function aTool(
  events: readonly ToolEventKind[] = ["task.created"],
  access: ToolAccess = EVERYTHING,
  picked: RowProjects = EVERYWHERE,
): Promise<string> {
  const tools = office.app.get(ShelfTools);
  const asked = {
    "read-tasks": "To see.",
    "read-ideas": "To see.",
    "create-tasks": "To plan.",
    "create-ideas": "To note.",
    ...(access["ask-people"] && { "ask-people": "To sum it up." }),
    ...(access["read-repository"] && { "read-repository": "To see its tags." }),
    ...(access["read-threads"] && { "read-threads": "To sum them up." }),
    ...(access["read-attachments"] && { "read-attachments": "To sum them up." }),
    ...(access["read-installed-app-status"] && { "read-installed-app-status": "To see it runs." }),
    ...(access["read-installed-app-logs"] && { "read-installed-app-logs": "To find errors." }),
  };
  // A tool that asks for a private reading names its sites.
  const sites = Object.keys(asked).some((key) => PRIVATE_READINGS.has(key)) ? {} : undefined;
  const background = { file: "radar.js", events, why: "To react." };
  const { id } = await tools.create(
    { name: "Release radar", whatItDoes: "Watches.", icon: "radar", colour: "green" },
    {
      changed: "Made it.",
      files: {
        write: [
          {
            path: "tool.json",
            text: JSON.stringify({
              format: 1,
              page: "index.html",
              access: asked,
              sites,
              background,
            }),
          },
          { path: "index.html", text: "<p>Hi</p>" },
          { path: "radar.js", text: "office.on('task.created', () => {});" },
        ],
        edit: [],
        remove: [],
      },
    },
    BY_CTO,
  );
  await tools.useReviewed(
    id,
    1,
    {
      access,
      projects: pickedForAll(access, picked),
      tokenLimit: 50_000,
    },
    A_USER,
  );
  return id;
}

const askingTool = () =>
  aTool(["task.created", "request.answered"], { ...EVERYTHING, "create-ideas": "asked" });

/** A tool that may ask the CTO, at 50,000 tokens a day. */
async function aToolThatAsks(
  setting: "asked" | "allowed",
  events: readonly ToolEventKind[] = ["task.created", "question.answered"],
): Promise<string> {
  const id = await aTool(events, { ...EVERYTHING, "ask-people": "allowed" });
  const tools = office.app.get(ShelfTools);
  await tools.giveAccess(id, 1, "ask-people", setting, A_USER);
  await tools.setPeople(id, "ask-people", ["cto"], A_USER);
  return id;
}

const taskCreated = (id: string = RECORDS.shownTask) =>
  office.app.get(ToolEvents).happened({
    kinds: ["task.created"],
    record: { kind: "task", id },
    at: office.schedule.now(),
  });

async function runsOf(toolId: string) {
  const { entries } = await office.app.get(ToolRecord).page(toolId, undefined);
  return entries.flatMap((entry) => (entry.kind === "run" ? [entry.run] : []));
}

/** Waits until the tool has had so many runs, none of them running. */
async function ended(toolId: string, count: number) {
  return vi.waitFor(async () => {
    const runs = await runsOf(toolId);
    expect(runs.length).toBe(count);
    expect(runs.every(({ state }) => state !== "running")).toBe(true);
    return runs;
  }, 5_000);
}

async function started(count: number): Promise<void> {
  await vi.waitFor(() => expect(office.containers.programs.length).toBe(count), 5_000);
}

const nextStart = () => office.schedule.advanceBy(BETWEEN_STARTS_MS);

/** Long enough for a run that wrongly started to show. */
const aMoment = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 150);
  });

describe("the background runs", { timeout: 60_000 }, () => {
  it("gives a run every event that waits, in order, with the tool's files, and records its work", async () => {
    office.containers.script = async (program, reached) => {
      reached.log("Read them\0.");
      await reached.answer({ call: "read.task", id: RECORDS.shownTask });
      const request = {
        address: "https://a.example/x?key=1",
        method: "GET",
        headers: [],
        body: null,
      };
      await reached.answer({ call: "fetch", request });
      return { kind: "done" };
    };
    const id = await aTool(["task.created", "task.state-changed", "task.done"]);

    await office.app.get(ToolEvents).happened({
      kinds: ["task.state-changed", "task.done"],
      record: { kind: "task", id: RECORDS.shownTask },
      at: NOW,
      from: "in-progress",
      to: "done",
    });

    const [run] = await ended(id, 1);
    expect(run).toMatchObject({
      state: "done",
      version: 1,
      eventCount: 2,
      events: [
        { kind: "task.state-changed", from: "in-progress", to: "done", tries: 1 },
        { kind: "task.done", record: RECORDS.shownTask },
      ],
      reads: { tasks: 1 },
      requests: [{ site: "a.example", requests: 1, failed: 0 }],
    });
    const { log } = await office.app.get(ToolRecord).run(id, run?.id ?? "");
    expect(log).toEqual(["Read them\uFFFD."]);
    const [program] = office.containers.programs;
    expect(program?.file).toBe("radar.js");
    expect(program?.files.map(({ path }) => path)).toContain("radar.js");
    expect(program?.events[0]).not.toHaveProperty("projectIds");
    expect(office.told.map(({ event }) => event.kind)).toEqual(["task.state-changed", "task.done"]);
  });

  it("records the repositories a run read", async () => {
    office.containers.script = async (_program, reached) => {
      await reached.answer({ call: "repository.tags", project: "shown", page: 1 });
      return { kind: "done" };
    };
    const id = await aTool(["task.created"], { ...EVERYTHING, "read-repository": "allowed" });
    await taskCreated();

    const [run] = await ended(id, 1);
    expect(run).toMatchObject({ state: "done", repositories: [{ name: "a/b", reads: 1 }] });
  });

  it("counts the Threads and Attachments a run read, each read by its id as one", async () => {
    office.containers.script = async (_program, reached) => {
      const of = { kind: "task", id: RECORDS.shownTask } as const;
      await reached.answer({ call: "threads.list", of });
      await reached.answer({ call: "threads.messages", thread: THREADS.shown });
      await reached.answer({ call: "attachments.text", id: ATTACHMENTS.shown, from: 0 });
      await reached.answer({ call: "attachments.text", id: ATTACHMENTS.link, from: 0 });
      return { kind: "done" };
    };
    const access = { "read-threads": "allowed", "read-attachments": "allowed" } as const;
    const id = await aTool(["task.created"], { ...EVERYTHING, ...access });
    await taskCreated();

    const [run] = await ended(id, 1);
    expect(run).toMatchObject({ state: "done", reads: { threads: 2, attachments: 1 } });
  });

  it("records the Installed apps a run read, by name and Project", async () => {
    office.containers.script = async (_program, reached) => {
      await reached.answer({ call: "installed-apps.list" });
      await reached.answer({ call: "installed-apps.status", app: INSTALLED_APPS.open });
      await reached.answer({ call: "installed-apps.logs", app: INSTALLED_APPS.open });
      return { kind: "done" };
    };
    const rows = ["read-installed-app-status", "read-installed-app-logs"] as const;
    const access = Object.fromEntries(rows.map((key) => [key, "allowed" as const]));
    const id = await aTool(["task.created"], { ...EVERYTHING, ...access });
    for (const key of rows) {
      await office.app.get(ShelfTools).setInstalledApps(id, key, [INSTALLED_APPS.open], A_USER);
    }
    await taskCreated();

    const [run] = await ended(id, 1);
    expect(run).toMatchObject({
      state: "done",
      installedApps: [{ name: "Radar", project: "Shown", reads: 2 }],
    });
  });

  it("tells a tool only of records it may read", async () => {
    await aTool(["task.created"], EVERYTHING, inProjects("shown"));
    await aTool(["task.created"], { "run-in-background": "allowed" });
    await aTool(["idea.captured"]);

    await taskCreated(RECORDS.outsideTask);
    await aMoment();

    expect(office.told).toEqual([]);
    expect(office.containers.programs).toEqual([]);
  });

  it("drops what waited when the access it needs was taken back before the run", async () => {
    const id = await aTool();
    office.alarm.on = true;
    await taskCreated();
    await office.app.get(ShelfTools).takeBackAccess(id, "read-tasks");
    office.alarm.on = false;
    office.app.get(ToolRuns).wake();
    await aMoment();

    expect(office.containers.programs).toEqual([]);
    expect(await office.app.get(BackgroundRepository).waiting()).toEqual([]);
  });

  it("starts the next run 30 seconds after the last began, with all that came meanwhile", async () => {
    const id = await aTool();
    await taskCreated();
    await ended(id, 1);

    await taskCreated();
    await taskCreated();
    await aMoment();
    expect(office.containers.programs.length).toBe(1);

    await nextStart();
    const [newest] = await ended(id, 2);
    expect(newest?.eventCount).toBe(2);
  });

  it("runs no more than a few at once", async () => {
    office.containers.script = untilStopped;
    const ids = [];
    for (let made = 0; made <= RUNS_AT_ONCE; made += 1) ids.push(await aTool());
    await taskCreated();
    await started(RUNS_AT_ONCE);
    await aMoment();
    expect(office.containers.programs.length).toBe(RUNS_AT_ONCE);

    await office.app.get(ShelfTools).switchOff(ids[0] ?? "", BY_CTO.author);
    await started(RUNS_AT_ONCE + 1);
  });

  it("keeps no more events than may wait, and records how many it dropped", async () => {
    const id = await aTool();
    const background = office.app.get(BackgroundRepository);
    office.alarm.on = true;
    for (let kept = 0; kept < WAITING_EVENTS + 2; kept += 1) {
      await background.keep(id, {
        id: crypto.randomUUID(),
        kind: "task.created",
        record: String(kept),
        at: NOW,
        projectIds: ["shown"],
        causes: [],
      });
    }
    office.alarm.on = false;
    office.app.get(ToolRuns).wake();

    const [run] = await ended(id, 1);
    expect(run).toMatchObject({ eventCount: WAITING_EVENTS, eventsDropped: 2 });
    expect(run?.events[0]?.record).toBe("2");
    expect(run?.events.length).toBe(20);
  });

  it("gives a failed run's events once more, then never again", async () => {
    office.containers.script = () => Promise.resolve(BROKEN);
    const id = await aTool();
    await taskCreated();
    await ended(id, 1);
    await nextStart();
    const [second, first] = await ended(id, 2);
    await nextStart();
    await aMoment();

    expect(first).toMatchObject({ state: "failed", eventsSkipped: 0 });
    expect(first?.error).toEqual({ message: "It is broken\uFFFD", file: "radar.js", line: 3 });
    expect(second).toMatchObject({ eventsSkipped: 1, events: [{ tries: 2 }] });
    expect(second?.events[0]?.id).toBe(first?.events[0]?.id);
    expect(office.containers.programs.length).toBe(2);
  });

  it("is stopped after enough failures in a row, until a user starts it again", async () => {
    office.containers.script = () => Promise.resolve(BROKEN);
    const id = await aTool();
    for (let run = 1; run <= FAILED_RUNS_IN_A_ROW; run += 1) {
      await taskCreated();
      await nextStart();
      await ended(id, run);
    }
    await vi.waitFor(() => expect(office.stopped).toMatchObject([{ toolId: id, why: "failing" }]));

    await taskCreated();
    await nextStart();
    await aMoment();
    expect(office.containers.programs.length).toBe(FAILED_RUNS_IN_A_ROW);

    await office.app.get(ShelfTools).startBackgroundAgain(id);
    await taskCreated();
    await nextStart();
    await ended(id, FAILED_RUNS_IN_A_ROW + 1);
    expect(office.stopped.length).toBe(1);
  });

  it("is stopped when it runs too often within an hour", async () => {
    const id = await aTool();
    for (let run = 1; run <= RUNS_AN_HOUR; run += 1) {
      await taskCreated();
      await nextStart();
      await started(run);
      await vi.waitFor(async () => {
        expect(await office.app.get(BackgroundRepository).running()).toEqual([]);
      });
    }
    await vi.waitFor(() =>
      expect(office.stopped).toMatchObject([{ toolId: id, why: "too-often" }]),
    );
  });

  it("never tells a tool of what it caused, nor two tools of each other's", async () => {
    vi.spyOn(office.app.get(OfficeWork), "task").mockImplementation((id) =>
      Promise.resolve(aTaskRecord(id, "shown")),
    );
    // Each Task a run makes is an event in turn, as Work would tell of it.
    office.containers.script = async (_program, reached) => {
      const made = await reached.answer({
        call: "create",
        content: {
          record: "task",
          title: "Another",
          description: "",
          projectId: "shown",
          priority: "normal",
          kind: "chore",
          tags: [],
        },
      });
      // Its own, as the other tool's run makes one at the same time.
      await taskCreated((made as { id: string }).id);
      return { kind: "done" };
    };
    const [one, other] = [await aTool(), await aTool()];
    await taskCreated();
    for (let step = 0; step < 6; step += 1) {
      await nextStart();
      await aMoment();
    }

    // One from the first Task, and one from the Task the other made of that; those tell neither.
    expect((await runsOf(one)).length).toBe(2);
    expect((await runsOf(other)).length).toBe(2);
    expect(office.creates.made.length).toBe(4);
    const [newest] = await runsOf(one);
    expect(newest?.eventsLeftOut).toBeGreaterThan(0);
  });

  it("counts what an open page was told of lately as behind what it creates", async () => {
    vi.spyOn(office.app.get(OfficeWork), "task").mockImplementation((id) =>
      Promise.resolve(aTaskRecord(id, "shown")),
    );
    const content = {
      record: "task",
      title: "Another",
      description: "",
      projectId: "shown",
      priority: "normal",
      kind: "chore",
      tags: [],
    } as const;
    const [one, other] = [await aTool(), await aTool()];
    const toldTo = (toolId: string) => office.told.filter((event) => event.toolId === toolId);
    /** The tool's open page makes a Task, and Work tells of it. */
    const creates = async (toolId: string) => {
      const opened = { toolId, version: 1, page: "page", openedBy: ANN };
      await office.app.get(ToolCalls).answer(opened, { call: "create", content });
      await taskCreated(office.creates.made.at(-1)?.recordId);
    };

    await creates(one);
    expect([toldTo(one).length, toldTo(other).length]).toEqual([0, 1]);
    await creates(other);
    expect([toldTo(one).length, toldTo(other).length]).toEqual([0, 1]);

    await office.schedule.advanceBy(TOLD_CAUSES_MS);
    await creates(other);
    expect(toldTo(one).length).toBe(1);
  });

  it("tells the tool of the user's answer to what it asked first", async () => {
    office.containers.script = async ({ events }, reached) => {
      if (events[0]?.kind === "request.answered") return { kind: "done" };
      const content = { record: "idea", title: "Try it", notes: "", projectId: null } as const;
      reached.log(JSON.stringify(await reached.answer({ call: "create", content })));
      return { kind: "done" };
    };
    const id = await askingTool();
    await taskCreated();
    const [run] = await ended(id, 1);
    const creates = office.app.get(ToolCreates);
    const [asked] = await creates.waitingRequests(id);
    const { log } = await office.app.get(ToolRecord).run(id, run?.id ?? "");
    expect(log).toEqual([JSON.stringify({ waiting: asked?.id })]);

    office.schedule.setTime(new Date(NOW.getTime() + 6 * 24 * 60 * 60 * 1000));
    const { id: created } = await creates.answer(id, asked?.id ?? "", true, ANN);

    const [newest] = await ended(id, 2);
    expect(newest?.events).toMatchObject([
      { kind: "request.answered", record: asked?.id, created },
    ]);
    expect(await creates.waitingRequests()).toEqual([]);
  });

  it("tells the background of a person's answer, an open page too, though they caused it", async () => {
    office.containers.script = async ({ events }, reached) => {
      if (events[0]?.kind === "question.answered") {
        reached.log(JSON.stringify(events[0]));
        return { kind: "done" };
      }
      const question = { person: "cto", question: "How are things?", material: "" };
      reached.log(JSON.stringify(await reached.answer({ call: "ask", ...question })));
      return { kind: "done" };
    };
    const id = await aToolThatAsks("asked");
    await taskCreated();
    const [run] = await ended(id, 1);
    const questions = office.app.get(ToolQuestions);
    const [asked] = await questions.waitingRequests(id);
    const { log } = await office.app.get(ToolRecord).run(id, run?.id ?? "");
    expect(log).toEqual([JSON.stringify({ waiting: asked?.id })]);

    await questions.answer(id, asked!.id, true, ANN);
    office.alarm.on = true;
    await questions.ended(asked!.id, { outcome: "answered", answer: "Fine." }, NOW);
    await nextStart();
    expect(office.told.map(({ event }) => event.kind)).toEqual(["task.created"]);
    office.alarm.on = false;
    await questions.tellEnded();

    const [newest] = await ended(id, 2);
    const event = { id: asked?.id, kind: "question.answered", record: asked?.id };
    expect(newest?.events).toMatchObject([{ ...event, outcome: "answered" }]);
    expect(newest?.events[0]).not.toHaveProperty("answer");
    const whole = await office.app.get(ToolRecord).run(id, newest?.id ?? "");
    expect(JSON.parse(whole.log[0] ?? "")).toMatchObject({ ...event, answer: "Fine." });
    expect(office.told.at(-1)?.event).toMatchObject({ ...event, answer: "Fine." });
  });

  it("tells an open page of its question's end though the tool declared no event", async () => {
    const id = await aToolThatAsks("allowed", ["task.created"]);
    const questions = office.app.get(ToolQuestions);
    const asked = { person: "cto", question: "How are things?", material: "" };
    const source = { toolId: id, version: 1, causes: [] };
    const byPage = await questions.ask({ ...source, openedBy: ANN }, asked);
    const inBackground = await questions.ask({ ...source, openedBy: null }, asked);
    for (const each of [byPage, inBackground]) {
      await questions.ended(each.id, { outcome: "stopped" }, NOW);
    }

    expect(office.told.map(({ event }) => event)).toMatchObject([
      { kind: "question.answered", record: byPage.id, outcome: "stopped" },
    ]);
    await aMoment();
    expect(office.containers.programs).toEqual([]);
  });

  it("never tells a tool, nor those behind its run, of what it changes itself", async () => {
    const [behind, changing, other] = [await aTool(), await aTool(), await aTool()];
    office.alarm.on = true;

    await runWithToolBehind(
      { toolId: changing, questionId: null, causes: [behind], name: "Report", version: 1 },
      () => taskCreated(),
    );

    expect(office.told.map(({ toolId }) => toolId)).toEqual([other]);
  });

  it("never tells a tool, nor those behind its question, of what the person asked does", async () => {
    const [behind, asking, other] = [await aTool(), await aToolThatAsks("allowed"), await aTool()];
    const { id: questionId } = await office.app
      .get(ToolQuestions)
      .ask(
        { toolId: asking, version: 1, openedBy: null, causes: [behind] },
        { person: "cto", question: "Plan it.", material: "" },
      );
    // So what the tools are told of waits.
    office.alarm.on = true;

    await runWithToolBehind({ toolId: asking, questionId, name: "Report", version: 1 }, () =>
      taskCreated(),
    );

    expect(office.told.map(({ toolId }) => toolId)).toEqual([other]);
    const [kept] = await office.app
      .get<Database>(DATABASE)
      .select({ causes: shelfToolEvents.causes })
      .from(shelfToolEvents)
      .where(eq(shelfToolEvents.toolId, other));
    // So what the other tool makes of it isn't told to them either.
    expect(kept?.causes).toEqual([asking, behind]);

    await taskCreated();
    expect(office.told.map(({ toolId }) => toolId)).toContain(asking);
  });

  it("leaves out what the tool asked first once it may no longer create it", async () => {
    office.containers.script = async (_program, reached) => {
      const content = { record: "idea", title: "Try it", notes: "", projectId: null } as const;
      await reached.answer({ call: "create", content });
      return { kind: "done" };
    };
    const id = await askingTool();
    await taskCreated();
    await ended(id, 1);
    const creates = office.app.get(ToolCreates);
    expect(await creates.waitingRequests(id)).toMatchObject([
      { toolName: "Release radar", toolIcon: "radar", toolColour: "green" },
    ]);

    await office.app.get(ShelfTools).takeBackAccess(id, "create-ideas");

    expect(await creates.waitingRequests(id)).toEqual([]);
  });

  it("starts none under the fire alarm, and gives what waited after the all clear", async () => {
    const id = await aTool();
    office.alarm.on = true;
    await taskCreated();
    await aMoment();
    expect(office.containers.programs).toEqual([]);

    office.alarm.on = false;
    office.app.get(ToolRuns).wake();
    await ended(id, 1);
  });

  it("stops a run at once under ASAP, and gives its events again as if never given", async () => {
    office.containers.script = untilStopped;
    const id = await aTool();
    await taskCreated();
    await started(1);

    office.alarm.on = true;
    office.app.get(ToolRuns).alarmSounded(false);
    await aMoment();
    expect(await runsOf(id)).toMatchObject([{ state: "running" }]);
    office.app.get(ToolRuns).alarmSounded(true);
    expect(await ended(id, 1)).toMatchObject([{ state: "stopped-by-alarm" }]);

    office.containers.script = () => Promise.resolve({ kind: "done" });
    await nextStart();
    office.alarm.on = false;
    office.app.get(ToolRuns).wake();
    expect((await ended(id, 2))[0]).toMatchObject({ state: "done", events: [{ tries: 1 }] });
  });

  it("cuts a run at a restart, and gives its events and all that waited after", async () => {
    office.containers.script = untilStopped;
    const id = await aTool();
    await taskCreated();
    await started(1);
    await taskCreated();

    await restart();

    expect(office.containers.removals).toBe(1);
    await nextStart();
    const [newest, cut] = await ended(id, 2);
    expect(cut).toMatchObject({ state: "cut", eventCount: 1 });
    expect(newest).toMatchObject({ state: "done", events: [{ tries: 2 }, { tries: 1 }] });
  });

  it("ends the run and drops what waits when the tool is switched off", async () => {
    office.containers.script = untilStopped;
    const id = await aTool();
    await taskCreated();
    await started(1);
    await taskCreated();

    await office.app.get(ShelfTools).switchOff(id, BY_CTO.author);
    expect(await ended(id, 1)).toMatchObject([{ state: "switched-off" }]);
    await taskCreated();
    await office.app.get(ShelfTools).switchOn(id);
    await nextStart();
    await aMoment();

    expect(office.containers.programs.length).toBe(1);
  });

  it("waits while Docker doesn't answer, says why, and runs once it does", async () => {
    const id = await aTool();
    office.containers.unavailable = "Cannot connect to the Docker daemon.";
    await taskCreated();
    await vi.waitFor(() =>
      expect(office.app.get(ToolRuns).waitsWhy(id)).toBe("Cannot connect to the Docker daemon."),
    );
    expect(await runsOf(id)).toEqual([]);

    office.containers.unavailable = undefined;
    await office.schedule.advanceBy(TRIED_AGAIN_MS);
    expect(await ended(id, 1)).toMatchObject([{ state: "done", events: [{ tries: 1 }] }]);
    await vi.waitFor(() => expect(office.app.get(ToolRuns).waitsWhy(id)).toBeNull());
  });

  it("ends a run whose end couldn't be written, and gives its events once more", async () => {
    const id = await aTool();
    const background = office.app.get(BackgroundRepository);
    const gone = new Error("The database is gone.");
    vi.spyOn(background, "end").mockRejectedValueOnce(gone);
    const cut = vi.spyOn(background, "cut").mockRejectedValue(gone);
    await taskCreated();
    await vi.waitFor(() => expect(cut).toHaveBeenCalled());
    expect(await runsOf(id)).toMatchObject([{ state: "running" }]);
    await vi.waitFor(() => expect(office.app.get(ToolRuns).waitsWhy(id)).not.toBeNull());
    await aMoment();

    cut.mockRestore();
    await office.schedule.advanceBy(TRIED_AGAIN_MS);
    expect(await ended(id, 2)).toMatchObject([
      { state: "done", events: [{ tries: 2 }] },
      { state: "cut" },
    ]);
  });

  it("says no more why it waits once nothing it may be told of waits", async () => {
    const id = await aTool();
    office.containers.unavailable = "Cannot connect to the Docker daemon.";
    await taskCreated();
    await vi.waitFor(() => expect(office.app.get(ToolRuns).waitsWhy(id)).not.toBeNull());

    await office.app.get(ShelfTools).takeBackAccess(id, "read-tasks");
    office.containers.unavailable = undefined;
    await office.schedule.advanceBy(TRIED_AGAIN_MS);

    await vi.waitFor(() => expect(office.app.get(ToolRuns).waitsWhy(id)).toBeNull());
    expect(await runsOf(id)).toEqual([]);
  });

  it("runs nothing in a test instance", async () => {
    const id = await aTool();
    await restart(true);
    await taskCreated();
    await nextStart();
    await aMoment();

    expect(office.containers.programs).toEqual([]);
    expect(await runsOf(id)).toEqual([]);
    expect(await office.app.get(BackgroundRepository).waiting()).toEqual([]);
    expect(office.told.length).toBe(1);
  });
});

function inMinutes(minutes: number): Date {
  return new Date(NOW.getTime() + minutes * 60_000);
}

async function lookAt(minutes: number): Promise<void> {
  office.schedule.setTime(inMinutes(minutes));
  await office.app.get(ToolScheduleClock).look();
}

async function nextDueOf(toolId: string): Promise<Date | null> {
  return (await office.app.get(ShelfTools).get(toolId)).scheduleNextDueAt;
}

describe("a schedule", { timeout: 60_000 }, () => {
  const HOURLY = { kind: "every", minutes: 60 } as const;
  const SCHEDULED: ToolAccess = { "run-on-schedule": "allowed" };

  async function aScheduledTool(access: ToolAccess = SCHEDULED): Promise<string> {
    const tools = office.app.get(ShelfTools);
    const { id } = await tools.create(
      { name: "Morning report", whatItDoes: "Reports.", icon: "sun", colour: "amber" },
      {
        changed: "Made it.",
        files: {
          write: [
            {
              path: "tool.json",
              text: JSON.stringify({
                format: 1,
                page: "index.html",
                access: { "read-tasks": "To see." },
                background: {
                  file: "report.js",
                  events: ["task.created"],
                  why: "To react.",
                  schedule: { every: 60, why: "To report." },
                },
              }),
            },
            { path: "index.html", text: "<p>Hi</p>" },
            { path: "report.js", text: "office.on('schedule.due', () => {});" },
          ],
          edit: [],
          remove: [],
        },
      },
      BY_CTO,
    );
    await tools.useReviewed(
      id,
      1,
      {
        access,
        projects: access["read-tasks"] ? pickedForAll({ "read-tasks": "allowed" }, EVERYWHERE) : {},
      },
      A_USER,
    );
    return id;
  }

  it("takes the suggested times as it is allowed, and runs the tool at each", async () => {
    const toolId = await aScheduledTool();
    expect(await office.app.get(ShelfTools).get(toolId)).toMatchObject({
      schedule: HOURLY,
      scheduleNextDueAt: inMinutes(60),
    });
    await lookAt(59);
    expect(await runsOf(toolId)).toEqual([]);
    await lookAt(60);
    const [run] = await ended(toolId, 1);
    expect(run?.events).toMatchObject([
      {
        kind: "schedule.due",
        record: toolId,
        at: inMinutes(60).toISOString(),
        dueTimes: 1,
        tries: 1,
      },
    ]);
    expect(await nextDueOf(toolId)).toEqual(inMinutes(120));
  });

  it("makes one event of the times missed, those under the fire alarm too", async () => {
    const toolId = await aScheduledTool();
    office.alarm.on = true;
    await lookAt(185);
    await lookAt(240);
    office.alarm.on = false;
    office.app.get(ToolRuns).wake();
    const [run] = await ended(toolId, 1);
    expect(run?.events).toMatchObject([{ at: inMinutes(240).toISOString(), dueTimes: 4 }]);
    expect(run?.events).toHaveLength(1);
  });

  it("counts from now when the times change, and keeps the next one otherwise", async () => {
    const toolId = await aScheduledTool();
    const tools = office.app.get(ShelfTools);
    office.schedule.setTime(inMinutes(5));
    await tools.rename(toolId, { name: "Evening report" });
    expect(await nextDueOf(toolId)).toEqual(inMinutes(60));
    await tools.setSchedule(toolId, { kind: "every", minutes: 15 });
    expect(await nextDueOf(toolId)).toEqual(inMinutes(15));
    await expect(tools.setSchedule(toolId, { kind: "every", minutes: 10 })).rejects.toThrow(
      "A tool runs every 15 or 30 minutes",
    );
  });

  it("is due no more while it is switched off or its access is taken back, whose times are gone", async () => {
    const toolId = await aScheduledTool();
    const tools = office.app.get(ShelfTools);
    await tools.switchOff(toolId, { kind: "user", user: ANN });
    expect(await nextDueOf(toolId)).toBeNull();
    office.schedule.setTime(inMinutes(150));
    await tools.switchOn(toolId);
    expect(await nextDueOf(toolId)).toEqual(inMinutes(180));
    await tools.takeBackAccess(toolId, "run-on-schedule");
    await lookAt(200);
    expect(await nextDueOf(toolId)).toBeNull();
    expect(await runsOf(toolId)).toEqual([]);
  });

  it("goes on with its events once the schedule is taken back, and drops the due times", async () => {
    const toolId = await aScheduledTool({
      ...SCHEDULED,
      "read-tasks": "allowed",
      "run-in-background": "allowed",
    });
    office.alarm.on = true;
    await lookAt(60);
    await taskCreated();
    await office.app.get(ShelfTools).takeBackAccess(toolId, "run-on-schedule");
    office.alarm.on = false;
    office.app.get(ToolRuns).wake();
    const [run] = await ended(toolId, 1);
    expect(run?.events.map(({ kind }) => kind)).toEqual(["task.created"]);
  });

  it("stops a run of the due times alone once the schedule is taken back, even as it starts", async () => {
    office.containers.script = untilStopped;
    const toolId = await aScheduledTool({
      ...SCHEDULED,
      "read-tasks": "allowed",
      "run-in-background": "allowed",
    });
    const background = office.app.get(BackgroundRepository);
    const start = background.start.bind(background);
    vi.spyOn(background, "start").mockImplementationOnce(async (run) => {
      const given = await start(run);
      await office.app.get(ShelfTools).takeBackAccess(toolId, "run-on-schedule");
      return given;
    });
    await lookAt(60);
    expect(await ended(toolId, 1)).toMatchObject([{ state: "switched-off" }]);
  });

  it("gives the due times without Runs in the background, and no other event", async () => {
    const toolId = await aScheduledTool({ ...SCHEDULED, "read-tasks": "allowed" });
    await taskCreated();
    await lookAt(60);
    const [run] = await ended(toolId, 1);
    expect(run?.events.map(({ kind }) => kind)).toEqual(["schedule.due"]);
  });
});
