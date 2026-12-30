import { IssueHostForTests } from "../ports/code-host.fixtures.js";
import type { CiRunOnHost, FailedJobOnHost } from "../ports/code-host.js";
import type { Git, ListedCommit, NamedRef, Upstream } from "../ports/git.js";
import type {
  CiFailureTaskMaker,
  CiFailureTaskStanding,
  NewCiFailureTask,
} from "./ci-failure-tasks.js";
import type { CiRunList } from "./ci-run-watch.js";
import { ProjectIssueHosts, type ProjectIssueHost } from "./project-issue-hosts.js";

/** When the setting is switched on in these tests. */
export const SWITCHED_ON_AT = new Date("2026-12-01T10:00:00Z");

/** `minutes` after the setting was switched on. */
export function minute(minutes: number): Date {
  return new Date(SWITCHED_ON_AT.getTime() + minutes * 60_000);
}

/** The commit CI run `number` (1 to 9) runs on: each is made on the one before it. */
export function commitOf(number: number): string {
  return String(number).repeat(40);
}

/** Failed push run `number` (1 to 9) on `main`, started 10 minutes after the one before it. */
export function aRun(number: number, fields: Partial<CiRunOnHost> = {}): CiRunOnHost {
  return {
    id: 1000 + number,
    number,
    attempt: 1,
    workflowId: "workflow-verify",
    workflow: "Verify",
    title: `Change ${number}`,
    trigger: "push",
    branch: "main",
    commit: commitOf(number),
    status: "failed",
    startedAt: minute(number * 10),
    updatedAt: minute(number * 10 + 5),
    url: `https://github.com/office/tools/actions/runs/${1000 + number}`,
    ...fields,
  };
}

/** The Project's CI runs as the test lists them, in place of the CI run watch. */
export class CiRunsForTests {
  runs: readonly CiRunOnHost[] = [];
  /** The runs of the Projects that have others than `runs`, by Project. */
  readonly runsOf = new Map<string, readonly CiRunOnHost[]>();
  stale = false;

  list(projectId: string): CiRunList {
    return {
      runs: (this.runsOf.get(projectId) ?? this.runs).map((run) => ({
        ...run,
        projectId,
        taskId: null,
      })),
      projects: [{ projectId, checkedAt: SWITCHED_ON_AT, stale: this.stale, problem: null }],
    };
  }
}

/** A code host whose runs' failed jobs, logs, tags and merges a test sets; an Error is thrown. */
export class CiHostForTests extends IssueHostForTests {
  jobs: readonly FailedJobOnHost[] | Error = [
    { id: 1, name: "test", failedSteps: ["Run npm test"], completedAt: null },
  ];
  log: string | Error = "Error: expected 1 to be 2";
  /** How many job logs were asked for. */
  logsAsked = 0;
  /** The commit of each tag, by its name; an Error is thrown. */
  readonly tags = new Map<string, string | Error>();
  /** The commit each merged pull request made, by its number. */
  readonly mergeCommits = new Map<number, string>();

  override async failedJobs(): Promise<readonly FailedJobOnHost[]> {
    if (this.jobs instanceof Error) throw this.jobs;
    return this.jobs;
  }

  override async jobLog(): Promise<string> {
    this.logsAsked += 1;
    if (this.log instanceof Error) throw this.log;
    return this.log;
  }

  override async tagCommit(_remoteUrl?: string, tag = ""): Promise<string | undefined> {
    const commit = this.tags.get(tag);
    if (commit instanceof Error) throw commit;
    return commit;
  }

  override async mergeCommitOf(_remoteUrl?: string, number = 0): Promise<string | undefined> {
    return this.mergeCommits.get(number);
  }
}

/** Every Project's repository is on `host`. */
export class CiHostOfEveryProject extends ProjectIssueHosts {
  constructor(private readonly host: CiHostForTests) {
    super(undefined as never, undefined as never);
  }

  override async of(): Promise<ProjectIssueHost | undefined> {
    return { remoteUrl: this.host.remoteUrl, host: this.host };
  }
}

type HistoryOfGit = Pick<
  Git,
  "contains" | "fetchRemote" | "findCommit" | "listCommitsNotIn" | "refsUnder" | "upstreamOf"
>;

/** A repository of nine commits, `commitOf(1)` to `commitOf(9)`, each made on the one before. */
export class HistoryForTests implements HistoryOfGit {
  /** The subjects a test gives commits, by the commit; the others are "Change <number>". */
  readonly subjects = new Map<string, string>();
  /** The commits only the remote has, until the next fetch. */
  readonly onRemoteOnly = new Set<string>();
  /** The commit each Task landed as, by the Task's id. */
  readonly landed = new Map<string, string>();

  async findCommit(_path: string, revision: string): Promise<string | undefined> {
    return numberOf(revision) === undefined || this.onRemoteOnly.has(revision)
      ? undefined
      : revision;
  }

  async upstreamOf(): Promise<Upstream> {
    return { remote: "origin", branch: "main" };
  }

  async fetchRemote(): Promise<void> {
    this.onRemoteOnly.clear();
  }

  async contains(_path: string, revision: string, ancestor: string): Promise<boolean> {
    return (numberOf(ancestor) ?? Infinity) <= (numberOf(revision) ?? 0);
  }

  async listCommitsNotIn(
    _path: string,
    tip: string,
    bases: readonly string[],
    limit: number,
  ): Promise<readonly ListedCommit[]> {
    const from = Math.max(0, ...bases.map((base) => numberOf(base) ?? 0));
    const listed: ListedCommit[] = [];
    for (let number = numberOf(tip) ?? 0; number > from; number -= 1) {
      const commit = commitOf(number);
      listed.push({ commit, subject: this.subjects.get(commit) ?? `Change ${number}` });
    }
    return listed.slice(0, limit);
  }

  async refsUnder(_path: string, prefix: string): Promise<readonly NamedRef[]> {
    return [...this.landed].map(([taskId, commit]) => ({ ref: `${prefix}${taskId}`, commit }));
  }
}

/** Work's side of a failed CI run's Task, in memory. */
export class CiFailureTaskMakerForTests implements CiFailureTaskMaker {
  /** Every call to make a Task, refused ones too, in order. */
  readonly asked: NewCiFailureTask[] = [];
  /** The Tasks made, by id: made again, a Task stays one. */
  readonly made = new Map<string, NewCiFailureTask>();
  private readonly ended = new Map<string, CiFailureTaskStanding>();
  /** How many of the next calls are refused, as while the fire alarm is on. */
  refusals = 0;
  /** False as while the fire alarm is on. */
  opensNow = true;

  async canOpenNow(): Promise<boolean> {
    return this.opensNow;
  }

  async open(task: NewCiFailureTask): Promise<void> {
    this.asked.push(task);
    if (this.refusals > 0) {
      this.refusals -= 1;
      throw new Error("The fire alarm is on.");
    }
    if (!this.made.has(task.id)) this.made.set(task.id, task);
  }

  async standingOf(taskId: string): Promise<CiFailureTaskStanding | undefined> {
    return this.made.has(taskId) ? (this.ended.get(taskId) ?? { state: "open" }) : undefined;
  }

  async titlesOf(taskIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return new Map(
      taskIds.flatMap((id) => {
        const task = this.made.get(id);
        return task ? [[id, task.title] as const] : [];
      }),
    );
  }

  end(taskId: string, state: "done" | "dropped", endedAt: Date): void {
    this.ended.set(taskId, { state, endedAt });
  }
}

/** Which of the nine commits it is; undefined for any other. */
function numberOf(commit: string): number | undefined {
  return /^([1-9])\1{39}$/.test(commit) ? Number(commit[0]) : undefined;
}
