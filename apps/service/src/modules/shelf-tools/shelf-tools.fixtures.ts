import type { Provider } from "@nestjs/common";
import { PostgresAccessGivenRepository } from "./adapters/postgres/postgres-access-given-repository.js";
import { PostgresSecretUsesRepository } from "./adapters/postgres/postgres-secret-uses-repository.js";
import { PostgresToolSecretsRepository } from "./adapters/postgres/postgres-tool-secrets-repository.js";
import { ToolSecrets } from "./application/tool-secrets.js";
import { AccessGivenRepository } from "./ports/access-given-repository.js";
import { SecretUsesRepository } from "./ports/secret-uses-repository.js";
import { ToolSecretsRepository } from "./ports/tool-secrets-repository.js";
import {
  BackgroundContainers,
  ContainersUnavailable,
  type BackgroundEnd,
  type BackgroundOffice,
  type BackgroundProgram,
} from "./ports/background-containers.js";
import { OfficeAlarm } from "./ports/office-alarm.js";
import { toolBehind, type ToolBehind } from "../../platform/events/tool-behind.js";
import type { ProviderOverride } from "../../../test/test-application.js";
import { ShelfToolMentions } from "./adapters/conversations/shelf-tool-mentions.js";
import type { ShelfToolAuthor } from "./domain/shelf-tool.js";
import type { AppReading, OfficeInstalledApp } from "./domain/installed-app-read.js";
import type { RepositoryRead } from "./domain/repository-read.js";
import { ROWS_WITH_PROJECTS, type RowProjects, type ToolProjects } from "./domain/row-projects.js";
import type { AttachmentHome, ThreadHome } from "./domain/thread-and-attachment-read.js";
import type { AccessKey, AccessSetting } from "./domain/tool-access.js";
import type { ToolCallRefused, ToolRequest, ToolRequestAnswer } from "./domain/tool-call.js";
import type { CreateContent } from "./domain/tool-create.js";
import type { WorkChangeContent, WorkChangeKind } from "./domain/tool-work-change.js";
import { Internet, type RequestRules } from "./ports/internet.js";
import { OfficeAttachments, type OwnedAttachment } from "./ports/office-attachments.js";
import { OfficeCreates, type CreatingTool } from "./ports/office-creates.js";
import { OfficeWorkChanges } from "./ports/office-work-changes.js";
import { OfficeFonts } from "./ports/office-fonts.js";
import {
  OfficeProjects,
  OfficeStats,
  OfficeWork,
  type InitiativeRecord,
  type ReadProjects,
  type TasksQuery,
  type WholeTaskRecord,
} from "./ports/office-records.js";
import { PostgresToolQuestionsRepository } from "./adapters/postgres/postgres-tool-questions-repository.js";
import { PostgresToolWorkChangesRepository } from "./adapters/postgres/postgres-tool-work-changes-repository.js";
import { PostgresToolTokensRepository } from "./adapters/postgres/postgres-tool-tokens-repository.js";
import { ToolQuestions } from "./application/tool-questions.js";
import { ToolWorkChanges } from "./application/tool-work-changes.js";
import { ToolTokens } from "./application/tool-tokens.js";
import type { AskablePerson, QuestionEnding } from "./domain/tool-question.js";
import { OfficePeople, type QuestionToPut, type RefusalOfStart } from "./ports/office-people.js";
import { OfficeQueue, type HoldOfStarts } from "./ports/office-queue.js";
import { ToolQuestionsRepository } from "./ports/tool-questions-repository.js";
import { ToolWorkChangesRepository } from "./ports/tool-work-changes-repository.js";
import { ToolTokensRepository } from "./ports/tool-tokens-repository.js";
import { OfficeInstalledApps } from "./ports/office-installed-apps.js";
import { OfficeRepositories } from "./ports/office-repositories.js";
import { OfficeThreads } from "./ports/office-threads.js";
import { OperatedTabs } from "./ports/operated-tabs.js";
import { SessionMakers, type SessionMaker } from "./ports/session-makers.js";
import { ToolFileStore } from "./ports/tool-file-store.js";
import { ToolsFolderSetting } from "./ports/tools-folder-setting.js";
import { ChosenToolsFolder, FilesInMemory } from "./tool-files.fixtures.js";
import { ToolThreads, type ToolVersionMade } from "./ports/tool-threads.js";

export const CTO_CHAT = "0b0f7a52-6a3e-4f0c-9b1e-3f5a2f0c7d11";

export const EVERYWHERE: RowProjects = { projects: null, officeWide: true };

/** The user who gives a tool its access. */
export const A_USER = {
  kind: "user",
  user: { userId: "user-ann", name: "Ann Lee" },
} as const satisfies ShelfToolAuthor;

export function inProjects(...projects: string[]): RowProjects {
  return { projects, officeWide: false };
}

/** The same Projects picked for each row `access` allows that takes them. */
export function pickedForAll(
  access: Readonly<Partial<Record<AccessKey, AccessSetting>>>,
  picked: RowProjects = EVERYWHERE,
): ToolProjects {
  return Object.fromEntries(
    ROWS_WITH_PROJECTS.filter((key) => (access[key] ?? "off") !== "off").map((key) => [
      key,
      picked,
    ]),
  );
}

/** A session of the Planner's that no user asked for anything in. */
export const UNASKED_SESSION = "unasked-session";
const SESSION_ROLES: Readonly<Record<string, string>> = {
  "cto-session": "cto",
  "planner-session": "planner",
  [UNASKED_SESSION]: "planner",
};

/**
 * The session "cto-session" is the CTO's, on Ann's word, in the chat Thread `CTO_CHAT`;
 * "planner-session" is the Planner's alike, for what nobody does on their own work.
 */
export class CtosSession extends SessionMakers {
  mayUseWeb = true;
  mayRunAnything = false;
  mayCaptureIdeas = true;
  mayCreateTasks = true;
  mayChangeWork = true;
  mayMoveWork = true;
  mayReadFiles = true;
  mayWriteFiles = true;
  mayLookAtApps = true;

  makerIn(sessionId: string): Promise<SessionMaker | undefined> {
    const roleKey = SESSION_ROLES[sessionId];
    return Promise.resolve(
      roleKey !== undefined
        ? {
            roleKey,
            askedBy:
              sessionId === UNASKED_SESSION ? undefined : { userId: "user-ann", name: "Ann Lee" },
            threadId: CTO_CHAT,
            mayUseWeb: this.mayUseWeb,
            mayRunAnything: this.mayRunAnything,
            mayCaptureIdeas: this.mayCaptureIdeas,
            mayCreateTasks: this.mayCreateTasks,
            mayChangeWork: this.mayChangeWork,
            mayMoveWork: this.mayMoveWork,
            mayReadFiles: this.mayReadFiles,
            mayWriteFiles: this.mayWriteFiles,
            mayLookAtApps: this.mayLookAtApps,
          }
        : undefined,
    );
  }
}

export class CtosChat extends ToolThreads {
  readonly cards: ToolVersionMade[] = [];

  chatOf(threadId: string): Promise<string | undefined> {
    return Promise.resolve(threadId === CTO_CHAT ? "cto" : undefined);
  }

  postVersion(_sessionId: string, made: ToolVersionMade): Promise<void> {
    this.cards.push(made);
    return Promise.resolve();
  }
}

export class SwitchedTabs extends OperatedTabs {
  operated = false;

  isOperated(): boolean {
    return this.operated;
  }
}

class NamedFonts extends OfficeFonts {
  read(font: string): Promise<Uint8Array> {
    return Promise.resolve(new TextEncoder().encode(font));
  }
}

/** Answers every request with its address, and keeps the rules each was sent under. */
export class EchoingInternet extends Internet {
  readonly sent: { readonly request: ToolRequest; readonly rules: RequestRules }[] = [];
  status = 200;
  /** What each request is refused with, while it is set. */
  refusal: ToolCallRefused | undefined;

  send(request: ToolRequest, rules: RequestRules): Promise<ToolRequestAnswer> {
    if (this.refusal) return Promise.reject(this.refusal);
    this.sent.push({ request, rules });
    if (rules.secret) rules.onSecretSent?.();
    return Promise.resolve({
      status: this.status,
      headers: [["content-type", "text/plain"]],
      body: new TextEncoder().encode(request.address),
      address: request.address,
    });
  }
}

/** The ids of the records `officeRecordStandIns` holds, by the Project they are in, `shown` or `outside`. */
export const RECORDS = {
  shownTask: "10000000-0000-4000-8000-000000000001",
  outsideTask: "10000000-0000-4000-8000-000000000002",
  bothInitiative: "20000000-0000-4000-8000-000000000001",
  shownInitiative: "20000000-0000-4000-8000-000000000002",
  outsideInitiative: "20000000-0000-4000-8000-000000000003",
  emptyInitiative: "20000000-0000-4000-8000-000000000004",
  shownRoadmap: "30000000-0000-4000-8000-000000000001",
  outsideRoadmap: "30000000-0000-4000-8000-000000000002",
  shownIdea: "40000000-0000-4000-8000-000000000001",
  outsideIdea: "40000000-0000-4000-8000-000000000002",
  officeWideIdea: "40000000-0000-4000-8000-000000000003",
} as const;

const AT = new Date("2026-12-01T10:00:00.000Z");
const SPEND = { tokens: 100, estimatedCostUsd: 1 };
/** On every record, as a field no tool may read. */
const UNREAD = { secret: "never read" };

export function aTaskRecord(id: string, projectId: string, createdAt = AT): WholeTaskRecord {
  return {
    ...UNREAD,
    id,
    title: `Task in ${projectId}`,
    kind: "feature",
    state: "ready",
    priority: "normal",
    tags: ["ui"],
    projectId,
    initiativeId: RECORDS.bothInitiative,
    createdAt,
    endedAt: null,
    description: "Why.",
    plan: "How.",
    definitionOfDone: ["It works."],
  };
}

class RecordedProjects extends OfficeProjects {
  list() {
    const mark = { ...UNREAD, label: "AB", colour: "teal" };
    const repositoryUrl = "https://ann:hunter2@example.com/a/b.git";
    return Promise.resolve([
      { ...UNREAD, id: "shown", name: "Shown", mark, repositoryUrl },
      { ...UNREAD, id: "outside", name: "Outside", mark, repositoryUrl: null },
    ]);
  }
}

function anInitiativeRecord(id: string, tasks: InitiativeRecord["tasks"]): InitiativeRecord {
  return { ...UNREAD, id, name: "Stats", state: "active", outcome: "Better.", tasks };
}

function heldBy(projectId: string) {
  return [{ projectIds: [projectId] }];
}

class RecordedWork extends OfficeWork {
  constructor(private readonly records: readonly WholeTaskRecord[]) {
    super();
  }

  tasks({ projects, initiative, state, after, limit }: TasksQuery) {
    return Promise.resolve(
      this.records
        .filter(({ projectId }) => projects === "all" || projects.includes(projectId))
        .filter(({ initiativeId }) => initiative === undefined || initiativeId === initiative)
        .filter((task) => state === undefined || task.state === state)
        .filter(({ createdAt }) => after === undefined || createdAt < after.at)
        .slice(0, limit),
    );
  }

  task(id: string) {
    return Promise.resolve(this.records.find((task) => task.id === id));
  }

  initiatives() {
    const shown = { id: RECORDS.shownTask, projectId: "shown" };
    const outside = { id: RECORDS.outsideTask, projectId: "outside" };
    return Promise.resolve([
      anInitiativeRecord(RECORDS.bothInitiative, [shown, outside]),
      anInitiativeRecord(RECORDS.outsideInitiative, [outside]),
      anInitiativeRecord(RECORDS.emptyInitiative, []),
    ]);
  }

  roadmaps() {
    const roadmap = { ...UNREAD, name: "2027", goal: "Grow.", archived: false };
    const waiting = { ...UNREAD, state: "waiting" };
    return Promise.resolve([
      {
        ...roadmap,
        id: RECORDS.shownRoadmap,
        projectIds: ["shown", "outside"],
        items: [
          {
            ...waiting,
            kind: "idea" as const,
            id: RECORDS.shownIdea,
            projectIds: ["shown"],
            stateWithoutWaits: "ready-to-shape",
            heldBackBy: heldBy("outside"),
          },
          {
            ...waiting,
            kind: "initiative" as const,
            id: RECORDS.bothInitiative,
            projectIds: ["shown", "outside"],
            stateWithoutWaits: "active",
            heldBackBy: [...heldBy("shown"), ...heldBy("outside")],
          },
          {
            ...waiting,
            kind: "idea" as const,
            id: RECORDS.officeWideIdea,
            projectIds: [],
            stateWithoutWaits: "ready-to-shape",
            heldBackBy: heldBy("shown"),
          },
        ],
      },
      { ...roadmap, id: RECORDS.outsideRoadmap, projectIds: ["outside"], items: [] },
    ]);
  }

  ideas() {
    const idea = { ...UNREAD, title: "Export", notes: "As CSV.", state: "new" };
    return Promise.resolve([
      { ...idea, id: RECORDS.shownIdea, projectId: "shown" },
      { ...idea, id: RECORDS.outsideIdea, projectId: "outside" },
      { ...idea, id: RECORDS.officeWideIdea, projectId: null },
    ]);
  }
}

/** Answers figures of every Project whatever it is asked, and keeps the Projects each read asked for. */
export class RecordedStats extends OfficeStats {
  readonly asked: ReadProjects[] = [];
  grafana = true;

  thisWeek(projects: ReadProjects) {
    this.asked.push(projects);
    const tokens = { ...UNREAD, input: 1, output: 2, cacheRead: 3, cacheCreation: 4 };
    return Promise.resolve({
      ...UNREAD,
      weekStartsAt: AT,
      tasksDone: 2,
      stageRetries: 1,
      topTasks: [{ ...UNREAD, taskId: RECORDS.shownTask, projectId: "shown", tokens: 9 }],
      days: [{ ...UNREAD, day: "2026-12-01", tokens }],
    });
  }

  overTime(_query: unknown, projects: ReadProjects) {
    this.asked.push(projects);
    if (!this.grafana) return Promise.resolve(undefined);
    const spend = { ...UNREAD, ...SPEND };
    const names = ["Shown", "Its old name", "Another old name", ""];
    return Promise.resolve({
      ...UNREAD,
      from: AT,
      to: AT,
      usage: [{ ...UNREAD, at: AT, groups: names.map((name) => ({ ...spend, name })) }],
      costliestTasks: [
        { ...spend, taskId: RECORDS.shownTask, projectId: "shown" },
        { ...spend, taskId: RECORDS.outsideTask, projectId: "outside" },
      ],
      costliestInitiatives: [
        { ...spend, initiativeId: RECORDS.shownInitiative, projectIds: ["shown"] },
        { ...spend, initiativeId: RECORDS.bothInitiative, projectIds: ["shown", "outside"] },
        { ...spend, initiativeId: RECORDS.emptyInitiative, projectIds: [] },
      ],
    });
  }
}

/** Projects, Work and Telemetry for what a tool reads. */
export function officeRecords(
  stats: OfficeStats = new RecordedStats(),
  tasks: readonly WholeTaskRecord[] = [
    aTaskRecord(RECORDS.shownTask, "shown"),
    aTaskRecord(RECORDS.outsideTask, "outside"),
  ],
): { projects: OfficeProjects; work: OfficeWork; stats: OfficeStats } {
  return { projects: new RecordedProjects(), work: new RecordedWork(tasks), stats };
}

/** GitHub, holding what is at example.com as `a/b`; each list has 2 pages of one tag. */
export class RecordedRepositories extends OfficeRepositories {
  readonly asked: RepositoryRead[] = [];
  /** What the next read fails with. */
  failure: Error | undefined;

  nameOf(repositoryUrl: string): string | undefined {
    return new URL(repositoryUrl).hostname === "example.com" ? "a/b" : undefined;
  }

  read(_repositoryUrl: string, asked: RepositoryRead): Promise<object> {
    this.asked.push(asked);
    const { failure } = this;
    this.failure = undefined;
    if (failure) return Promise.reject(failure);
    if (asked.call === "repository.files") return Promise.resolve({ entries: [] });
    if (asked.call === "repository.file") {
      const file = asked.path === "gone.md" ? null : { bytes: Buffer.from("# Radar"), size: 7 };
      return Promise.resolve({ file });
    }
    return Promise.resolve({
      tags: [{ name: `v${asked.page}`, commit: "c0ffee" }],
      nextPage: asked.page === 1 ? 2 : null,
    });
  }
}

export const THREADS = {
  shown: "60000000-0000-4000-8000-000000000001",
  outside: "60000000-0000-4000-8000-000000000002",
  onBoth: "60000000-0000-4000-8000-000000000003",
} as const;

/** One Thread on each of three records, with three messages, the first two on its first page. */
export class RecordedThreads extends OfficeThreads {
  private readonly homes = new Map<string, ThreadHome>([
    [THREADS.shown, { kind: "task", id: RECORDS.shownTask }],
    [THREADS.outside, { kind: "task", id: RECORDS.outsideTask }],
    [THREADS.onBoth, { kind: "initiative", id: RECORDS.bothInitiative }],
  ]);

  on({ id }: ThreadHome) {
    const threads = [...this.homes].filter(([, home]) => home.id === id);
    const thread = { ...UNREAD, kind: "stage" as const, title: "Implement", person: "Jim" };
    return Promise.resolve(threads.map(([each]) => ({ ...thread, id: each, startedAt: AT })));
  }

  homeOf(threadId: string) {
    return Promise.resolve(this.homes.get(threadId));
  }

  messagesOf(threadId: string, after: string | undefined) {
    if (!this.homes.has(threadId)) return Promise.resolve(undefined);
    const message = { ...UNREAD, at: AT, writtenBy: "Jim, the Developer", text: "Done." };
    const ids = after === undefined ? MESSAGES.slice(0, 2) : MESSAGES.slice(2);
    return Promise.resolve({
      messages: ids.map((id) => ({ ...message, id })),
      more: after === undefined,
    });
  }
}

/** The messages of each Thread. */
export const MESSAGES = [
  "70000000-0000-4000-8000-000000000001",
  "70000000-0000-4000-8000-000000000002",
  "70000000-0000-4000-8000-000000000003",
] as const;

export const ATTACHMENTS = {
  shown: "80000000-0000-4000-8000-000000000001",
  shownIdeas: "80000000-0000-4000-8000-000000000002",
  outside: "80000000-0000-4000-8000-000000000003",
  officeWide: "80000000-0000-4000-8000-000000000004",
  onBoth: "80000000-0000-4000-8000-000000000005",
  link: "80000000-0000-4000-8000-000000000006",
  filesSpaceLink: "80000000-0000-4000-8000-000000000007",
  large: "80000000-0000-4000-8000-000000000008",
} as const;

/** Attachments of every kind of record; each file has 2 parts of text and is a zip of one file. */
export class RecordedAttachments extends OfficeAttachments {
  /** The ids of those opened, whose name and kind alone weren't enough. */
  readonly opened: string[] = [];
  private readonly records: readonly OwnedAttachment[] = [
    anAttachment(ATTACHMENTS.shown, { kind: "task", id: RECORDS.shownTask }),
    anAttachment(ATTACHMENTS.shownIdeas, { kind: "idea", id: RECORDS.shownIdea }),
    anAttachment(ATTACHMENTS.outside, { kind: "task", id: RECORDS.outsideTask }),
    anAttachment(ATTACHMENTS.officeWide, { kind: "idea", id: RECORDS.officeWideIdea }),
    anAttachment(ATTACHMENTS.onBoth, { kind: "initiative", id: RECORDS.bothInitiative }),
    {
      ...anAttachment(ATTACHMENTS.link, { kind: "task", id: RECORDS.shownTask }),
      ...A_LINK,
      kind: "link",
      address: "https://example.com/board",
    },
    {
      ...anAttachment(ATTACHMENTS.filesSpaceLink, { kind: "task", id: RECORDS.shownTask }),
      ...A_LINK,
      kind: "files-space-link",
    },
    {
      ...anAttachment(ATTACHMENTS.large, { kind: "task", id: RECORDS.shownTask }),
      size: 10 * 1024 * 1024 + 1,
    },
  ];

  of(owner: AttachmentHome) {
    return Promise.resolve(this.records.filter((each) => each.owner.id === owner.id));
  }

  find(id: string) {
    return Promise.resolve(this.records.find((each) => each.id === id));
  }

  text(id: string, zipFile: string | undefined, from: number) {
    this.opened.push(id);
    return Promise.resolve({
      text: `${zipFile ?? "it"} from ${from}`,
      next: from === 0 ? 9 : null,
    });
  }

  zipFiles(id: string) {
    this.opened.push(id);
    return Promise.resolve([{ ...UNREAD, path: "a.txt", size: 3 }]);
  }

  bytes(id: string) {
    this.opened.push(id);
    return Promise.resolve(Buffer.from("# Radar"));
  }
}

const A_LINK = { mediaType: null, size: null };

function anAttachment(id: string, owner: AttachmentHome): OwnedAttachment {
  return {
    ...UNREAD,
    id,
    owner,
    kind: "document",
    name: "notes.md",
    mediaType: "text/markdown",
    size: 7,
    address: null,
    addedAt: AT,
  };
}

export const INSTALLED_APPS = {
  open: "50000000-0000-4000-8000-000000000001",
  closed: "50000000-0000-4000-8000-000000000002",
} as const;

/** Two Installed apps, the second one's logs closed to Agents. */
export class RecordedInstalledApps extends OfficeInstalledApps {
  readonly asked: { readonly appId: string; readonly reading: AppReading }[] = [];

  list(): Promise<readonly OfficeInstalledApp[]> {
    const app = { projectId: "shown", projectName: "Shown", mark: "production" as const };
    return Promise.resolve([
      {
        ...app,
        id: INSTALLED_APPS.open,
        name: "Radar",
        openToAgents: { status: true, logs: true },
      },
      {
        ...app,
        id: INSTALLED_APPS.closed,
        name: "Ledger",
        openToAgents: { status: true, logs: false },
      },
    ]);
  }

  read(appId: string, reading: AppReading): Promise<object> {
    this.asked.push({ appId, reading });
    return Promise.resolve({
      readAt: AT,
      ending: "succeeded",
      reason: null,
      output: `${reading} of it`,
      ...(reading === "status" && { version: "1.2.0", health: "healthy" }),
    });
  }
}

/** Andy and Jim, who have a chat, for a tool to ask; each question stays until the test ends it. */
export class RecordedPeople extends OfficePeople {
  people: readonly AskablePerson[] = [
    { roleKey: "cto", name: "Andy" },
    { roleKey: "developer", name: "Jim" },
  ];

  askable(): Promise<readonly AskablePerson[]> {
    return Promise.resolve(this.people);
  }

  readonly asked: { readonly question: QuestionToPut; readonly threadId: string }[] = [];
  /** How the question of a Thread stands, by the Thread's id; a Thread not here is gone. */
  readonly endings = new Map<string, QuestionEnding | "answering">();
  /** What the next question fails with. */
  failure: Error | undefined;

  ask(question: QuestionToPut, threadId: string): Promise<void> {
    const { failure } = this;
    this.failure = undefined;
    if (failure) return Promise.reject(failure);
    this.asked.push({ question, threadId });
    this.endings.set(threadId, "answering");
    return Promise.resolve();
  }

  endingOf(threadId: string): Promise<QuestionEnding | "answering" | undefined> {
    return Promise.resolve(this.endings.get(threadId));
  }

  /** What a start in a tool's Thread is refused with. */
  refusalOfStart: RefusalOfStart | undefined;

  holdStartsBy(refusal: RefusalOfStart): void {
    this.refusalOfStart = refusal;
  }
}

/** Work's queue: asks what holds a tool's Tasks, and counts how often it was released. */
export class RecordedQueue extends OfficeQueue {
  holdOf: ((toolId: string) => Promise<HoldOfStarts | undefined>) | undefined;
  releases = 0;

  holdStartsBy(hold: (toolId: string) => Promise<HoldOfStarts | undefined>): void {
    this.holdOf = hold;
  }

  release(): Promise<void> {
    this.releases += 1;
    return Promise.resolve();
  }
}

/** The questions a tool puts, what it changes and starts, and the tokens of its day, kept in Postgres; they need an `OfficeAlarm`. */
export const TOOL_QUESTIONS_PROVIDERS: Provider[] = [
  { provide: ToolQuestionsRepository, useClass: PostgresToolQuestionsRepository },
  { provide: ToolTokensRepository, useClass: PostgresToolTokensRepository },
  { provide: ToolWorkChangesRepository, useClass: PostgresToolWorkChangesRepository },
  ToolQuestions,
  ToolTokens,
  ToolWorkChanges,
];

/** What a request takes a tool's secrets by, and what the record keeps of it, and of the access given. */
export const TOOL_SECRETS_PROVIDERS: Provider[] = [
  { provide: ToolSecretsRepository, useClass: PostgresToolSecretsRepository },
  { provide: SecretUsesRepository, useClass: PostgresSecretUsesRepository },
  { provide: AccessGivenRepository, useClass: PostgresAccessGivenRepository },
  ToolSecrets,
];

export function officeRecordStandIns(
  given?: OfficeStats,
  creates: OfficeCreates = new RecordedCreates(),
  repositories: OfficeRepositories = new RecordedRepositories(),
  installedApps: OfficeInstalledApps = new RecordedInstalledApps(),
  people: OfficePeople = new RecordedPeople(),
  queue: OfficeQueue = new RecordedQueue(),
  workChanges: OfficeWorkChanges = new RecordedWorkChanges(),
) {
  const { projects, work, stats } = officeRecords(given);
  return [
    { provide: OfficeProjects, useValue: projects },
    { provide: OfficeWork, useValue: work },
    { provide: OfficeStats, useValue: stats },
    { provide: OfficeCreates, useValue: creates },
    { provide: OfficeRepositories, useValue: repositories },
    { provide: OfficeInstalledApps, useValue: installedApps },
    { provide: OfficePeople, useValue: people },
    { provide: OfficeQueue, useValue: queue },
    { provide: OfficeWorkChanges, useValue: workChanges },
    { provide: OfficeThreads, useValue: new RecordedThreads() },
    { provide: OfficeAttachments, useValue: new RecordedAttachments() },
  ];
}

/** Work, for what a tool creates: keeps each record it is asked for, and finds a title of spaces wrong. */
export class RecordedCreates extends OfficeCreates {
  readonly made: { content: CreateContent; recordId: string; by: CreatingTool }[] = [];
  alarm = false;
  /** What the next create fails with. */
  failure: Error | undefined;

  isStoppedByAlarm(): Promise<boolean> {
    return Promise.resolve(this.alarm);
  }

  problems({ title }: CreateContent): readonly string[] {
    return title.trim() === "" ? ["Give it a title."] : [];
  }

  create(content: CreateContent, recordId: string, by: CreatingTool): Promise<void> {
    const { failure } = this;
    this.failure = undefined;
    if (failure) return Promise.reject(failure);
    this.made.push({ content, recordId, by });
    return Promise.resolve();
  }
}

/** Work, for what a tool changes and starts: keeps each, with the tool behind it as it was made. */
export class RecordedWorkChanges extends OfficeWorkChanges {
  readonly made: {
    readonly content: WorkChangeContent;
    readonly by: CreatingTool;
    readonly behind: ToolBehind | undefined;
  }[] = [];
  readonly stopped = new Set<WorkChangeKind>();
  /** What the next check, or the next change, fails with. */
  checkFailure: Error | undefined;
  failure: Error | undefined;

  isStoppedByAlarm(record: WorkChangeKind): Promise<boolean> {
    return Promise.resolve(this.stopped.has(record));
  }

  check(): Promise<void> {
    const { checkFailure } = this;
    this.checkFailure = undefined;
    return checkFailure ? Promise.reject(checkFailure) : Promise.resolve();
  }

  make(content: WorkChangeContent, by: CreatingTool): Promise<void> {
    const { failure } = this;
    this.failure = undefined;
    if (failure) return Promise.reject(failure);
    this.made.push({ content, by, behind: toolBehind() });
    return Promise.resolve();
  }
}

/** How a scripted run goes: what the tool's code does with The Office, until its end or the signal's. */
export type ScriptedRun = (
  program: BackgroundProgram,
  office: BackgroundOffice,
  signal: AbortSignal,
) => Promise<BackgroundEnd>;

/** Containers that hold no code: each run goes by the test's script, and is kept with what it was given. */
export class ScriptedContainers extends BackgroundContainers {
  readonly programs: BackgroundProgram[] = [];
  script: ScriptedRun = () => Promise.resolve({ kind: "done" });
  /** Docker's words while it doesn't answer. */
  unavailable: string | undefined;
  /** How often what an earlier start left was removed. */
  removals = 0;

  prepare(): Promise<void> {
    return this.answering();
  }

  async run(
    program: BackgroundProgram,
    office: BackgroundOffice,
    signal: AbortSignal,
  ): Promise<BackgroundEnd> {
    await this.answering();
    this.programs.push(program);
    return this.script(program, office, signal);
  }

  async removeLeftovers(): Promise<void> {
    await this.answering();
    this.removals += 1;
  }

  private answering(): Promise<void> {
    return this.unavailable === undefined
      ? Promise.resolve()
      : Promise.reject(new ContainersUnavailable(this.unavailable));
  }
}

/** A script that goes on until it is stopped. */
export const untilStopped: ScriptedRun = (_program, _office, signal) =>
  new Promise((resolve) => {
    const stop = (): void => resolve({ kind: "stopped" });
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });

export class SwitchedAlarm extends OfficeAlarm {
  on = false;

  isOn(): Promise<boolean> {
    return Promise.resolve(this.on);
  }
}

/** What stands in for Conversations, Page bridge, the Files spaces, The Office's records, the internet and the fonts in a test of this module alone. */
export function shelfToolStandIns(
  chat = new CtosChat(),
  tabs = new SwitchedTabs(),
  internet: Internet = new EchoingInternet(),
  session = new CtosSession(),
  creates: OfficeCreates = new RecordedCreates(),
  files: ToolFileStore = new FilesInMemory(),
  toolsFolder: ToolsFolderSetting = new ChosenToolsFolder(),
): ProviderOverride[] {
  return [
    { provide: SessionMakers, useValue: session },
    { provide: ToolThreads, useValue: chat },
    { provide: OperatedTabs, useValue: tabs },
    { provide: Internet, useValue: internet },
    { provide: ToolFileStore, useValue: files },
    { provide: ToolsFolderSetting, useValue: toolsFolder },
    ...officeRecordStandIns(undefined, creates),
    { provide: OfficeFonts, useValue: new NamedFonts() },
    { provide: ShelfToolMentions, useValue: {} },
    { provide: BackgroundContainers, useValue: new ScriptedContainers() },
    { provide: OfficeAlarm, useValue: new SwitchedAlarm() },
  ];
}
