import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import type { Experiment, ExperimentFinalCheck } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import { freshTestDatabase, type FreshTestDatabase } from "../../../test/test-database.js";
import { startTestApplication } from "../../../test/test-application.js";
import { EventBus } from "../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../platform/office-data/office-data-directory.js";
import { Schedule } from "../../platform/schedule/schedule.js";
import { ManualSchedule } from "../../platform/schedule/schedule.fixtures.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../engine/index.fixtures.js";
import { OfficeToolRegistry, RefusedFolders } from "../engine/index.js";
import { SessionPeople } from "../projects/index.js";
import { SessionThreads } from "../conversations/index.js";
import { promptTemplatesFor } from "../prompt-templates/index.fixtures.js";
import { PromptTemplates } from "../prompt-templates/index.js";
import { ExperimentOfficeActionsController } from "./adapters/http/experiment-office-actions.controller.js";
import { ExperimentsController } from "./adapters/http/experiments.controller.js";
import { ExperimentOfficeActions } from "./adapters/office-actions/experiment-office-actions.js";
import { ExperimentOfficeTools } from "./adapters/office-tools/experiment-office-tools.js";
import { TryOfficeTools } from "./adapters/office-tools/try-office-tools.js";
import { PostgresExperimentRepository } from "./adapters/postgres/postgres-experiment-repository.js";
import { PostgresFinalCheckRepository } from "./adapters/postgres/postgres-final-check-repository.js";
import { PostgresScoringRunRepository } from "./adapters/postgres/postgres-scoring-run-repository.js";
import { PostgresTryRepository } from "./adapters/postgres/postgres-try-repository.js";
import { NodeWorkstationFolders } from "./adapters/workstation/node-workstation-folders.js";
import { ChangeableFiles } from "./application/changeable-files.js";
import { ExperimentLocks } from "./application/experiment-locks.js";
import { ExperimentMoves } from "./application/experiment-moves.js";
import { ExperimentTurns } from "./application/experiment-turns.js";
import { UsageHolds } from "./application/usage-holds.js";
import { Experiments } from "./application/experiments.js";
import { FinalCheckFolders } from "./application/final-check-folders.js";
import { FinalChecks } from "./application/final-checks.js";
import { RunOutputs } from "./application/run-outputs.js";
import { RunningExperiments } from "./application/running-experiments.js";
import { RunningFinalChecks } from "./application/running-final-checks.js";
import { Scorer } from "./application/scorer.js";
import { StartScoring } from "./application/start-scoring.js";
import { Tries } from "./application/tries.js";
import { TryBriefs } from "./application/try-briefs.js";
import { TryMaking } from "./application/try-making.js";
import { TryReads } from "./application/try-reads.js";
import { TryScoring } from "./application/try-scoring.js";
import { TryTasks } from "./application/try-tasks.js";
import { EXPERIMENT_PROMPT_TEMPLATES } from "./domain/experiment-prompt-templates.js";
import {
  commandsOf,
  ExperimentAgentsStandIn,
  ExperimentCheckoutsStandIn,
  ExperimentFireAlarmStandIn,
  ExperimentPeopleStandIn,
  ExperimentProjectsStandIn,
  ExperimentRoomStandIn,
  ExperimentTasksStandIn,
  ExperimentUsageCapsStandIn,
  FinalCheckCheckoutsStandIn,
} from "./experiments.fixtures.js";
import { ExperimentAgents } from "./ports/experiment-agents.js";
import { ExperimentCheckouts } from "./ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "./ports/experiment-fire-alarm.js";
import { ExperimentPeople } from "./ports/experiment-people.js";
import { ExperimentProjects } from "./ports/experiment-projects.js";
import { ExperimentRoom } from "./ports/experiment-room.js";
import { ExperimentTasks } from "./ports/experiment-tasks.js";
import { ExperimentUsageCaps } from "./ports/experiment-usage-caps.js";
import { ExperimentRepository } from "./ports/experiment-repository.js";
import { FinalCheckCheckouts } from "./ports/final-check-checkouts.js";
import { FinalCheckRepository } from "./ports/final-check-repository.js";
import { ScoringRunRepository } from "./ports/scoring-run-repository.js";
import { TryRepository } from "./ports/try-repository.js";
import { WorkstationFolders } from "./ports/workstation-folders.js";

export const SECRET_COMMAND = "node hidden-score.js --year 2031";

/**
 * The module as one application on a database of its own, as which Experiment goes on next is
 * chosen among all of them. Call it once at the top of a test file.
 */
export function experimentsApp() {
  const projects = new ExperimentProjectsStandIn();
  const checkouts = new ExperimentCheckoutsStandIn();
  const finalCheckouts = new FinalCheckCheckoutsStandIn(checkouts);
  const agents = new ExperimentAgentsStandIn();
  const alarm = new ExperimentFireAlarmStandIn();
  const room = new ExperimentRoomStandIn();
  const usageCaps = new ExperimentUsageCapsStandIn();
  const tasks = new ExperimentTasksStandIn();
  const refusedFolders = new RefusedFolders();
  let database: FreshTestDatabase;
  let app: INestApplication;
  let url: string;
  let root: string;
  let projectId: string;
  /** The Experiment whose tries the session `session-tries` makes. */
  let triesOf: string | undefined;

  beforeAll(async () => {
    database = await freshTestDatabase();
    root = await mkdtemp(join(tmpdir(), "experiments-"));
    for (const folder of ["office", "repository", "held-back"]) await mkdir(join(root, folder));
    await symlink(join(root, "held-back"), join(root, "link"));
    const sessionPeople = new SessionPeople();
    sessionPeople.provide({
      personInSession: () => Promise.resolve("cto"),
      cardInSession: () => Promise.resolve({ name: "Cleo", title: "CTO" }),
      taskInSession: () => Promise.resolve(undefined),
      threadInSession: () => Promise.resolve(undefined),
      askedByInSession: () => Promise.resolve(undefined),
    });
    ({ app, url } = await startTestApplication({
      database,
      imports: [ScheduleModule],
      controllers: [ExperimentsController, ExperimentOfficeActionsController],
      providers: [
        { provide: ExperimentRepository, useClass: PostgresExperimentRepository },
        { provide: FinalCheckRepository, useClass: PostgresFinalCheckRepository },
        { provide: ExperimentProjects, useValue: projects },
        { provide: ExperimentPeople, useClass: ExperimentPeopleStandIn },
        { provide: WorkstationFolders, useClass: NodeWorkstationFolders },
        { provide: OfficeToolRegistry, useValue: new OfficeToolRegistry() },
        { provide: RefusedFolders, useValue: refusedFolders },
        { provide: SessionPeople, useValue: sessionPeople },
        { provide: OfficeDataDirectory, useValue: new OfficeDataDirectory(join(root, "office")) },
        EventBus,
        { provide: ScoringRunRepository, useClass: PostgresScoringRunRepository },
        { provide: ExperimentCheckouts, useValue: checkouts },
        { provide: FinalCheckCheckouts, useValue: finalCheckouts },
        { provide: ExperimentFireAlarm, useValue: alarm },
        { provide: ExperimentRoom, useValue: room },
        { provide: ExperimentTasks, useValue: tasks },
        { provide: ExperimentUsageCaps, useValue: usageCaps },
        ExperimentLocks,
        ExperimentTurns,
        UsageHolds,
        { provide: TryRepository, useClass: PostgresTryRepository },
        { provide: ExperimentAgents, useValue: agents },
        {
          provide: PromptTemplates,
          useValue: await promptTemplatesFor(EXPERIMENT_PROMPT_TEMPLATES),
        },
        {
          provide: SessionThreads,
          useValue: {
            experimentInSession: (sessionId: string) =>
              Promise.resolve(sessionId === "session-tries" ? triesOf : undefined),
          },
        },
        ChangeableFiles,
        ExperimentMoves,
        StartScoring,
        Tries,
        TryBriefs,
        TryMaking,
        TryOfficeTools,
        TryReads,
        TryScoring,
        TryTasks,
        RunningExperiments,
        RunningFinalChecks,
        RunOutputs,
        Scorer,
        Experiments,
        FinalCheckFolders,
        FinalChecks,
        ExperimentOfficeActions,
        ExperimentOfficeTools,
      ],
    }));
    await app.get(RunningExperiments).takeUp();
  });

  afterAll(async () => {
    await app.close();
    await rm(root, { recursive: true });
    await database.drop();
  });

  beforeEach(() => {
    checkouts.outputs.clear();
    checkouts.ran.length = 0;
    checkouts.hangs = false;
    checkouts.unchanged = false;
    checkouts.changed.clear();
    checkouts.fit = { baseBranch: "main", newCommits: 0, conflictedFiles: [] };
    checkouts.startingChanges.clear();
    tasks.made.length = 0;
    tasks.forgotten.length = 0;
    finalCheckouts.opened.length = 0;
    finalCheckouts.removed.length = 0;
    agents.onTurn = undefined;
    agents.cannotOpen = 0;
    agents.stuckAtHardLimit = false;
    ExperimentPeopleStandIn.nobody = false;
    agents.opened.length = 0;
    agents.sent.length = 0;
    alarm.on = false;
    room.takeFor(undefined);
    usageCaps.heldEngine = undefined;
    usageCaps.holdAll(undefined);
    triesOf = undefined;
    projectId = `project-${randomUUID()}`;
    projects.projects.clear();
    projects.projects.set(projectId, {
      id: projectId,
      name: "App",
      commands: commandsOf("build", "test"),
      installCommand: "npm ci",
      installInputs: ["package-lock.json"],
      folder: join(root, "repository"),
    });
  });

  // What a failed test left going would keep every later Experiment waiting for it.
  afterEach(async () => {
    app.get<ManualSchedule>(Schedule).followSystemTime();
    alarm.on = false;
    room.takeFor(undefined);
    usageCaps.holdAll(undefined);
    for (const { experiment } of await app.get(Experiments).list()) {
      await app.get(RunningExperiments).remove(experiment.id, { byAgent: false });
    }
    await app.get(RunningExperiments).settled();
  });

  function send(method: string, path: string, body?: unknown): Promise<Response> {
    return fetch(`${url}/api${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  }

  async function setUp(fields: object = {}): Promise<Experiment> {
    const response = await send("POST", `/projects/${projectId}/experiments`, {
      title: "Faster unit tests",
      ...fields,
    });
    expect(response.status).toBe(201);
    return (await response.json()) as Experiment;
  }

  /** One that can start. */
  function ready(fields: object = {}): Promise<Experiment> {
    return setUp({
      goal: "Make them faster.",
      scoreCommand: "test",
      filesThatMayChange: ["src/**"],
      ...fields,
    });
  }

  function finalCheck(fields: Partial<ExperimentFinalCheck> = {}): ExperimentFinalCheck {
    return {
      commandLine: SECRET_COMMAND,
      better: "higher",
      label: "profit",
      timeLimitMinutes: 30,
      dataFolder: join(root, "link"),
      ...fields,
    };
  }

  async function saveFinalCheck(id: string): Promise<void> {
    expect((await send("PUT", `/experiments/${id}/final-check`, finalCheck())).status).toBe(200);
  }

  async function called(name: string, input: object, sessionId = "session-cto") {
    const [tool] = app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
    if (!tool) throw new Error(`${name} is not registered.`);
    return tool.run(tool.input.parse(input), anOfficeToolCall(sessionId));
  }

  async function experimentNow(id: string): Promise<Experiment> {
    return (await (await send("GET", `/experiments/${id}`)).json()) as Experiment;
  }

  /** Its tries go on in the background, so the start's own end is waited for. */
  async function startEnded(id: string): Promise<Experiment> {
    return vi.waitFor(async () => {
      const now = await experimentNow(id);
      expect(now.start?.scoredAt ?? now.start?.failure).toBeTruthy();
      return now;
    });
  }

  async function started(id: string): Promise<Experiment> {
    expect((await send("POST", `/experiments/${id}/start`)).status).toBe(200);
    return startEnded(id);
  }

  /** Sounds the fire alarm until its hard stop, so that nothing goes on. */
  async function alarmHolds(id: string): Promise<void> {
    const clock = app.get<ManualSchedule>(Schedule);
    alarm.soundAsap(clock.now());
    await vi.waitFor(async () => {
      await clock.advanceBy(1);
      expect((await experimentNow(id)).state).toBe("held");
    });
    clock.followSystemTime();
    await app.get(RunningExperiments).settled();
  }

  /** Starts one whose Agent finishes a try in each turn, until `most` were finished. */
  async function startedTrying(fields: object, most = Infinity): Promise<string> {
    const { id } = await ready(fields);
    triesOf = id;
    let finished = 0;
    agents.onTurn = async () => {
      finished += 1;
      if (finished > most) return new Promise(() => undefined);
      const words = { change: `Change ${finished}`, reason: "It should help." };
      expect((await called("finish_try", words, "session-tries")).isError).toBe(false);
      return { tokens: 1000 };
    };
    expect((await send("POST", `/experiments/${id}/start`)).status).toBe(200);
    return id;
  }

  async function ended(id: string) {
    return vi.waitFor(async () => {
      const kept = await app.get(ExperimentRepository).find(id);
      expect(kept?.experiment.state).toBe("ended");
      return kept?.progress;
    });
  }

  return {
    projects,
    checkouts,
    finalCheckouts,
    agents,
    alarm,
    room,
    usageCaps,
    tasks,
    refusedFolders,
    get app() {
      return app;
    },
    get root() {
      return root;
    },
    get projectId() {
      return projectId;
    },
    set triesOf(id: string | undefined) {
      triesOf = id;
    },
    send,
    setUp,
    ready,
    finalCheck,
    saveFinalCheck,
    called,
    experimentNow,
    startEnded,
    started,
    alarmHolds,
    startedTrying,
    ended,
    triesNow: (id: string) => app.get(TryRepository).of(id),
  };
}
