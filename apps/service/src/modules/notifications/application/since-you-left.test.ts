import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { sinceYouLeftSchema, type SinceYouLeft } from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import type { SignedIn } from "../../../platform/http/signed-in-requests.js";
import { signedInAs } from "../../../platform/http/signed-in-requests.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { EventStreamModule } from "../../../platform/websocket/event-stream.module.js";
import { DecisionOpened } from "../../conversations/index.js";
import { ExperimentCameOut } from "../../experiments/index.js";
import { ShelfToolNotified } from "../../shelf-tools/index.js";
import { TaskPaused, TaskStateChanged } from "../../work/index.js";
import { RecordingPhonePush } from "../adapters/phone/recording-phone-push.js";
import { NotificationRaised } from "../domain/notification-events.js";
import { NowChanged } from "../domain/now-events.js";
import { NotificationsModule } from "../notifications.module.js";
import {
  NotificationsForTests,
  NotificationTimingForTests,
  UserActivityForTests,
} from "../ports/delivery.fixtures.js";
import { NotificationRepository } from "../ports/notification-repository.js";
import { NotificationTimingRepository } from "../ports/notification-timing-repository.js";
import {
  AccountUsageForTests,
  DeskLimitForTests,
  KnownPeopleForTests,
  NotificationsPortsForTestsModule,
  OfficeFireAlarmForTests,
  OfficeStatusCardsForTests,
  OfficeInitiativesForTests,
  OfficeTasksForTests,
  ResumePlansForTests,
  StandInChoicesWaitingForTests,
  ToolRequestsWaitingForTests,
  ToolsOnShelfForTests,
  ToolVersionsWaitingForTests,
  PullRequestsWaitingForTests,
  SkillUpdatesFoundForTests,
  OfficeUpdateAvailableForTests,
  WaitingInConversationsForTests,
  OfficeUsersForTests,
  OfficeOffBoardTasksForTests,
  ReadyAfterWaitsForTests,
  StartQueueForTests,
  TaskStageProgressForTests,
} from "../ports/notifications-ports.fixtures.js";
import { PhonePush } from "../ports/phone-push.js";
import { UserActivityRepository } from "../ports/user-activity-repository.js";

const NOTIFICATIONS_FOR_TESTS = NotificationsModule.register({
  imports: [NotificationsPortsForTestsModule],
  officeTasks: OfficeTasksForTests,
  officeInitiatives: OfficeInitiativesForTests,
  taskStageProgress: TaskStageProgressForTests,
  deskLimit: DeskLimitForTests,
  startQueue: StartQueueForTests,
  knownPeople: KnownPeopleForTests,
  accountUsage: AccountUsageForTests,
  officeStatusCards: OfficeStatusCardsForTests,
  officeFireAlarm: OfficeFireAlarmForTests,
  resumePlans: ResumePlansForTests,
  standInChoicesWaiting: StandInChoicesWaitingForTests,
  toolVersionsWaiting: ToolVersionsWaitingForTests,
  toolRequestsWaiting: ToolRequestsWaitingForTests,
  toolsOnShelf: ToolsOnShelfForTests,
  pullRequestsWaiting: PullRequestsWaitingForTests,
  skillUpdatesFound: SkillUpdatesFoundForTests,
  officeUpdateAvailable: OfficeUpdateAvailableForTests,
  waitingInConversations: WaitingInConversationsForTests,
  officeUsers: OfficeUsersForTests,
  officeOffBoardTasks: OfficeOffBoardTasksForTests,
  readyAfterWaits: ReadyAfterWaitsForTests,
});

/** A user of this test alone: the stored activity is one row a user for every test file. */
function aUser(name: string): SignedIn {
  return { userId: randomUUID(), name, signedInDeviceId: randomUUID() };
}

describe("Since you left, for each user", () => {
  let app: INestApplication;
  let url: string;
  let events: EventBus;
  let tasks: OfficeTasksForTests;
  const start = new Date();
  const minutes = (count: number): Date => new Date(start.getTime() + count * 60_000);

  beforeEach(async () => {
    // The activity runs on The Office's clock and the outcomes on the system's, both faked here.
    vi.useFakeTimers({ toFake: ["Date"] });
    ({ app, url } = await startTestApplication({
      database: true,
      imports: [EventsModule, EventStreamModule, NOTIFICATIONS_FOR_TESTS],
      // The Notifications its outcomes raise stay apart from the other files'.
      overrides: [{ provide: NotificationRepository, useValue: new NotificationsForTests() }],
    }));
    events = app.get(EventBus);
    tasks = app.get(OfficeTasksForTests);
  });

  afterEach(async () => {
    await app.close();
    vi.useRealTimers();
  });

  async function activeAt(user: SignedIn, at: Date): Promise<void> {
    vi.setSystemTime(at);
    const response = await fetch(`${url}/api/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signedInAs(user) },
      body: JSON.stringify({ page: { kind: "elsewhere" } }),
    });
    expect(response.status).toBe(204);
  }

  async function doneAt(title: string, at: Date, quiet = false): Promise<string> {
    vi.setSystemTime(at);
    const taskId = randomUUID();
    tasks.tasks = [
      ...tasks.tasks,
      {
        id: taskId,
        title,
        projectId: "p1",
        state: "done",
        pausedBy: undefined,
        resumesAt: undefined,
      },
    ];
    await events.publish(new TaskStateChanged(taskId, "in-progress", "done", quiet));
    return taskId;
  }

  async function sinceYouLeftOf(user: SignedIn): Promise<SinceYouLeft> {
    const response = await fetch(`${url}/api/now/since-you-left`, { headers: signedInAs(user) });
    expect(response.status).toBe(200);
    return sinceYouLeftSchema.parse(await response.json());
  }

  async function toldAt(tool: ShelfToolNotified["tool"], text: string, at: Date): Promise<void> {
    vi.setSystemTime(at);
    await events.publish(new ShelfToolNotified(tool, randomUUID(), text, { kind: "tool" }));
  }

  /** What Since you left lists under each tool, by the tool's name. */
  async function toolLinesOf(user: SignedIn): Promise<[string, string[]][]> {
    return (await sinceYouLeftOf(user)).fromTools.map(({ tool, messages }) => [
      tool.name,
      messages.map(({ line }) => line),
    ]);
  }
  it("has each Experiment's latest outcome since then, opened or not", async () => {
    const ann = aUser("Ann Lee");
    const experimentId = randomUUID();
    await activeAt(ann, minutes(0));
    for (const [at, reason] of [
      [1, "No score"],
      [2, "No command"],
    ] as const) {
      vi.setSystemTime(minutes(at));
      await events.publish(
        new ExperimentCameOut("p1", experimentId, "Faster unit tests", {
          kind: "could-not-start",
          reason,
        }),
      );
    }
    await activeAt(ann, minutes(20));

    const { experiments, finished } = await sinceYouLeftOf(ann);

    expect(finished).toEqual([]);
    expect(experiments).toEqual([
      {
        experimentId,
        projectId: "p1",
        line: "Faster unit tests couldn't start: No command.",
        occurredAt: minutes(2).toISOString(),
      },
    ]);
  });

  it("leaves out a Routine's run that ended quietly", async () => {
    const ann = aUser("Ann Lee");
    await activeAt(ann, minutes(0));
    const published = await doneAt("Published", minutes(1));
    await doneAt("Nothing found", minutes(2), true);
    await activeAt(ann, minutes(20));

    const { finished } = await sinceYouLeftOf(ann);

    expect(finished.map(({ taskId }) => taskId)).toEqual([published]);
  });

  it("begins at each user's own absence, with the outcomes since then", async () => {
    const [ann, ben] = [aUser("Ann Lee"), aUser("Ben Ito")];
    await activeAt(ann, minutes(0));
    await activeAt(ben, minutes(0));
    const first = await doneAt("Add a filter", minutes(1));
    await activeAt(ann, minutes(2));
    const second = await doneAt("Fix the header", minutes(10));
    // Both come back after an absence: Ann's began after her last activity, Ben's earlier.
    await activeAt(ann, minutes(20));
    await activeAt(ben, minutes(20));

    const [annSince, benSince] = [await sinceYouLeftOf(ann), await sinceYouLeftOf(ben)];

    expect(annSince.leftAt).toBe(minutes(2).toISOString());
    expect(annSince.finished.map(({ taskId }) => taskId)).toEqual([second]);
    expect(benSince.leftAt).toBe(minutes(0).toISOString());
    expect(benSince.finished.map(({ taskId }) => taskId)).toEqual([second, first]);
  });

  it("keeps a pause by the usage window as an outcome, unless its Stage waits for the choice of a Stand-in Engine", async () => {
    const ann = aUser("Ann Lee");
    await activeAt(ann, minutes(0));
    const refusal = {
      engineId: "claude-code",
      engineName: "Claude Code",
      window: "five-hour",
      resetsAt: minutes(300),
    };
    const [plain, waits] = [randomUUID(), randomUUID()];
    tasks.tasks = [plain, waits].map((id) => ({
      id,
      title: id,
      projectId: "p1",
      state: "paused",
      pausedBy: "usage-window",
      resumesAt: minutes(300),
    }));
    vi.setSystemTime(minutes(1));
    await events.publish(new TaskPaused(plain, "in-progress", "usage-window", refusal));
    await events.publish(
      new TaskPaused(waits, "in-progress", "usage-window", {
        ...refusal,
        awaitsStandInChoice: true,
      }),
    );
    await activeAt(ann, minutes(20));

    const { finished } = await sinceYouLeftOf(ann);

    expect(finished.map(({ taskId }) => taskId)).toEqual([plain]);
  });

  it("lists what tools told since the user left, folded a tool, without the tools they muted", async () => {
    const [ann, ben] = [aUser("Ann Lee"), aUser("Ben Ito")];
    app.get(OfficeUsersForTests).users = [{ id: ann.userId }, { id: ben.userId }];
    const [radar, doors] = ["Release radar", "Door log"].map((name) => ({
      id: randomUUID(),
      name,
      icon: "radar",
      colour: "blue",
    })) as [ShelfToolNotified["tool"], ShelfToolNotified["tool"]];
    app.get(ToolsOnShelfForTests).tools = [doors, radar];
    await activeAt(ann, minutes(0));
    await activeAt(ben, minutes(0));
    await toldAt(radar, "Before Ann left.", minutes(1));
    await activeAt(ann, minutes(2));
    await toldAt(radar, "Version 2 is out.", minutes(3));
    await toldAt(doors, "The door opened.", minutes(4));
    await toldAt(radar, "Version 3 is out.", minutes(5));
    await activeAt(ann, minutes(20));
    await activeAt(ben, minutes(20));

    expect(await toolLinesOf(ann)).toEqual([
      ["Release radar", ["Version 3 is out.", "Version 2 is out."]],
      ["Door log", ["The door opened."]],
    ]);

    // Muted after it was told, it leaves that user's list alone.
    const muted = await fetch(`${url}/api/account/notifications/muted-tools/${radar.id}`, {
      method: "PUT",
      headers: signedInAs(ann),
    });
    expect(muted.status).toBe(200);
    expect(await toolLinesOf(ann)).toEqual([["Door log", ["The door opened."]]]);
    expect((await toolLinesOf(ben)).map(([name]) => name)).toEqual(["Release radar", "Door log"]);
  });

  it("has no start for a user not yet seen, and tells every web of an outcome by now.changed", async () => {
    const announced: NowChanged[] = [];
    events.subscribe(NowChanged, (event) => void announced.push(event));
    await activeAt(aUser("Ann Lee"), minutes(0));
    await vi.waitFor(() => expect(announced.length).toBeGreaterThan(0));
    const seen = announced.length;

    await doneAt("Add a filter", minutes(1));

    await vi.waitFor(() => expect(announced.length).toBeGreaterThan(seen));
    expect(await sinceYouLeftOf(aUser("Cy Moss"))).toEqual({
      leftAt: null,
      finished: [],
      experiments: [],
      fromTools: [],
    });
  });
});

/** Noon of a day of the phone test's own, plus some minutes. */
function noon(minutes = 0): Date {
  return new Date(2103, 0, 1, 12, minutes);
}

describe("The phone, with two users", () => {
  let app: INestApplication;
  let url: string;
  let events: EventBus;
  let schedule: ManualSchedule;

  beforeEach(async () => {
    schedule = new ManualSchedule();
    schedule.setTime(noon());
    ({ app, url } = await startTestApplication({
      database: true,
      imports: [EventsModule, EventStreamModule, NOTIFICATIONS_FOR_TESTS],
      // Notifications, timing and activity of this test alone, on a clock of its own.
      overrides: [
        { provide: Schedule, useValue: schedule },
        { provide: NotificationRepository, useValue: new NotificationsForTests() },
        { provide: NotificationTimingRepository, useValue: new NotificationTimingForTests() },
        { provide: UserActivityRepository, useValue: new UserActivityForTests() },
      ],
    }));
    events = app.get(EventBus);
  });

  afterEach(async () => {
    await app.close();
  });

  async function active(user: SignedIn): Promise<void> {
    const response = await fetch(`${url}/api/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signedInAs(user) },
      body: JSON.stringify({ page: { kind: "elsewhere" } }),
    });
    expect(response.status).toBe(204);
  }

  it("goes to each user's phone once that user is away, whoever else is at the desk", async () => {
    const [ann, ben] = [aUser("Ann Lee"), aUser("Ben Ito")];
    app.get(OfficeUsersForTests).users = [{ id: ann.userId }, { id: ben.userId }];
    const raised: NotificationRaised[] = [];
    events.subscribe(NotificationRaised, (event) => void raised.push(event));
    await active(ann);
    await schedule.advanceTo(noon(3));
    await active(ben);
    const [thread, asked] = [
      { home: { kind: "task" } },
      {
        id: randomUUID(),
        taskId: randomUUID(),
        roleKey: "developer",
        questions: [{ kind: "open", question: "Keep it?" }],
        askedAt: noon(3),
      },
    ] as unknown as ConstructorParameters<typeof DecisionOpened>;
    await events.publish(new DecisionOpened(thread, asked));
    // One Notification, reaching each of them.
    expect(raised.map(({ userId }) => userId)).toEqual([ann.userId, ben.userId]);
    const id = raised[0]?.notification.id;
    expect(raised[1]?.notification.id).toBe(id);
    const pushedTo = (user: SignedIn): string[] =>
      (app.get(PhonePush) as RecordingPhonePush)
        .pushedTo(user.userId)
        .map((notification) => notification.id)
        .filter((pushed) => pushed === id);

    // Ann has been away the hold and the away delay by 12:10; Ben, at the desk at 12:03, not yet.
    await schedule.advanceTo(noon(10));
    expect(pushedTo(ann)).toEqual([id]);
    expect(pushedTo(ben)).toEqual([]);

    await schedule.advanceTo(noon(13));
    expect(pushedTo(ben)).toEqual([id]);
  });
});
