import { ADD_TASK_ACTION, WRITE_INITIATIVE_OUTCOME_ACTION } from "@the-office/contracts";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectable, Module, type INestApplication } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { startTestApplication } from "../../../../test/test-application.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { OfficeDataModule } from "../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../platform/websocket/event-stream.module.js";
import {
  ConversationsModule,
  DecisionService,
  LIST_PIPELINES_TOOL,
  LIST_STAGE_TEMPLATES_TOOL,
  ProposalService,
  READ_REPOSITORY_TOOL,
  READ_STAGE_HISTORY_TOOL,
  ThreadRunner,
  SessionThreads,
  ThreadCards,
  ThreadService,
  WorkThreads,
} from "../../conversations/index.js";
import {
  EngineModule,
  OfficeToolRegistry,
  ScriptedEngine,
  ScriptedEngineModule,
  type SessionScript,
} from "../../engine/index.js";
import {
  EngineCascade,
  MemoryService,
  PeopleModule,
  RoleCards,
  sessionRole,
  type SessionRole,
} from "../../people/index.js";
import { EngineCascadeStandIn } from "../../people/index.fixtures.js";
import { FilesSpaceToolStandIns } from "../../files/index.fixtures.js";
import { PipelineLibrary, PipelineLibraryModule } from "../../pipelines/index.js";
import {
  EnvironmentChecks,
  CiFailureTasks,
  IssueTasks,
  IssueWriteBack,
  ProjectActions,
  ProjectFeatures,
  ProjectService,
  RunEnvironmentSwitchRegistry,
  SessionPeople as ProjectsSessionPeople,
  TaskBases,
  TestTargets,
  TestTargetsChatThreads,
  TestTargetsSetUpTasks,
  WorkstationCommands,
} from "../../projects/index.js";
import type { Initiative } from "../domain/initiative.js";
import {
  KnownProjectsForTests,
  KnownEngineCascadeForTests,
  NewProjectsForTests,
  AccountWindowsForTests,
  AccountWindowRatiosForTests,
  DayUsageForTests,
  DayOutcomesForTests,
  TaskTokensForTests,
  ModelPricesForTests,
  ProjectBranchPublicationsForTests,
  ProjectInitiativeBranchesForTests,
  ProjectBranchDeletionsForTests,
  ProjectGitStatesForTests,
  ProjectGitStateOperationsForTests,
  ProjectWorktreesForTests,
  TaskCiFailuresForTests,
  TaskPullRequestsForTests,
  StageResultsForTests,
  TaskStageRunsNowForTests,
  TaskGatesForTests,
  TaskBasesForTests,
  IssueWriteBackForTests,
  ProjectFeaturesForTests,
  UsageHistoryForTests,
} from "../ports/work-ports.fixtures.js";
import { WorkModule } from "../work.module.js";
import { TaskRepository } from "../ports/task-repository.js";
import { ownProjectsQueue } from "../adapters/postgres/postgres-queue-repository.fixtures.js";
import { IdeaService } from "./idea-service.js";
import { InitiativeService } from "./initiative-service.js";
import { MCP_TOOL_DEFAULT_STAND_IN } from "../../people/index.fixtures.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { ANN_LEE as ANN_LEE_USER } from "../../conversations/index.fixtures.js";
import { ConversationsThreadTurns } from "../adapters/conversations/conversations-thread-turns.js";

/** The Initiative the CTO shapes, which the scripted calls name once it is known. */
let shapedInitiativeId = "";

/** A scripted call's input that names the Initiative as it stands when the call is made. */
function onTheShapedInitiative(input: Record<string, unknown>): Record<string, unknown> {
  return Object.defineProperty({ ...input }, "initiativeId", {
    enumerable: true,
    get: () => shapedInitiativeId,
  });
}

/** The Role holding Shapes Initiatives by default. */
const CTO = "cto";

type Step = SessionScript[number];

/** A Project id of this file's own: every test file shares the database. */
const PROJECT = "shaping-with-the-cto";
const USAGE = { input: 3, output: 120, cacheRead: 0, cacheCreation: 26_000 };

/** The CTO, whose key only roles.controller.test may hire into: People's RoleCards stand in. */
const CTO_ROLE: SessionRole = sessionRole(
  CTO,
  1,
  {
    name: "Bob",
    title: "CTO",
    responsibilities: "Shapes Initiatives across Projects with you.",
    instructions: "Agree the outcome first, then the Tasks.",
    engineId: null,
    engineSettings: { "claude-code": { model: null, effort: "low" } },
    capabilities: { sharedMemory: true, chat: true, consultant: true, runEnvironment: false },
    permissionProfile: { edit: false, run: "read-only-git", web: true, mcpTools: {} },
    // The CTO preset's, but Change Project settings Never and its Initiative records Allowed.
    authority: {
      changeProjectSettings: { kind: "never" },
      initiativeRecords: { kind: "allowed" },
    },
    taskLimit: 2,
    sessionDefault: "context-policy",
  },
  MCP_TOOL_DEFAULT_STAND_IN,
);

@Injectable()
class CtoOnly {
  async find(roleKey: string): Promise<SessionRole | undefined> {
    return roleKey === CTO ? CTO_ROLE : undefined;
  }

  async forNewSession(): Promise<SessionRole> {
    return CTO_ROLE;
  }

  async forResumedSession(): Promise<SessionRole> {
    return CTO_ROLE;
  }

  async hiredKeys(): Promise<ReadonlySet<string>> {
    return new Set([CTO]);
  }

  /** The CTO holds Shapes Initiatives, and nobody any other duty. */
  async holderOf(duty: string): Promise<string | undefined> {
    return duty === "shapes-initiatives" ? CTO : undefined;
  }

  async dutyHolders(): Promise<ReadonlyMap<string, string>> {
    return new Map([["shapes-initiatives", CTO]]);
  }

  async consultants(): Promise<readonly never[]> {
    return [];
  }
}

/** The CTO's Memory, which People keeps by the hired Role: nothing in it yet. */
const NO_MEMORY: Pick<MemoryService, "read"> = {
  read: () => Promise.resolve({ inUse: true, notes: [] }),
};

/** No Project's base is checked out: the session reads none. */
@Injectable()
class NoProjectBases {
  readonly folder = tmpdir();

  async list(): Promise<readonly never[]> {
    return [];
  }

  async refresh(): Promise<readonly never[]> {
    return [];
  }

  initiativeFolder(shortName: string): string {
    return join(tmpdir(), "initiative-bases", shortName);
  }

  async listOnInitiative(): Promise<readonly never[]> {
    return [];
  }

  async refreshOnInitiative(): Promise<readonly never[]> {
    return [];
  }
}

/** No Project has Secret variables: what a session writes is kept as it is. */
@Injectable()
class NoProjectOutputMasks {
  outputMaskOf(): Promise<{ mask: (text: string) => string }> {
    return Promise.resolve({ mask: (text) => text });
  }
}

class NoProjectRecords {
  of(): Promise<string | undefined> {
    return Promise.resolve(undefined);
  }
}

/**
 * Projects' list_projects and read_repository, Pipelines' list_pipelines, list_stage_templates and
 * read_stage_history, and Routines' list_routines and read_routine, Experiments' list_experiments and read_experiment, which a shaping session is
 * given, on the registry the sessions read.
 */
@Injectable()
class ListProjectsStandIn {
  constructor(registry: OfficeToolRegistry) {
    registry.register({
      name: "list_projects",
      area: "core",
      description: "Lists the Projects.",
      input: z.object({}),
      run: () => Promise.resolve({ text: PROJECT, isError: false }),
    });
    for (const name of [
      READ_REPOSITORY_TOOL,
      LIST_PIPELINES_TOOL,
      LIST_STAGE_TEMPLATES_TOOL,
      READ_STAGE_HISTORY_TOOL,
      "list_routines",
      "read_routine",
      "list_experiments",
      "read_experiment",
    ]) {
      registry.register({
        name,
        area: "core",
        description: `Stands in for ${name}.`,
        input: z.object({}),
        run: () => Promise.resolve({ text: "Nothing.", isError: false }),
      });
    }
  }
}

const STAND_INS = [
  NoProjectBases,
  NoProjectOutputMasks,
  NoProjectRecords,
  KnownProjectsForTests,
  KnownEngineCascadeForTests,
  NewProjectsForTests,
  ProjectWorktreesForTests,
  TaskCiFailuresForTests,
  TaskPullRequestsForTests,
  ProjectBranchPublicationsForTests,
  ProjectInitiativeBranchesForTests,
  ProjectBranchDeletionsForTests,
  ProjectGitStatesForTests,
  ProjectGitStateOperationsForTests,
  StageResultsForTests,
  TaskStageRunsNowForTests,
  TaskGatesForTests,
  UsageHistoryForTests,
  ModelPricesForTests,
  AccountWindowsForTests,
  AccountWindowRatiosForTests,
  DayUsageForTests,
  DayOutcomesForTests,
  TaskTokensForTests,
  TaskBasesForTests,
  { provide: TaskBases, useExisting: TaskBasesForTests },
  CiFailureTasks,
  IssueTasks,
  TestTargetsChatThreads,
  TestTargetsSetUpTasks,
  IssueWriteBackForTests,
  { provide: IssueWriteBack, useExisting: IssueWriteBackForTests },
  ProjectFeaturesForTests,
  { provide: ProjectFeatures, useExisting: ProjectFeaturesForTests },
  // Where Conversations tells Projects whose session a call comes from, as Projects would.
  ProjectsSessionPeople,
];

/** Projects' service, which Conversations judges Devops' Proposals by; none is drafted here. */
const NO_PROJECT_SERVICE = { provide: ProjectService, useValue: {} };

/** Projects' test targets, which Conversations judges their Proposals by; none is drafted here. */
const NO_TEST_TARGETS = { provide: TestTargets, useValue: {} };

/** Projects' Actions, which Conversations judges their Proposals by; none is drafted here. */
const NO_ACTIONS = { provide: ProjectActions, useValue: {} };

/** Projects' Run environment switch, which Conversations' Office tools change it by; none here does. */
const NO_RUN_ENVIRONMENT_SWITCH = { provide: RunEnvironmentSwitchRegistry, useValue: {} };

/** Projects' environment checks, which Conversations' Office tool runs; none here does. */
const NO_ENVIRONMENT_CHECKS = { provide: EnvironmentChecks, useValue: {} };

/** Projects' workstation commands, which Conversations' Office tool runs; none here does. */
const NO_WORKSTATION_COMMANDS = { provide: WorkstationCommands, useValue: {} };

const ENGINE_CASCADE = { provide: EngineCascade, useValue: new EngineCascadeStandIn() };

@Module({
  imports: [EngineModule],
  providers: [
    ...STAND_INS,
    NO_PROJECT_SERVICE,
    NO_TEST_TARGETS,
    NO_ACTIONS,
    NO_RUN_ENVIRONMENT_SWITCH,
    NO_ENVIRONMENT_CHECKS,
    NO_WORKSTATION_COMMANDS,
    ENGINE_CASCADE,
    ListProjectsStandIn,
    FilesSpaceToolStandIns,
  ],
  exports: [
    ...STAND_INS,
    ProjectService,
    TestTargets,
    ProjectActions,
    RunEnvironmentSwitchRegistry,
    EnvironmentChecks,
    WorkstationCommands,
    EngineCascade,
  ],
})
class StandInsModule {}

let officeData: string;
let app: INestApplication;
let engine: ScriptedEngine;

beforeEach(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-shaping-cto-"));
});

afterEach(async () => {
  await app.close();
  await rm(officeData, { recursive: true, force: true });
});

/** Boots Work and Conversations on a scripted engine that replays `scripts`. */
async function startWith(...scripts: SessionScript[]): Promise<void> {
  engine = new ScriptedEngine(scripts);
  const conversations = ConversationsModule.register({
    imports: [StandInsModule],
    projectBases: NoProjectBases,
    projectOutputMasks: NoProjectOutputMasks,
    projectRecords: NoProjectRecords,
  });
  ({ app } = await startTestApplication({
    database: true,
    imports: [
      EventsModule,
      ScheduleModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(officeData),
      EngineModule,
      PeopleModule,
      PipelineLibraryModule,
      conversations,
      WorkModule.register({
        imports: [StandInsModule, conversations, PeopleModule, PipelineLibraryModule],
        knownProjects: KnownProjectsForTests,
        newProjects: NewProjectsForTests,
        projectWorktrees: ProjectWorktreesForTests,
        taskPullRequests: TaskPullRequestsForTests,
        taskCiFailures: TaskCiFailuresForTests,
        projectInitiativeBranches: ProjectInitiativeBranchesForTests,
        projectBranchPublications: ProjectBranchPublicationsForTests,
        projectBranchDeletions: ProjectBranchDeletionsForTests,
        projectGitStates: ProjectGitStatesForTests,
        projectGitStateOperations: ProjectGitStateOperationsForTests,
        knownPeople: RoleCards,
        knownEngineCascade: KnownEngineCascadeForTests,
        knownPipelines: PipelineLibrary,
        sessionPeople: SessionThreads,
        ideaCards: ThreadCards,
        sessionTasks: SessionThreads,
        sessionInitiatives: SessionThreads,
        taskThreads: WorkThreads,
        initiativeThreads: WorkThreads,
        threadTurns: ConversationsThreadTurns,
        taskDecisions: DecisionService,
        proposalDrafts: ProposalService,
        usageHistory: UsageHistoryForTests,
        stageResults: StageResultsForTests,
        taskStageRunsNow: TaskStageRunsNowForTests,
        taskGates: TaskGatesForTests,
        modelPrices: ModelPricesForTests,
        accountWindows: AccountWindowsForTests,
        accountWindowRatios: AccountWindowRatiosForTests,
        dayUsage: DayUsageForTests,
        dayOutcomes: DayOutcomesForTests,
        taskTokens: TaskTokensForTests,
      }),
    ],
    overrides: [
      { provide: RoleCards, useValue: new CtoOnly() },
      { provide: MemoryService, useValue: NO_MEMORY },
      ownProjectsQueue(),
    ],
    moduleOverrides: [{ module: EngineModule, useModule: ScriptedEngineModule.register(engine) }],
  }));
}

/** The CTO calls each Office tool in turn, then ends the turn on the message `consumed`. */
function turn(consumed: string, calls: readonly [string, Record<string, unknown>][]): Step[] {
  return [
    ...calls.flatMap(([tool, input], index): Step[] => [
      {
        step: "event",
        event: {
          kind: "tool-call",
          callId: `${consumed}-${index}`,
          tool,
          officeTool: true,
          input,
          withinToolCall: undefined,
        },
      },
      {
        step: "event",
        event: {
          kind: "tool-result",
          callId: `${consumed}-${index}`,
          text: "",
          isError: false,
          withinToolCall: undefined,
        },
      },
    ]),
    { step: "event", event: { kind: "text", text: "Done.", withinToolCall: undefined } },
    {
      step: "event",
      event: {
        kind: "turn-ended",
        outcome: "completed",
        consumedMessageIds: [consumed],
        usage: USAGE,
        sessionCostUsd: 0.01,
        output: undefined,
        errors: [],
      },
    },
    { step: "read-context-usage", usage: { tokens: 32_000, window: 1_000_000 } },
  ];
}

async function shapeAnIdea(): Promise<Initiative> {
  const idea = await app
    .get(IdeaService)
    .capture({ title: "Offline sync", notes: "", projectId: undefined }, ANN_LEE);
  return app.get(InitiativeService).shape(idea.id, ANN_LEE);
}

/** The Initiative's one shaping Thread, once the CTO has ended `turns` turns in it. */
async function shapingThreadOnceAnswered(initiativeId: string, turns: number): Promise<string> {
  return vi.waitFor(
    async () => {
      const ended = engine.sessions
        .flatMap((session) => session.reportedEvents)
        .filter((event) => event.kind === "turn-ended");
      const [thread] = await app.get(ThreadService).listOnInitiative(initiativeId);
      if (!thread || ended.length < turns || thread.state !== "waiting") {
        throw new Error("Still answering.");
      }
      return thread.id;
    },
    { timeout: 5_000, interval: 20 },
  );
}

/** Every Office tool result the CTO read, in order. */
function toolResults(): { readonly text: string; readonly isError: boolean }[] {
  return engine.sessions
    .flatMap((session) => session.reportedEvents)
    .flatMap((event) =>
      event.kind === "tool-result" ? [{ text: event.text, isError: event.isError }] : [],
    );
}

describe("shaping an Initiative with the CTO", () => {
  it("writes straight onto it while shaping and once it is active, as its Authority allows", async () => {
    await startWith([
      { step: "start", brief: { id: "brief", text: "" } },
      ...turn("brief", [
        [
          WRITE_INITIATIVE_OUTCOME_ACTION.name,
          onTheShapedInitiative({ outcome: "Writes made offline reach the server." }),
        ],
        [
          ADD_TASK_ACTION.name,
          onTheShapedInitiative({ title: "Queue writes", projectId: PROJECT }),
        ],
      ]),
      { step: "send", message: { id: "after-confirm", text: "" }, priority: "later" },
      ...turn("after-confirm", [
        [
          WRITE_INITIATIVE_OUTCOME_ACTION.name,
          onTheShapedInitiative({ outcome: "Writes made offline sync." }),
        ],
      ]),
    ]);
    const initiatives = app.get(InitiativeService);

    const shaped = await shapeAnIdea();
    shapedInitiativeId = shaped.id;
    const threadId = await shapingThreadOnceAnswered(shaped.id, 1);

    const whileShaping = await initiatives.read(shaped.id);
    expect(whileShaping.outcome).toBe("Writes made offline reach the server.");
    const [task] = await app.get(TaskRepository).inInitiatives([shaped.id]);
    expect(task).toMatchObject({
      title: "Queue writes",
      projectId: PROJECT,
      createdBy: { kind: "person", roleKey: CTO },
    });

    await initiatives.confirm(shaped.id, ANN_LEE);
    await app.get(ThreadRunner).send(threadId, "Make the outcome shorter.", ANN_LEE_USER);
    await shapingThreadOnceAnswered(shaped.id, 2);

    expect(toolResults().map(({ isError }) => isError)).toEqual([false, false, false]);
    expect((await initiatives.read(shaped.id)).outcome).toBe("Writes made offline sync.");
    expect(await app.get(ProposalService).listInThread(threadId)).toEqual([]);
  });
});
