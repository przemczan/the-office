import { Injectable, Logger } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { CiWorkflowStanding } from "../domain/ci-failure.js";
import { CiFailuresChanged } from "../domain/ci-failure-events.js";
import type { CiFailure } from "../domain/ci-failure-record.js";
import {
  ciFailureDescription,
  ciFailureTaskTitle,
  COMMITS_LISTED_WITHOUT_A_PASS,
  MOST_COMMITS_LISTED,
  type CiFailureCommit,
  type FailedCiJob,
} from "../domain/ci-failure-task.js";
import { asCiLogFile, type CiJobLog } from "../domain/ci-log-extract.js";
import { OutputMask } from "../domain/output-mask.js";
import type { Project } from "../domain/project.js";
import { CiFailureRepository } from "../ports/ci-failure-repository.js";
import type { FailedJobOnHost } from "../ports/code-host.js";
import { Git } from "../ports/git.js";
import { PullRequestRepository } from "../ports/pull-request-repository.js";
import { CiFailureTasks } from "./ci-failure-tasks.js";
import { FetchedCommits } from "./fetched-commits.js";
import type { ProjectIssueHost } from "./project-issue-hosts.js";

/** How many failed jobs' logs are read for one Task; a large matrix fails alike in each. */
export const MOST_JOB_LOGS_READ = 10;
const LANDED_REFS = "refs/office/landed/";
/** The pull request a squash (`… (#12)`) or a merge commit's subject names. */
const PULL_REQUEST_OF_SUBJECT = /\(#(\d+)\)$|^Merge pull request #(\d+) /;

/** What could be read of a run's failed jobs: their logs' file, or why there is none. */
interface ReadLogs {
  readonly log: string | null;
  readonly missing: string | null;
}

/**
 * Makes a claimed failure's Task whole: reads the run's failed jobs and their logs, lists the
 * commits since the last run that passed, and has Work make the Task (`CiFailureTasks`). Everything
 * the code host gave is masked before it is kept or handed on.
 */
@Injectable()
export class CiFailureOpenings {
  private readonly logger = new Logger(CiFailureOpenings.name);

  constructor(
    private readonly failures: CiFailureRepository,
    private readonly tasks: CiFailureTasks,
    private readonly git: Git,
    private readonly commits: FetchedCommits,
    private readonly pullRequests: PullRequestRepository,
    private readonly events: EventBus,
  ) {}

  /**
   * Leaves the failure claimed for the next round while Work can make no Task, before anything is
   * downloaded for it; throws, leaving it so too, when making the Task fails.
   */
  async open(
    project: Project,
    onHost: ProjectIssueHost,
    failure: CiFailure,
    { lastPassed }: CiWorkflowStanding,
  ): Promise<void> {
    const { taskId } = failure;
    const { createTasksSetBy, autoMode } = project.ciFailureSettings;
    if (taskId === null || createTasksSetBy === null) return;
    if (!(await this.tasks.canOpenNow())) return;
    const mask = OutputMask.of(project.environment);
    const jobs = await this.jobsOf(onHost, failure);
    const kept = Array.isArray(jobs) ? maskedJobs(jobs, mask) : null;
    const { log, missing } = Array.isArray(jobs)
      ? await this.logsOf(onHost, jobs, mask)
      : { log: null, missing: mask.mask(jobs) };
    const lastPassedCommit = lastPassed?.commit ?? null;
    await this.tasks.open({
      id: taskId,
      projectId: project.id,
      title: ciFailureTaskTitle(failure),
      description: ciFailureDescription({
        ...failure,
        jobs: kept ?? [],
        commits: await this.commitsSince(project, onHost, failure.commit, lastPassedCommit, mask),
        lastPassedCommit,
        logMissing: missing,
      }),
      log,
      autoMode,
      createdBy: createTasksSetBy,
    });
    await this.failures.markOpened(failure.id, kept);
    await this.events.publish(new CiFailuresChanged(project.id));
  }

  /** The run's failed jobs, masked, for a failure that opens no Task; null when they can't be read. */
  async failedJobsOf(
    project: Project,
    onHost: ProjectIssueHost,
    run: Pick<CiFailure, "runId" | "attempt">,
  ): Promise<readonly FailedCiJob[] | null> {
    const jobs = await this.jobsOf(onHost, run);
    return Array.isArray(jobs) ? maskedJobs(jobs, OutputMask.of(project.environment)) : null;
  }

  /** The failed jobs, or why they can't be read. */
  private async jobsOf(
    { host, remoteUrl }: ProjectIssueHost,
    { runId, attempt }: Pick<CiFailure, "runId" | "attempt">,
  ): Promise<FailedJobOnHost[] | string> {
    try {
      return [...(await host.failedJobs(remoteUrl, runId, attempt))];
    } catch (error) {
      return messageOf(error);
    }
  }

  private async logsOf(
    { host, remoteUrl }: ProjectIssueHost,
    jobs: readonly FailedJobOnHost[],
    mask: OutputMask,
  ): Promise<ReadLogs> {
    if (jobs.length === 0) {
      return { log: null, missing: `${host.name} lists no failed job of the run.` };
    }
    const logs: CiJobLog[] = [];
    for (const { id, name } of jobs.slice(0, MOST_JOB_LOGS_READ)) {
      try {
        logs.push({ job: name, log: await host.jobLog(remoteUrl, id) });
      } catch (error) {
        logs.push({ job: name, missing: messageOf(error) });
      }
    }
    if (logs.some((each) => "log" in each)) {
      const jobsNotRead = Math.max(0, jobs.length - MOST_JOB_LOGS_READ);
      return { log: asCiLogFile(logs, mask, jobsNotRead), missing: null };
    }
    const [first] = logs;
    return {
      log: null,
      missing: first && "missing" in first ? mask.mask(first.missing) : null,
    };
  }

  /** Newest first, each with the Task that landed it where known; null when they can't be read. */
  private async commitsSince(
    project: Project,
    { remoteUrl }: ProjectIssueHost,
    commit: string,
    lastPassedCommit: string | null,
    mask: OutputMask,
  ): Promise<readonly CiFailureCommit[] | null> {
    try {
      if (!(await this.commits.has(project, commit))) return null;
      const listed = await this.git.listCommitsNotIn(
        project.path,
        commit,
        lastPassedCommit === null ? [] : [lastPassedCommit],
        lastPassedCommit === null ? COMMITS_LISTED_WITHOUT_A_PASS : MOST_COMMITS_LISTED,
      );
      const landed = new Map(
        (await this.git.refsUnder(project.path, LANDED_REFS)).map((ref) => [
          ref.commit,
          ref.ref.slice(LANDED_REFS.length),
        ]),
      );
      const taskIds = await Promise.all(
        listed.map(
          async (each) =>
            landed.get(each.commit) ?? (await this.taskOfPullRequest(remoteUrl, each.subject)),
        ),
      );
      const titles = await this.tasks.titlesOf([
        ...new Set(taskIds.filter((id) => id !== undefined)),
      ]);
      return listed.map((each, index) => {
        const id = taskIds[index];
        const title = id === undefined ? undefined : titles.get(id);
        return {
          commit: each.commit,
          subject: mask.mask(each.subject),
          task: id === undefined || title === undefined ? undefined : { id, title },
        };
      });
    } catch (error) {
      this.logger.warn(
        `Reading the commits before a failed CI run of ${project.name} failed: ${messageOf(error)}`,
      );
      return null;
    }
  }

  private async taskOfPullRequest(remoteUrl: string, subject: string): Promise<string | undefined> {
    const [, squashed, merged] = PULL_REQUEST_OF_SUBJECT.exec(subject) ?? [];
    const number = Number(squashed ?? merged);
    if (!Number.isSafeInteger(number)) return undefined;
    const pullRequest = await this.pullRequests.find(remoteUrl, number);
    return pullRequest?.state === "merged" ? pullRequest.taskId : undefined;
  }
}

function maskedJobs(jobs: readonly FailedJobOnHost[], mask: OutputMask): readonly FailedCiJob[] {
  return jobs.map(({ name, failedSteps }) => ({
    name: mask.mask(name),
    failedSteps: failedSteps.map((step) => mask.mask(step)),
  }));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
