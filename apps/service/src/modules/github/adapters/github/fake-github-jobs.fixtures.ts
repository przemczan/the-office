import { randomBytes } from "node:crypto";
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import type { ApiAnswer, FakeInstallations } from "./fake-github-installations.fixtures.js";
import type { FakeWorkflowRuns } from "./fake-github-runs.fixtures.js";
import { pageOf } from "./fake-github-workflows.fixtures.js";

/** A step of a job on the fake GitHub, with GitHub's `conclusion`. */
export interface FakeJobStep {
  readonly name: string;
  readonly conclusion: string | null;
}

/** A job of a GitHub Actions run on the fake GitHub, as a test names it. */
export interface FakeJob {
  readonly id: number;
  readonly name: string;
  /** The run's attempt it ran in; 1 unless named. */
  readonly attempt?: number;
  /** GitHub's `conclusion`; `failure` unless named. */
  readonly conclusion?: string | null;
  /** None unless named. */
  readonly steps?: readonly FakeJobStep[];
  /** An ISO timestamp, or null while it hasn't ended. */
  readonly completedAt?: string | null;
  /** Its log's text; GitHub has none (404) unless named. */
  readonly log?: string;
}

/** A request the host of the jobs' logs got. */
export interface JobLogRequest {
  /** The path and query. */
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
}

interface StoredJob {
  readonly repository: string;
  readonly runId: number;
  readonly job: FakeJob;
}

const DEFAULT_COMPLETED_AT = "2026-01-05T09:05:00Z";

/**
 * The jobs of GitHub Actions runs on the fake GitHub (docs.github.com/rest/actions/workflow-jobs):
 * those of a run's attempt, and a job's log, a redirect to a signed URL on `FakeJobLogHost`. Both
 * need the installation's `actions: read` permission, and are 403 without it.
 */
export class FakeJobs {
  private readonly stored: StoredJob[] = [];
  private readonly expired = new Set<number>();

  constructor(
    private readonly installations: FakeInstallations,
    private readonly runs: FakeWorkflowRuns,
    private readonly logHost: FakeJobLogHost,
  ) {}

  /** Adds a job to run `runId` of the repository. */
  addJob(repository: string, runId: number, job: FakeJob): void {
    this.stored.push({ repository: repository.toLowerCase(), runId, job });
  }

  /** GitHub deleting job `id`'s log, as when its retention ends: 410 from then on. */
  expireLog(id: number): void {
    this.expired.add(id);
  }

  /** `GET /repos/{owner}/{repo}/actions/runs/{run_id}/attempts/{attempt_number}/jobs`. */
  list(repository: string, runId: number, attempt: number, request: URL): ApiAnswer {
    const run = this.runs.one(repository, runId);
    if (run.status !== 200) return run;
    if (!this.installations.grants(repository, "actions", "read")) return forbidden();
    const jobs = this.stored.filter(
      (each) =>
        each.repository === repository.toLowerCase() &&
        each.runId === runId &&
        (each.job.attempt ?? 1) === attempt,
    );
    return pageOf(request, jobs, (items) => ({
      total_count: jobs.length,
      jobs: items.map(({ job }) => toJson(runId, attempt, job)),
    }));
  }

  /** `GET /repos/{owner}/{repo}/actions/jobs/{job_id}/logs`. */
  log(repository: string, id: number): ApiAnswer {
    if (!this.installations.reaches(repository)) return notFound();
    if (!this.installations.grants(repository, "actions", "read")) return forbidden();
    if (this.expired.has(id)) return { status: 410, body: { message: "Gone" } };
    const log = this.stored.find(
      (each) => each.repository === repository.toLowerCase() && each.job.id === id,
    )?.job.log;
    if (log === undefined) return notFound();
    return { status: 302, body: {}, headers: { location: this.logHost.signedUrlOf(id, log) } };
  }
}

/**
 * The host GitHub keeps the jobs' logs on, a server on a port, so an origin, of its own. Each log
 * is at a signed URL, as on the real host, where any other request is refused.
 */
export class FakeJobLogHost {
  /** Every request, in order. */
  readonly requests: JobLogRequest[] = [];
  /** The status it refuses every request with, as when a signature ran out; undefined for none. */
  refusesWith: number | undefined;
  private readonly logs = new Map<string, string>();

  private constructor(
    private readonly server: Server,
    /** Its host and port. */
    readonly host: string,
  ) {}

  static async start(): Promise<FakeJobLogHost> {
    const server = createServer();
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
    const logHost = new FakeJobLogHost(server, host);
    server.on("request", (request, response) => logHost.handle(request, response));
    return logHost;
  }

  signedUrlOf(jobId: number, log: string): string {
    const path = `/logs/${jobId}.txt?sig=fake-signature-${randomBytes(8).toString("hex")}`;
    this.logs.set(path, log);
    return `http://${this.host}${path}`;
  }

  /** Closes it, also when a test closed it before to make it unreachable. */
  async close(): Promise<void> {
    if (!this.server.listening) return;
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private handle(request: IncomingMessage, response: ServerResponse): void {
    const url = request.url ?? "/";
    this.requests.push({ url, headers: request.headers });
    const log = this.logs.get(url);
    if (this.refusesWith !== undefined || log === undefined) {
      response.writeHead(this.refusesWith ?? 403).end("Refused");
      return;
    }
    response.writeHead(200, { "content-type": "text/plain" }).end(log);
  }
}

function toJson(runId: number, attempt: number, job: FakeJob): unknown {
  return {
    id: job.id,
    run_id: runId,
    run_attempt: attempt,
    name: job.name,
    status: "completed",
    conclusion: job.conclusion === undefined ? "failure" : job.conclusion,
    completed_at: job.completedAt === undefined ? DEFAULT_COMPLETED_AT : job.completedAt,
    steps: (job.steps ?? []).map((step, index) => ({
      ...step,
      status: "completed",
      number: index + 1,
    })),
  };
}

function forbidden(): ApiAnswer {
  return { status: 403, body: { message: "Resource not accessible by integration" } };
}

function notFound(): ApiAnswer {
  return { status: 404, body: { message: "Not Found" } };
}
