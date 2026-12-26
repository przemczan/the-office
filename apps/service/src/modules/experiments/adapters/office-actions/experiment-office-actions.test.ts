import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import type { Experiment, ExperimentFinalCheck, ExperimentRefusal } from "@the-office/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { ScheduleModule } from "../../../../platform/schedule/schedule.module.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, RefusedFolders } from "../../../engine/index.js";
import { SessionPeople } from "../../../projects/index.js";
import { ExperimentLocks } from "../../application/experiment-locks.js";
import { ExperimentStarts } from "../../application/experiment-starts.js";
import { Experiments } from "../../application/experiments.js";
import { FinalCheckFolders } from "../../application/final-check-folders.js";
import { FinalChecks } from "../../application/final-checks.js";
import { Scorer } from "../../application/scorer.js";
import {
  commandsOf,
  ExperimentCheckoutsStandIn,
  ExperimentFireAlarmStandIn,
  ExperimentPeopleStandIn,
  ExperimentProjectsStandIn,
} from "../../experiments.fixtures.js";
import { ExperimentCheckouts } from "../../ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "../../ports/experiment-fire-alarm.js";
import { ExperimentPeople } from "../../ports/experiment-people.js";
import { ExperimentProjects } from "../../ports/experiment-projects.js";
import { ExperimentRepository } from "../../ports/experiment-repository.js";
import { FinalCheckRepository } from "../../ports/final-check-repository.js";
import { ScoringRunRepository } from "../../ports/scoring-run-repository.js";
import { WorkstationFolders } from "../../ports/workstation-folders.js";
import { ExperimentOfficeActionsController } from "../http/experiment-office-actions.controller.js";
import { ExperimentsController } from "../http/experiments.controller.js";
import { ExperimentOfficeTools } from "../office-tools/experiment-office-tools.js";
import { PostgresExperimentRepository } from "../postgres/postgres-experiment-repository.js";
import { PostgresFinalCheckRepository } from "../postgres/postgres-final-check-repository.js";
import { PostgresScoringRunRepository } from "../postgres/postgres-scoring-run-repository.js";
import { NodeWorkstationFolders } from "../workstation/node-workstation-folders.js";
import { ExperimentOfficeActions } from "./experiment-office-actions.js";

const SECRET_COMMAND = "node hidden-score.js --year 2031";

const projects = new ExperimentProjectsStandIn();
const checkouts = new ExperimentCheckoutsStandIn();
const alarm = new ExperimentFireAlarmStandIn();
const refusedFolders = new RefusedFolders();
let app: INestApplication;
let url: string;
let projectId: string;
let root: string;

beforeAll(async () => {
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
    database: true,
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
      { provide: ExperimentFireAlarm, useValue: alarm },
      ExperimentLocks,
      ExperimentStarts,
      Scorer,
      Experiments,
      FinalCheckFolders,
      FinalChecks,
      ExperimentOfficeActions,
      ExperimentOfficeTools,
    ],
  }));
});

afterAll(async () => {
  await app.close();
  await rm(root, { recursive: true });
});

beforeEach(() => {
  checkouts.outputs.clear();
  checkouts.ran.length = 0;
  checkouts.hangs = false;
  projectId = `project-${randomUUID()}`;
  projects.projects.clear();
  projects.projects.set(projectId, {
    id: projectId,
    name: "App",
    commands: commandsOf("build", "test"),
    installCommand: "npm ci",
    folder: join(root, "repository"),
  });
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

async function called(name: string, input: object) {
  const [tool] = app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
  if (!tool) throw new Error(`${name} is not registered.`);
  return tool.run(tool.input.parse(input), anOfficeToolCall("session-cto"));
}

async function refusal(response: Response): Promise<ExperimentRefusal> {
  expect(response.status).toBe(422);
  return (await response.json()) as ExperimentRefusal;
}

describe("an Experiment's set-up", () => {
  it("is made with its defaults, says what it lacks, and is changed, listed and removed", async () => {
    const made = await setUp();
    expect(made).toMatchObject({
      state: "draft",
      tries: 20,
      roleKey: "developer",
      personName: "Dana",
      engine: { name: "Claude Max" },
      hasFinalCheck: false,
    });
    expect(made.cannotStart.map(({ field }) => field)).toEqual([
      "goal",
      "scoreCommand",
      "filesThatMayChange",
    ]);

    const changed = await send("PUT", `/experiments/${made.id}`, {
      goal: "Make them faster.",
      scoreCommand: "test",
      filesThatMayChange: ["src/**", " src/** ", ""],
    });
    expect(await changed.json()).toMatchObject({
      title: made.title,
      filesThatMayChange: ["src/**"],
      cannotStart: [],
    });
    const { experiments } = (await (await send("GET", "/experiments")).json()) as {
      experiments: Experiment[];
    };
    expect(experiments.map(({ id }) => id)).toEqual([made.id]);

    expect((await send("DELETE", `/experiments/${made.id}`)).status).toBe(204);
    expect((await send("GET", `/experiments/${made.id}`)).status).toBe(404);
  });

  it("is refused what can't work, with every reason at its field", async () => {
    const { problems, reasons } = await refusal(
      await send("POST", `/projects/${projectId}/experiments`, {
        title: " ",
        scoreCommand: "bench",
        commandsBefore: ["install"],
        checks: [
          { kind: "must-pass", command: "lint" },
          {
            kind: "must-not-get-worse",
            command: null,
            label: "",
            better: "lower",
            mayGetWorseBy: 0,
          },
        ],
        filesThatMayChange: ["../other"],
        tries: null,
        roleKey: "reviewer",
        engineId: "gone",
      }),
    );
    expect(problems.map(({ field }) => field)).toEqual([
      "title",
      "scoreCommand",
      "commandsBefore",
      "checks",
      "checks",
      "filesThatMayChange",
      "tries",
      "roleKey",
      "engineId",
    ]);
    expect(reasons).toHaveLength(problems.length);
  });

  it("is refused a Role nobody fills", async () => {
    const { problems } = await refusal(
      await send("POST", `/projects/${projectId}/experiments`, {
        title: "Faster unit tests",
        roleKey: "develper",
      }),
    );
    expect(problems.map(({ field }) => field)).toEqual(["roleKey"]);
  });

  it("still changes once a command it names is gone, and can't start until that is settled", async () => {
    const { id } = await setUp({ scoreCommand: "test" });
    projects.projects.set(projectId, {
      id: projectId,
      name: "App",
      commands: [],
      installCommand: "",
      folder: join(root, "repository"),
    });
    const changed = (await (
      await send("PUT", `/experiments/${id}`, { title: "Quicker" })
    ).json()) as Experiment;
    expect(changed.cannotStart.map(({ field }) => field)).toContain("scoreCommand");
    await refusal(await send("PUT", `/experiments/${id}`, { tries: null }));
  });

  it("needs a budget in tokens on an engine nothing else caps", async () => {
    const { cannotStart } = await setUp({ engineId: "claude-api" });
    expect(cannotStart.map(({ field }) => field)).toContain("tokens");
  });

  it("counts the files each pattern matches", async () => {
    projects.files = ["src/a.ts", "src/b/c.ts", "README.md"];
    const query = new URLSearchParams({ patterns: JSON.stringify(["src", "*.md"]) });
    const response = await send(
      "GET",
      `/projects/${projectId}/experiments/matching-files?${query}`,
    );
    expect(await response.json()).toEqual({
      counts: [
        { pattern: "src", files: 2 },
        { pattern: "*.md", files: 1 },
      ],
    });
  });
});

const starts = () => app.get(ExperimentStarts);

function ready(fields: object = {}): Promise<Experiment> {
  return setUp({
    goal: "Make them faster.",
    scoreCommand: "test",
    filesThatMayChange: ["src/**"],
    ...fields,
  });
}

async function experimentNow(id: string): Promise<Experiment> {
  return (await (await send("GET", `/experiments/${id}`)).json()) as Experiment;
}

async function started(id: string): Promise<Experiment> {
  expect((await send("POST", `/experiments/${id}/start`)).status).toBe(200);
  await starts().settled();
  return experimentNow(id);
}

describe("the start", () => {
  it("scores the code as it is, keeping every score, and runs every check", async () => {
    checkouts.outputs.set("run test", ["score: 10s", "score: 14s", "score: 11s"]);
    const { id } = await ready({
      runsPerTry: 3,
      checks: [{ kind: "must-pass", command: "build" }],
    });
    const { state, start } = await started(id);
    expect(checkouts.ran).toEqual(["npm ci", "run test", "run test", "run test", "run build"]);
    expect(state).toBe("running");
    expect(start).toMatchObject({
      commit: "c0ffee",
      failure: null,
      score: { value: 11, unit: "s", varying: true },
      checks: [{ state: "passed" }],
    });
    expect(start?.runs.flatMap(({ readings }) => readings.map(({ value }) => value))).toEqual([
      10, 14, 11,
    ]);
    const output = await send("GET", `/experiments/${id}/runs/${start?.runs[2]?.id}/output`);
    expect(await output.json()).toEqual({ output: "score: 14s" });
    expect((await called("read_experiment", { experimentId: id })).text).toContain("10s, 14s, 11s");
    await send("DELETE", `/experiments/${id}`);
  });

  it.each([
    ["prints no score", "nothing", "Printed no line with “score” and a number."],
    ["fails", { outcome: "failed", exitCode: 3, output: "score: 1" }, "Exited with code 3."],
    [
      "takes too long",
      { outcome: "timed-out", exitCode: undefined, output: "" },
      "Ran out of its 30 minutes.",
    ],
  ] as const)("goes back to Draft when the command %s", async (_, end, reason) => {
    checkouts.outputs.set("run test", [end]);
    const { id } = await ready({ checks: [{ kind: "must-pass", command: "build" }] });
    const { state, start } = await started(id);
    expect(state).toBe("draft");
    expect(start?.failure).toMatchObject({ reason, runId: start?.runs[1]?.id });
    expect(checkouts.ran).toEqual(["npm ci", "run test"]);
    expect(checkouts.removed).toContain(id);
  });

  it("goes back to Draft when a check already fails, and is started again", async () => {
    checkouts.outputs.set("run test", ["score: 1"]);
    checkouts.outputs.set("run build", [{ outcome: "failed", exitCode: 1, output: "broken" }]);
    const { id } = await ready({ checks: [{ kind: "must-pass", command: "build" }] });
    const failed = await started(id);
    expect(failed).toMatchObject({ state: "draft", start: { checks: [{ state: "failed" }] } });
    expect((await called("read_experiment", { experimentId: id })).text).toContain("broken");

    checkouts.outputs.set("run build", ["built"]);
    expect(await started(id)).toMatchObject({ state: "running", start: { failure: null } });
    await send("DELETE", `/experiments/${id}`);
  });

  it("scores one at a time, and the next once the first is stopped", async () => {
    checkouts.hangs = true;
    const first = await ready({ title: "First" });
    const second = await ready({ title: "Second" });
    await send("POST", `/experiments/${first.id}/start`);
    await vi.waitFor(() => expect(checkouts.ran).toHaveLength(1));
    await send("POST", `/experiments/${second.id}/start`);
    expect(await experimentNow(second.id)).toMatchObject({
      state: "held",
      heldBy: "Waiting for First, which started first",
    });

    await send("POST", `/experiments/${first.id}/stop`);
    expect(await experimentNow(first.id)).toMatchObject({ state: "draft", start: null });
    await vi.waitFor(async () => expect((await experimentNow(second.id)).state).toBe("running"));
    expect((await send("DELETE", `/experiments/${second.id}`)).status).toBe(204);
    await starts().settled();
  });

  it("is held by the fire alarm, and scored again from its start after the all clear", async () => {
    checkouts.hangs = true;
    const { id } = await ready();
    await send("POST", `/experiments/${id}/start`);
    await vi.waitFor(() => expect(checkouts.ran).toHaveLength(1));
    alarm.soundAsap();
    await starts().settled();
    expect(await experimentNow(id)).toMatchObject({
      state: "held",
      heldBy: "Held by the fire alarm",
    });
    const other = await ready();
    await refusal(await send("POST", `/experiments/${other.id}/start`));

    checkouts.hangs = false;
    checkouts.outputs.set("run test", ["score: 5"]);
    alarm.giveAllClear();
    await starts().settled();
    expect(await experimentNow(id)).toMatchObject({
      state: "running",
      start: { score: { value: 5 } },
    });
    await send("DELETE", `/experiments/${id}`);
  });

  it("is scored again from its start when a restart cut it off", async () => {
    checkouts.outputs.set("run test", ["score: 5"]);
    const { id } = await ready();
    const first = await started(id);
    // As the restart left it: running, the start not scored yet.
    const repository = app.get(ExperimentRepository);
    const cutOff = (await repository.find(id))?.start;
    if (!cutOff) throw new Error("It has started.");
    await repository.saveStart(id, "running", { ...cutOff, scoredAt: null });
    checkouts.ran.length = 0;

    await starts().takeUp();
    await starts().settled();
    expect(checkouts.ran).toEqual(["npm ci", "run test", "run test"]);
    const again = await experimentNow(id);
    expect(again).toMatchObject({ state: "running", start: { score: { value: 5 } } });
    expect(again.start?.runs).toHaveLength(3);
    expect(again.start?.runs[0]?.id).not.toBe(first.start?.runs[0]?.id);
    await send("DELETE", `/experiments/${id}`);
  });

  it("is refused what can't work, telling nothing of a final check that can't run", async () => {
    const { id } = await ready({ goal: "" });
    await app.get(FinalCheckRepository).save(id, finalCheck({ dataFolder: join(root, "gone") }));
    const { reasons } = await refusal(await send("POST", `/experiments/${id}/start`));
    expect(reasons).toHaveLength(2);
    expect(reasons.join(" ")).not.toContain(root);
    expect(checkouts.ran).toEqual([]);
    await refusal(await send("POST", `/experiments/${id}/stop`));
    await send("DELETE", `/experiments/${id}`);
  });
});

describe("the final check", () => {
  it("is the users' to set, read and remove, its data folder refused to every session meanwhile", async () => {
    const { id } = await setUp();
    await saveFinalCheck(id);
    const read = await send("GET", `/experiments/${id}/final-check`);
    expect(await read.json()).toEqual({ finalCheck: finalCheck(), problems: [] });
    expect(refusedFolders.secretFolders()).toEqual([join(root, "link"), join(root, "held-back")]);

    expect((await send("DELETE", `/experiments/${id}/final-check`)).status).toBe(204);
    expect(refusedFolders.secretFolders()).toEqual([]);
  });

  it("is refused with no command, or with a data folder in a repository, keeping nothing", async () => {
    const { id } = await setUp();
    const { reasons } = await refusal(
      await send(
        "PUT",
        `/experiments/${id}/final-check`,
        finalCheck({ commandLine: " ", dataFolder: join(root, "repository") }),
      ),
    );
    expect(reasons).toHaveLength(2);
    expect(await (await send("GET", `/experiments/${id}`)).json()).toMatchObject({
      hasFinalCheck: false,
    });
    expect(refusedFolders.secretFolders()).toEqual([]);
  });

  it("is in no answer an Agent gets, but that there is one", async () => {
    const { id } = await setUp();
    await saveFinalCheck(id);
    const answers = [
      await called("list_experiments", {}),
      await called("read_experiment", { experimentId: id }),
      await called("change_experiment", { experimentId: id, goal: "Faster." }),
    ].map(({ text }) => text);
    expect(answers[0]).toContain("has a final check");
    for (const hidden of [SECRET_COMMAND, "profit", root]) {
      expect(answers.join("\n")).not.toContain(hidden);
    }
  });

  it("comes with a user's copy and never with an Agent's", async () => {
    const { id } = await setUp();
    await saveFinalCheck(id);
    const copy = (await (await send("POST", `/experiments/${id}/copy`)).json()) as Experiment;
    expect(copy).toMatchObject({ title: "Faster unit tests (copy)", hasFinalCheck: true });
    expect((await called("copy_experiment", { experimentId: id })).isError).toBe(false);
    const { experiments } = (await (await send("GET", "/experiments")).json()) as {
      experiments: Experiment[];
    };
    expect(experiments[0]).toMatchObject({ setUpBy: { name: "Cleo" }, hasFinalCheck: false });
  });

  it("is in no failure of its table", async () => {
    const failed = app
      .get(FinalCheckRepository)
      .save(randomUUID(), finalCheck())
      .catch((error: unknown) => error);
    const error = (await failed) as Error;
    expect(error).toBeInstanceOf(Error);
    expect(error.cause).toBeUndefined();
    expect(`${error.stack}`).not.toContain(SECRET_COMMAND);
  });
});
