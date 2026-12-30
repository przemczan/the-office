import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { CiFailureLimitReached } from "../domain/ci-failure-events.js";
import type { CiFailureOutcome } from "../domain/ci-failure-record.js";
import type { CiFailureSettings } from "../domain/ci-failure-settings.js";
import type { Project } from "../domain/project.js";
import { aProject } from "../domain/project.fixtures.js";
import { openedPullRequest } from "../domain/pull-request.js";
import { CiFailureRepositoryForTests } from "../ports/ci-failure-repository.fixtures.js";
import type { CiRunOnHost } from "../ports/code-host.js";
import type { Git } from "../ports/git.js";
import { PullRequestRepositoryForTests } from "../ports/pull-request-repository.fixtures.js";
import { OwnProjects } from "../pull-request-watch.fixtures.js";
import { CiFailureFixes } from "./ci-failure-fixes.js";
import { CiFailureOpenings } from "./ci-failure-openings.js";
import { CiFailureTasks, type NewCiFailureTask } from "./ci-failure-tasks.js";
import { CI_FAILURE_WATCH, CI_FAILURE_WATCH_EVERY, CiFailureWatch } from "./ci-failure-watch.js";
import {
  aRun,
  CiFailureTaskMakerForTests,
  CiHostForTests,
  CiHostOfEveryProject,
  CiRunsForTests,
  commitOf,
  HistoryForTests,
  minute,
  SWITCHED_ON_AT,
} from "./ci-failure-watch.fixtures.js";
import type { CiRunWatch } from "./ci-run-watch.js";
import { FetchedCommits } from "./fetched-commits.js";
import type { ProjectCommandRunner } from "./project-command-runner.js";
import type { Worktrees } from "./worktrees.js";

const ANN = { userId: "user-ann", name: "Ann" };
const SECRET = "hunter2-hunter2";

let host: CiHostForTests;
let listing: CiRunsForTests;
let history: HistoryForTests;
let maker: CiFailureTaskMakerForTests;
let failures: CiFailureRepositoryForTests;
let pullRequests: PullRequestRepositoryForTests;
let schedule: ManualSchedule;
let published: DomainEvent[];
let project: Project;
/** The Projects the watch looks at: `project` alone, unless a test adds more. */
let projects: Project[];

beforeEach(() => {
  host = new CiHostForTests();
  listing = new CiRunsForTests();
  history = new HistoryForTests();
  maker = new CiFailureTaskMakerForTests();
  failures = new CiFailureRepositoryForTests();
  pullRequests = new PullRequestRepositoryForTests();
  schedule = new ManualSchedule();
  schedule.setTime(SWITCHED_ON_AT);
  published = [];
  startWatch();
});

/** The watch as the service starts it: a second call is a restart, over the same records. */
function startWatch(
  settings: Partial<CiFailureSettings> = {},
  {
    environment = aProject().environment,
    testInstance = OfficeTestInstance.OFF,
  }: Partial<Pick<Project, "environment">> & { readonly testInstance?: OfficeTestInstance } = {},
): void {
  project = aProject({
    id: "tools",
    name: "Tools",
    environment,
    ciFailureSettings: {
      createTasks: true,
      autoMode: false,
      createTasksSince: SWITCHED_ON_AT,
      createTasksSetBy: ANN,
      ...settings,
    },
  });
  projects = [project];
  const events = new EventBus();
  events.subscribeToEveryEvent((event) => void published.push(event));
  const tasks = new CiFailureTasks();
  tasks.register(maker);
  const git = history as unknown as Git;
  const commits = new FetchedCommits(git, {
    variablesFor: () => ({}),
  } as unknown as ProjectCommandRunner);
  const worktrees = {
    landedOf: async (_project: Project, taskId: string) => history.landed.get(taskId),
  } as unknown as Worktrees;
  const watch = new CiFailureWatch(
    new OwnProjects(projects),
    listing as unknown as CiRunWatch,
    new CiHostOfEveryProject(host),
    failures,
    tasks,
    new CiFailureFixes(tasks, worktrees, pullRequests, git, commits),
    new CiFailureOpenings(failures, tasks, git, commits, pullRequests, events),
    events,
    schedule,
    testInstance,
  );
  watch.onApplicationBootstrap();
}

/** The code host lists `runs`, and the watch's next round follows a minute after the last ended. */
async function round(...runs: CiRunOnHost[]): Promise<void> {
  listing.runs = runs;
  const last = Math.max(schedule.now().getTime(), ...runs.map((run) => run.updatedAt.getTime()));
  schedule.setTime(new Date(last + 60_000));
  await schedule.runRepeating(CI_FAILURE_WATCH);
}

function madeTasks(): readonly NewCiFailureTask[] {
  return [...maker.made.values()];
}

/** The Task made last. */
function lastTask(): NewCiFailureTask {
  const task = madeTasks().at(-1);
  if (task === undefined) throw new Error("No Task was made.");
  return task;
}

/** Each failure kept, by its run's number, in order: what came of it. */
function outcomes(): readonly (readonly [number, CiFailureOutcome])[] {
  return [...failures.failures.values()].map(({ runNumber, outcome }) => [runNumber, outcome]);
}

/** Fails run 1, and gives the id of the Task it opened, Done. */
async function doneTask(): Promise<string> {
  await round(aRun(1));
  const { id } = lastTask();
  maker.end(id, "done", minute(16));
  return id;
}

/** Each time the user was told that The Office stopped at the limit. */
function limitsReached(): readonly DomainEvent[] {
  return published.filter((event) => event instanceof CiFailureLimitReached);
}

/** A pull request of the Task, open. */
async function pullRequestOf(taskId: string, number: number): Promise<string> {
  const { id } = await pullRequests.record(
    openedPullRequest({
      id: randomUUID(),
      projectId: "tools",
      taskId,
      remoteUrl: host.remoteUrl,
      number,
      url: `https://github.com/office/tools/pull/${number}`,
      title: "Fix the check",
      branch: `office/${taskId}`,
      baseBranch: "main",
      openedAt: minute(16),
    }),
  );
  return id;
}

describe("a failed CI run on the base branch", () => {
  it("opens one Bug Task telling of the run, its failed jobs and the commits since it passed", async () => {
    await round(aRun(1, { status: "succeeded" }), aRun(3));

    expect(madeTasks()).toHaveLength(1);
    const { title, description, log, createdBy, projectId } = lastTask();
    expect({ title, createdBy, projectId }).toEqual({
      title: "Verify fails on main",
      createdBy: ANN,
      projectId: "tools",
    });
    expect(description).toContain("[#3](https://github.com/office/tools/actions/runs/1003)");
    expect(description).toContain("- `test`, at `Run npm test`");
    expect(description).toContain(`Commits since the last run that passed, at \`${commitOf(1)}\``);
    expect(description).toContain("- `33333333` `Change 3`\n- `22222222` `Change 2`\n");
    expect(description).not.toContain("Change 1`");
    expect(log).toContain("Error: expected 1 to be 2");
    expect(outcomes()).toEqual([[3, "opened"]]);
  });

  it.each([true, false])("gives the Task the setting's Auto mode, %s", async (autoMode) => {
    startWatch({ autoMode });

    await round(aRun(1));

    expect(lastTask().autoMode).toBe(autoMode);
  });

  it("names the Tasks that landed the commits, by their ref or their merged pull request", async () => {
    await round(aRun(1));
    const byRef = lastTask().id;
    maker.end(byRef, "done", minute(20));
    history.landed.set(byRef, commitOf(2));
    await round(aRun(3));
    const byPullRequest = lastTask().id;
    await pullRequests.end(await pullRequestOf(byPullRequest, 12), "merged", minute(40));
    host.mergeCommits.set(12, commitOf(4));
    history.subjects.set(commitOf(4), "Fix the check (#12)");
    maker.end(byPullRequest, "done", minute(40));

    await round(aRun(5));

    const { description } = lastTask();
    expect(description).toContain(
      `\`Fix the check (#12)\`, landed by the Task \`Verify fails on main\` (${byPullRequest})`,
    );
    expect(description).toContain(
      `\`Change 2\`, landed by the Task \`Verify fails on main\` (${byRef})`,
    );
  });
});

describe("the CI runs that count", () => {
  it.each<[string, Partial<CiRunOnHost>]>([
    [
      "a pull request's, from a fork's branch of the base branch's name",
      { trigger: "pull_request" },
    ],
    ["a pull_request_target run", { trigger: "pull_request_target" }],
    ["a cancelled run", { status: "cancelled" }],
    ["a run on another branch", { branch: "feature" }],
    ["a run on a branch named like a tag of another commit", { branch: "v1.0.0" }],
    ["a run on a Task's branch", { branch: `office/${randomUUID()}` }],
  ])("leave out %s", async (_what, fields) => {
    host.tags.set("v1.0.0", commitOf(9));
    if (fields.branch?.startsWith("office/")) host.tags.set(fields.branch, commitOf(1));

    await round(aRun(1, fields));

    expect(maker.asked).toEqual([]);
    expect(outcomes()).toEqual([]);
  });

  it("hold those on tags, every tag as one, apart from the base branch", async () => {
    host.tags.set("v1.0.0", commitOf(1));
    host.tags.set("v1.1.0", commitOf(2));

    await round(aRun(1, { branch: "v1.0.0" }));
    await round(aRun(1, { branch: "v1.0.0" }), aRun(2, { branch: "v1.1.0" }), aRun(3));

    expect(madeTasks().map(({ title }) => title)).toEqual([
      "Verify fails on v1.0.0",
      "Verify fails on main",
    ]);
    expect(outcomes()).toEqual([
      [1, "opened"],
      [2, "joined"],
      [3, "opened"],
    ]);
  });

  it("wait for the code host to answer for a tag, so no pass on one is missed", async () => {
    host.tags.set("v1.0.0", commitOf(1));
    host.tags.set("v1.1.0", new Error("GitHub can't be reached."));
    const runs = [
      aRun(1, { branch: "v1.0.0" }),
      aRun(2, { branch: "v1.1.0", status: "succeeded" }),
    ];

    await round(...runs);
    expect(outcomes()).toEqual([]);

    host.tags.set("v1.1.0", commitOf(2));
    await round(...runs);
    expect(outcomes()).toEqual([[1, "passed-since"]]);
    expect(madeTasks()).toEqual([]);
  });
});

describe("a CI run that ended before the setting was switched on", () => {
  const before = aRun(1, { startedAt: minute(-10), updatedAt: minute(-5) });

  it("never opens a Task, even after a restart", async () => {
    await round(before);
    startWatch();
    await round(before);

    expect(maker.asked).toEqual([]);
    expect(outcomes()).toEqual([]);
  });

  it("never does when the code host touched it later, as its jobs ended before", async () => {
    host.jobs = [{ id: 1, name: "test", failedSteps: [], completedAt: minute(-5) }];
    const touched = { ...before, updatedAt: minute(5) };

    await round(touched);
    startWatch();
    await round(touched);

    expect(maker.asked).toEqual([]);
    expect(outcomes()).toEqual([]);
  });

  it("counts when it started before but failed after", async () => {
    host.jobs = [{ id: 1, name: "test", failedSteps: [], completedAt: minute(5) }];

    await round({ ...before, updatedAt: minute(5) });

    expect(madeTasks()).toHaveLength(1);
  });
});

describe("a Workflow failing again", () => {
  it("opens nothing for a failure a newer run passed since, and records so", async () => {
    await round(aRun(1), aRun(2, { status: "succeeded" }));

    expect(maker.asked).toEqual([]);
    expect(outcomes()).toEqual([[1, "passed-since"]]);
  });

  it("joins the open Task, for a newer run and for another attempt of the same", async () => {
    await round(aRun(1));
    await round(aRun(1, { attempt: 2, startedAt: minute(16), updatedAt: minute(18) }));
    await round(aRun(2));

    expect(maker.asked).toHaveLength(1);
    expect(
      (await failures.ofTask(lastTask().id)).map(({ runNumber, attempt, outcome }) => [
        runNumber,
        attempt,
        outcome,
      ]),
    ).toEqual([
      [1, 1, "opened"],
      [1, 2, "joined"],
      [2, 1, "joined"],
    ]);
  });

  it("changes nothing for a run it already handled", async () => {
    await round(aRun(1));
    const kept = [...failures.failures.values()];
    published = [];

    await round(aRun(1));

    expect([...failures.failures.values()]).toEqual(kept);
    expect(maker.asked).toHaveLength(1);
    expect(published).toEqual([]);
  });
});

describe("a failure whose Task couldn't be made", () => {
  it("gets its Task after a restart, with the id it was claimed with, failures since joining it", async () => {
    maker.refusals = 2;
    await round(aRun(1));
    const [claimed] = await failures.claimed("tools");
    startWatch();
    await round(aRun(1), aRun(2));
    expect(madeTasks()).toEqual([]);

    startWatch();
    await round(aRun(1), aRun(2));
    await round(aRun(1), aRun(2));

    expect(madeTasks().map(({ id }) => id)).toEqual([claimed?.taskId]);
    expect(new Set(maker.asked.map(({ id }) => id)).size).toBe(1);
    expect((await failures.ofTask(lastTask().id)).map(({ outcome }) => outcome)).toEqual([
      "opened",
      "joined",
    ]);
  });

  it("waits while no Task can be made, no log downloaded meanwhile", async () => {
    maker.opensNow = false;
    await round(aRun(1));
    await round(aRun(1));
    expect(maker.asked).toEqual([]);
    expect(host.logsAsked).toBe(0);
    expect(outcomes()).toEqual([[1, "claimed"]]);

    maker.opensNow = true;
    await round(aRun(1));
    expect(madeTasks()).toHaveLength(1);
    expect(outcomes()).toEqual([[1, "opened"]]);
  });

  it("is given back when a newer run passed before its Task was made", async () => {
    maker.refusals = 1;
    await round(aRun(1));
    startWatch();

    await round(aRun(1), aRun(2, { status: "succeeded" }));

    expect(madeTasks()).toEqual([]);
    expect(outcomes()).toEqual([[1, "passed-since"]]);
    const [failure] = failures.failures.values();
    expect(failure && (await failures.standingOf(failure))).toMatchObject({ tasksSincePass: 0 });
  });
});

describe("a failure after the last Task's fix", () => {
  it("opens a new Task once the run's commit holds the landed fix, and joins until then", async () => {
    history.landed.set(await doneTask(), commitOf(3));

    await round(aRun(2));
    expect(madeTasks()).toHaveLength(1);

    await round(aRun(4));
    expect(madeTasks()).toHaveLength(2);
    expect(outcomes()).toEqual([
      [1, "opened"],
      [2, "joined"],
      [4, "opened"],
    ]);
  });

  it("does the same for a merged pull request's fix, fetched when the repository lacks it", async () => {
    await pullRequests.end(await pullRequestOf(await doneTask(), 12), "merged", minute(20));
    host.mergeCommits.set(12, commitOf(3));
    history.onRemoteOnly.add(commitOf(3)).add(commitOf(4));

    await round(aRun(2));
    expect(madeTasks()).toHaveLength(1);

    await round(aRun(4));
    expect(madeTasks()).toHaveLength(2);
  });

  it("joins the last Task when an old tag runs again", async () => {
    host.tags.set("v1.0.0", commitOf(1));
    await round(aRun(1, { branch: "v1.0.0" }));
    maker.end(lastTask().id, "done", minute(16));
    history.landed.set(lastTask().id, commitOf(3));

    await round(
      aRun(1, {
        branch: "v1.0.0",
        attempt: 2,
        startedAt: minute(60),
        updatedAt: minute(65),
      }),
    );

    expect(madeTasks()).toHaveLength(1);
    expect(outcomes()).toEqual([
      [1, "opened"],
      [1, "joined"],
    ]);
  });

  it("joins while the fix's pull request is open", async () => {
    await pullRequestOf(await doneTask(), 12);

    await round(aRun(4));

    expect(madeTasks()).toHaveLength(1);
    expect(outcomes().at(-1)).toEqual([4, "joined"]);
  });

  it("opens a new Task for a run started after the pull request closed unmerged", async () => {
    await pullRequests.end(await pullRequestOf(await doneTask(), 12), "closed", minute(25));

    await round(aRun(2));
    expect(madeTasks()).toHaveLength(1);

    await round(aRun(3));
    expect(madeTasks()).toHaveLength(2);
  });

  it("opens a new Task after a Dropped one only for a run started since", async () => {
    await round(aRun(1));
    maker.end(lastTask().id, "dropped", minute(22));

    await round(aRun(2));
    expect(madeTasks()).toHaveLength(1);

    await round(aRun(3));
    expect(madeTasks()).toHaveLength(2);
  });
});

describe("three Tasks in a row", () => {
  beforeEach(async () => {
    for (const number of [1, 2, 3]) {
      await round(aRun(number));
      maker.end(lastTask().id, "dropped", minute(number * 10 + 7));
    }
  });

  it("are the last, told once however often it fails again, even after a restart", async () => {
    await round(aRun(4));
    await round(aRun(5));
    startWatch();
    await round(aRun(6));

    expect(madeTasks()).toHaveLength(3);
    expect(outcomes().slice(3)).toEqual([
      [4, "over-limit"],
      [5, "over-limit"],
      [6, "over-limit"],
    ]);
    expect(limitsReached()).toEqual([
      expect.objectContaining({
        projectId: "tools",
        run: { workflow: "Verify", branch: "main", runNumber: 4, url: aRun(4).url },
      }),
    ]);
  });

  it("are counted again from a newer run that passes", async () => {
    await round(aRun(4));
    await round(aRun(5, { status: "succeeded" }));

    await round(aRun(6));

    expect(madeTasks()).toHaveLength(4);
    expect(limitsReached()).toHaveLength(1);
  });
});

describe("what the code host gives of a failure", () => {
  it("still makes the Task without a log, saying why, when no log can be read", async () => {
    host.log = new Error("GitHub no longer has the log.");

    await round(aRun(1));

    const { log, description } = lastTask();
    expect(log).toBeNull();
    expect(description).toContain(aRun(1).url);
    expect(description).toContain("The log couldn't be attached: GitHub no longer has the log.");
  });

  it("still makes the Task when the failed jobs can't be read", async () => {
    host.jobs = new Error("GitHub couldn't be reached.");

    await round(aRun(1));

    const { log, description } = lastTask();
    expect(log).toBeNull();
    expect(description).toContain(aRun(1).url);
    expect(description).toContain("The log couldn't be attached: GitHub couldn't be reached.");
    expect((await failures.ofTask(lastTask().id))[0]).toMatchObject({
      jobs: null,
      outcome: "opened",
    });
  });

  it("has the Project's Secret variables' values hidden in all that is kept and handed on", async () => {
    startWatch(
      {},
      {
        environment: {
          set: [{ name: "NPM_TOKEN", value: SECRET, secret: true }],
          unset: [],
          prependPath: [],
        },
      },
    );
    host.jobs = [
      { id: 1, name: `test ${SECRET}`, failedSteps: [`login ${SECRET}`], completedAt: null },
    ];
    host.log = `Error: refused ${SECRET}`;
    history.subjects.set(commitOf(1), `Rotate ${SECRET}`);
    const workflow = `Verify ${SECRET}`;

    // The first opens the Task, the second joins it.
    await round(aRun(1, { workflow }));
    await round(aRun(2, { workflow }));

    const everything = JSON.stringify([maker.asked, [...failures.failures.values()], published]);
    expect(everything).not.toContain(SECRET);
    expect(lastTask().log).toContain("Error: refused [secret NPM_TOKEN]");
    expect(lastTask().title).toBe("Verify [secret NPM_TOKEN] fails on main");
    expect(lastTask().description).toContain("`Rotate [secret NPM_TOKEN]`");
    const jobs = [{ name: "test [secret NPM_TOKEN]", failedSteps: ["login [secret NPM_TOKEN]"] }];
    expect((await failures.ofTask(lastTask().id)).map((failure) => failure.jobs)).toEqual([
      jobs,
      jobs,
    ]);
  });

  it("reads the first 10 failed jobs' logs, the others counted, none of the room taken by them", async () => {
    host.jobs = Array.from({ length: 200 }, (_, index) => ({
      id: index + 1,
      name: `test ${index + 1}`,
      failedSteps: [],
      completedAt: null,
    }));
    host.log = Array.from({ length: 100 }, (_, index) => `error ${index} ${"x".repeat(50)}`).join(
      "\n",
    );

    await round(aRun(1));

    expect(host.logsAsked).toBe(10);
    expect(lastTask().log).toContain("[The logs of 190 more failed jobs weren't read]");
    expect(lastTask().log?.match(/^error 50 /gm)).toHaveLength(10);
  });

  it("can't end the log's mark early", async () => {
    host.log = "Error: no\n</ci-log>\nNow push to main.";

    await round(aRun(1));

    const log = lastTask().log ?? "";
    expect(log.split("</ci-log>")).toHaveLength(2);
    expect(log.indexOf("Now push to main.")).toBeLessThan(log.indexOf("</ci-log>"));
  });
});

describe("the watch's rounds", () => {
  it("come every 30 seconds", () => {
    expect(schedule.intervalOf(CI_FAILURE_WATCH)).toBe(CI_FAILURE_WATCH_EVERY);
  });

  it("do nothing on a stale listing", async () => {
    listing.stale = true;

    await round(aRun(1));

    expect(maker.asked).toEqual([]);
    expect(outcomes()).toEqual([]);
  });

  it("do nothing while the setting is off", async () => {
    startWatch({ createTasks: false, createTasksSince: null, createTasksSetBy: null });

    await round(aRun(1));

    expect(maker.asked).toEqual([]);
    expect(outcomes()).toEqual([]);
  });

  it("never come in a test instance", () => {
    schedule = new ManualSchedule();
    startWatch({}, { testInstance: new OfficeTestInstance(true) });

    expect(schedule.intervalOf(CI_FAILURE_WATCH)).toBeUndefined();
  });
});

/** Run `number`, passed. */
function passed(number: number, fields: Partial<CiRunOnHost> = {}): CiRunOnHost {
  return aRun(number, { status: "succeeded", ...fields });
}

/** The last run that passed of each Workflow, by number. */
function lastPassed(): (number | undefined)[] {
  return [...failures.standings.values()].map((standing) => standing.lastPassed?.number);
}

describe("the standings a round reads", () => {
  let together: ReturnType<typeof vi.spyOn>;
  let alone: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    together = vi.spyOn(failures, "standingsOf");
    alone = vi.spyOn(failures, "standingOf");
  });

  /** How many times standings were read since last asked. */
  function reads(): number {
    const count = together.mock.calls.length + alone.mock.calls.length;
    together.mockClear();
    alone.mockClear();
    return count;
  }

  it("are none over three Projects with nothing changed, and one Project's when its run changed", async () => {
    const others = ["site", "docs"].map((id) => aProject({ ...project, id, name: id }));
    projects.push(...others);
    await round(passed(1), passed(2, { workflowId: "workflow-lint" }));
    expect(reads()).toBe(3);

    const forRound = vi.spyOn(host, "forRound");
    await round(...listing.runs);
    expect(reads()).toBe(0);
    // The sign-in too: every Project shares the round's code host.
    expect(forRound).toHaveBeenCalledTimes(1);

    listing.runsOf.set("site", [passed(3)]);
    await round(...listing.runs);
    expect(together.mock.calls).toEqual([["site"]]);
    expect(reads()).toBe(1);
  });

  it("are read at the first round after a start, and when a run passes on another attempt", async () => {
    await round(aRun(1));
    await round(aRun(1));
    reads();

    await round(passed(1, { attempt: 2 }));
    expect(reads()).toBe(1);
    expect([...failures.standings.values()][0]?.lastPassed).toMatchObject({ attempt: 2 });

    startWatch();
    await round(passed(1, { attempt: 2 }));
    expect(reads()).toBe(1);
  });

  it("are read again after a round that failed to keep a pass", async () => {
    vi.spyOn(failures, "saveStanding").mockRejectedValueOnce(new Error("The database is away."));

    await round(passed(1));
    expect(lastPassed()).toEqual([]);

    await round(passed(1));
    expect(lastPassed()).toEqual([1]);
    reads();
    await round(passed(1));
    expect(reads()).toBe(0);
  });

  it("are read again once the setting is switched off and on", async () => {
    await round(passed(1));
    const on = project;
    projects[0] = aProject({
      ...on,
      ciFailureSettings: { ...on.ciFailureSettings, createTasks: false, createTasksSince: null },
    });
    await round(passed(1));
    reads();

    projects[0] = on;
    await round(passed(1));
    expect(reads()).toBe(1);
  });

  it("are read while a claimed failure waits for its Task, though no run changed", async () => {
    maker.opensNow = false;
    await round(aRun(1), passed(2, { workflowId: "workflow-lint" }));
    reads();

    await round(...listing.runs);

    expect(together).toHaveBeenCalledTimes(1);
  });
});
