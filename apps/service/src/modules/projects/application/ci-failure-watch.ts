import { randomUUID } from "node:crypto";
import { Injectable, Logger, Optional, type OnApplicationBootstrap } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import {
  afterPass,
  countedOn,
  decideCiFailure,
  failedSince,
  isNewerRun,
  newerRunOf,
  NO_CI_WORKFLOW_STANDING,
  type CiBranchGroup,
  type CiFailureDecision,
  type CiWorkflowStanding,
  type LastCiFailureTask,
} from "../domain/ci-failure.js";
import { CiFailureLimitReached, CiFailuresChanged } from "../domain/ci-failure-events.js";
import {
  orderOf,
  type CiFailure,
  type CiFailureOutcome,
  type CiWorkflowOnBranch,
} from "../domain/ci-failure-record.js";
import { taskIdOf } from "../domain/ci-run.js";
import { OutputMask } from "../domain/output-mask.js";
import type { Project } from "../domain/project.js";
import { CiFailureRepository } from "../ports/ci-failure-repository.js";
import type { CiRunOnHost } from "../ports/code-host.js";
import { ProjectRepository } from "../ports/project-repository.js";
import { CiFailureFixes } from "./ci-failure-fixes.js";
import { CiFailureOpenings } from "./ci-failure-openings.js";
import { CiFailureTasks } from "./ci-failure-tasks.js";
import { CiRunWatch } from "./ci-run-watch.js";
import {
  ProjectIssueHosts,
  type ProjectIssueHost,
  type ProjectIssueHostsOfRound,
} from "./project-issue-hosts.js";

export const CI_FAILURE_WATCH = "failed ci runs";
/** How long the watch waits after each round. */
export const CI_FAILURE_WATCH_EVERY = 30_000;

/** A listed run that counts, with where. */
interface CountedRun {
  readonly run: CiRunOnHost & { readonly branch: string };
  readonly workflow: CiWorkflowOnBranch;
}

/**
 * Turns the failed CI runs of each Project whose setting is on into Bug Tasks (spec §2.1.1). Every
 * `CI_FAILURE_WATCH_EVERY` it compares the Project's fresh listing (`CiRunWatch`) with the failures
 * kept, rather than waiting for an event a crash would lose: it finishes the Tasks claimed but not
 * made, keeps each newer run that passed, then decides each new failure, oldest first. A failure is
 * claimed with its Task's id before the Task is made, so a round cut short never makes two. The
 * standings are read together, and only when the runs that count changed since their passes were
 * last kept, or a claimed failure waits; failures are compared every round.
 */
@Injectable()
export class CiFailureWatch implements OnApplicationBootstrap {
  private readonly logger = new Logger(CiFailureWatch.name);
  /** By Project, whether each listed run off the base branch is on a tag, by run id. */
  private readonly onTag = new Map<string, Map<number, boolean>>();
  /**
   * By Project, the runs that counted when their passes were last kept, as `countedMark` words them.
   * In memory only: the first round after a start keeps every pass.
   */
  private readonly passesKeptOf = new Map<string, string>();
  /** The runs their jobs showed ended before the setting was on, not asked for again. */
  private readonly endedBeforeSetting = new Set<string>();
  private running: Promise<void> | undefined;

  constructor(
    private readonly projects: ProjectRepository,
    private readonly runs: CiRunWatch,
    private readonly hosts: ProjectIssueHosts,
    private readonly failures: CiFailureRepository,
    private readonly tasks: CiFailureTasks,
    private readonly fixes: CiFailureFixes,
    private readonly openings: CiFailureOpenings,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onApplicationBootstrap(): void {
    if (this.testInstance.on) return;
    this.schedule.every(CI_FAILURE_WATCH, CI_FAILURE_WATCH_EVERY, () => this.check());
  }

  /** A round of every Project, or the one under way: never two at once. */
  check(): Promise<void> {
    this.running ??= this.round().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async round(): Promise<void> {
    const projects = await this.projects.list();
    this.forgetProjectsGone(projects);
    const hosts = this.hosts.forRound();
    for (const project of projects) {
      const since = project.ciFailureSettings.createTasksSince;
      if (!project.ciFailureSettings.createTasks || since === null) {
        this.onTag.delete(project.id);
        this.passesKeptOf.delete(project.id);
        continue;
      }
      await this.trying(project, () => this.checkProject(project, since, hosts));
    }
  }

  private async checkProject(
    project: Project,
    since: Date,
    hosts: ProjectIssueHostsOfRound,
  ): Promise<void> {
    const { runs, projects } = this.runs.list(project.id);
    const [listing] = projects;
    if (listing === undefined || listing.stale || listing.checkedAt === null) return;
    const onHost = await hosts.of(project);
    if (onHost === undefined || (await onHost.host.whyCannotRead(onHost.remoteUrl)) !== undefined) {
      return;
    }
    const counted = (await this.countedRuns(project, onHost, runs)).toSorted((one, other) =>
      isNewerRun(one.run, other.run) ? 1 : -1,
    );
    const claimed = await this.failures.claimed(project.id);
    const mark = countedMark(counted, since);
    if (claimed.length > 0 || this.passesKeptOf.get(project.id) !== mark) {
      await this.keepPasses(project, counted);
      // Only now: a round that fails before this keeps the passes again at the next.
      this.passesKeptOf.set(project.id, mark);
    }
    for (const failure of claimed) {
      await this.trying(project, () => this.finish(project, onHost, failure, since));
    }
    const kept = new Set(
      (
        await this.failures.ofRuns(
          project.id,
          counted.map(({ run }) => run.id),
        )
      ).map(({ runId, attempt }) => runKey(runId, attempt)),
    );
    for (const { run, workflow } of counted) {
      if (!failedSince(run, since) || kept.has(runKey(run.id, run.attempt))) continue;
      await this.trying(project, () => this.decide(project, onHost, run, workflow, since));
    }
  }

  /**
   * The finished runs on the base branch or on a tag the code host confirms at the run's commit. A
   * Workflow with a run it can't confirm now has none of its tag runs answered, as a pass left out
   * would let an older failure open a Task.
   */
  private async countedRuns(
    project: Project,
    onHost: ProjectIssueHost,
    runs: readonly CiRunOnHost[],
  ): Promise<readonly CountedRun[]> {
    const answers = this.onTag.get(project.id) ?? new Map<number, boolean>();
    const stillListed = new Map<number, boolean>();
    this.onTag.set(project.id, stillListed);
    const unanswered = new Set<string>();
    const counted: CountedRun[] = [];
    for (const run of runs) {
      const { branch } = run;
      if (run.status !== "succeeded" && run.status !== "failed") continue;
      const on = countedOn(run, project.baseBranch);
      if (on === undefined || branch === null || taskIdOf(run) !== null) continue;
      const count = (branchGroup: CiBranchGroup) =>
        counted.push({
          run: { ...run, branch },
          workflow: { projectId: project.id, workflowId: run.workflowId, branchGroup },
        });
      if (on === "base-branch") {
        count("base-branch");
        continue;
      }
      try {
        const isTag =
          answers.get(run.id) ??
          (await onHost.host.tagCommit(onHost.remoteUrl, branch)) === run.commit;
        stillListed.set(run.id, isTag);
        if (isTag) count("tags");
      } catch (error) {
        unanswered.add(run.workflowId);
        this.logger.warn(`Asking for the tag of a CI run of ${project.name}: ${messageOf(error)}`);
      }
    }
    return counted.filter(
      ({ workflow }) =>
        workflow.branchGroup === "base-branch" || !unanswered.has(workflow.workflowId),
    );
  }

  /** `counted` oldest first, so each pass moves its Workflow's standing on. */
  private async keepPasses(project: Project, counted: readonly CountedRun[]): Promise<void> {
    const passed = counted.filter(({ run }) => run.status === "succeeded");
    if (passed.length === 0) return;
    const standings = new Map(
      (await this.failures.standingsOf(project.id)).map(({ workflow, standing }) => [
        workflowKey(workflow),
        standing,
      ]),
    );
    let changed = false;
    for (const { run, workflow } of passed) {
      const key = workflowKey(workflow);
      const standing = afterPass(standings.get(key) ?? NO_CI_WORKFLOW_STANDING, run);
      if (standing === undefined) continue;
      await this.failures.saveStanding(workflow, standing);
      standings.set(key, standing);
      changed = true;
    }
    if (changed) await this.events.publish(new CiFailuresChanged(project.id));
  }

  /**
   * Makes a claimed failure's Task whole. One whose Task was never made is given back instead when
   * a newer run passed since, or the setting was switched off and on again after it.
   */
  private async finish(
    project: Project,
    onHost: ProjectIssueHost,
    failure: CiFailure,
    since: Date,
  ): Promise<void> {
    const standing = await this.failures.standingOf(failure);
    const { lastPassed } = standing;
    const outdated =
      failure.recordedAt.getTime() < since.getTime() ||
      (lastPassed !== null && isNewerRun(lastPassed, orderOf(failure)));
    if (
      outdated &&
      failure.taskId !== null &&
      (await this.tasks.standingOf(failure.taskId)) === undefined
    ) {
      await this.failures.release(failure);
      return;
    }
    await this.openings.open(project, onHost, failure, standing);
  }

  private async decide(
    project: Project,
    onHost: ProjectIssueHost,
    run: CountedRun["run"],
    workflow: CiWorkflowOnBranch,
    since: Date,
  ): Promise<void> {
    const key = runKey(run.id, run.attempt);
    if (this.endedBeforeSetting.has(key)) return;
    if (await this.endedBefore(onHost, run, since)) {
      this.endedBeforeSetting.add(key);
      return;
    }
    const standing = await this.failures.standingOf(workflow);
    const lastTask = await this.lastTaskFor(project, onHost, run, workflow);
    const decision = decideCiFailure(run, standing, lastTask);
    const now = this.schedule.now();
    const mask = OutputMask.of(project.environment);
    const failure: CiFailure = {
      ...workflow,
      id: randomUUID(),
      runId: run.id,
      attempt: run.attempt,
      runNumber: run.number,
      workflow: mask.mask(run.workflow),
      branch: mask.mask(run.branch),
      commit: run.commit,
      url: run.url,
      // A claimed failure's are read as its Task is made, with their logs.
      jobs:
        decision.kind === "open"
          ? null
          : await this.openings.failedJobsOf(project, onHost, { runId: run.id, ...run }),
      outcome: OUTCOMES[decision.kind],
      taskId: taskIdFor(decision),
      notTheCodes: null,
      recordedAt: now,
    };
    const after = standingAfter(standing, run, decision, now);
    if (!(await this.failures.record(failure, after))) return;
    if (decision.kind === "open") {
      await this.openings.open(project, onHost, failure, after);
      return;
    }
    if (decision.kind === "over-limit" && decision.notify) {
      const { workflow: name, branch, runNumber, url } = failure;
      await this.events.publish(
        new CiFailureLimitReached(project.id, { workflow: name, branch, runNumber, url }),
      );
    }
    await this.events.publish(new CiFailuresChanged(project.id));
  }

  /** The Workflow's last Task as the run finds it; one claimed and not made yet is open already. */
  private async lastTaskFor(
    project: Project,
    { host }: ProjectIssueHost,
    run: CiRunOnHost,
    workflow: CiWorkflowOnBranch,
  ): Promise<LastCiFailureTask | undefined> {
    const last = await this.failures.lastWithTask(workflow);
    if (last === undefined || last.taskId === null) return undefined;
    if (last.outcome === "claimed") return { taskId: last.taskId, standing: "open" };
    return this.fixes.standingFor(project, host, last.taskId, run.commit);
  }

  /**
   * Whether a run that started before `since` had ended by then, though the code host touched it
   * later: its jobs say when it did. One whose jobs can't be read counts by when it was updated.
   */
  private async endedBefore(
    { host, remoteUrl }: ProjectIssueHost,
    run: CiRunOnHost,
    since: Date,
  ): Promise<boolean> {
    if (run.startedAt !== null && run.startedAt.getTime() >= since.getTime()) return false;
    try {
      const jobs = await host.failedJobs(remoteUrl, run.id, run.attempt);
      return (
        jobs.length > 0 &&
        jobs.every(
          ({ completedAt }) => completedAt !== null && completedAt.getTime() < since.getTime(),
        )
      );
    } catch {
      return false;
    }
  }

  /** Drops what is held of Projects removed since. */
  private forgetProjectsGone(projects: readonly Project[]): void {
    const ids = new Set(projects.map((project) => project.id));
    for (const held of [this.onTag, this.passesKeptOf]) {
      for (const projectId of held.keys()) if (!ids.has(projectId)) held.delete(projectId);
    }
  }

  /** One failure, or one Project, that can't be handled now holds up none of the others. */
  private async trying(project: Project, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.warn(
        `Handling the failed CI runs of ${project.name} failed: ${messageOf(error)}`,
      );
    }
  }
}

const OUTCOMES: Readonly<Record<CiFailureDecision["kind"], CiFailureOutcome>> = {
  "passed-since": "passed-since",
  join: "joined",
  "over-limit": "over-limit",
  open: "claimed",
};

function taskIdFor(decision: CiFailureDecision): string | null {
  if (decision.kind === "join") return decision.taskId;
  return decision.kind === "open" ? randomUUID() : null;
}

function standingAfter(
  standing: CiWorkflowStanding,
  run: CiRunOnHost,
  decision: CiFailureDecision,
  now: Date,
): CiWorkflowStanding {
  return {
    ...standing,
    lastFailed: newerRunOf(run, standing.lastFailed),
    tasksSincePass: standing.tasksSincePass + (decision.kind === "open" ? 1 : 0),
    limitNotifiedAt:
      decision.kind === "over-limit" && decision.notify ? now : standing.limitNotifiedAt,
  };
}

/**
 * What keeping the passes of `counted` rests on, comparable as text: a re-run changes a run's
 * attempt and conclusion under the same id, and the setting switched on again starts over.
 */
function countedMark(counted: readonly CountedRun[], since: Date): string {
  return JSON.stringify([
    since.getTime(),
    counted.map(({ run, workflow }) => [
      workflowKey(workflow),
      run.id,
      run.number,
      run.attempt,
      run.status,
      run.commit,
      run.updatedAt.getTime(),
    ]),
  ]);
}

function workflowKey({ workflowId, branchGroup }: CiWorkflowOnBranch): string {
  return `${branchGroup}/${workflowId}`;
}

function runKey(runId: number, attempt: number): string {
  return `${runId}/${attempt}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
