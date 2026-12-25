import { outcomeOfError, outcomeOfHttp } from "../../../../platform/external-calls/call-outcome.js";
import type { SayOutcome } from "../../../../platform/external-calls/external-calls.js";
import { GitHubApiFailure, GitHubUnreachable } from "../../ports/github-api.js";

/** How much of a job's log is downloaded, and how much of its end is kept in memory. */
export interface JobLogLimits {
  readonly downloadedBytes: number;
  readonly keptBytes: number;
}

const MEGABYTE = 1024 * 1024;

const JOB_LOG_LIMITS: JobLogLimits = {
  downloadedBytes: 50 * MEGABYTE,
  keptBytes: 4 * MEGABYTE,
};

/** A download not finished by then is given up. */
const DOWNLOAD_TIMEOUT_MS = 30_000;

const LINE_FEED = 0x0a;

/** What the user reads for a log GitHub deleted, as it does once its retention ends. */
export const JOB_LOG_GONE = "GitHub no longer has the job's log.";

/**
 * The log `answer`, GitHub's answer at `apiUrl`, holds or redirects to. It is given no token, so
 * none can reach the redirect's host, and its failures never name the redirect's URL, whose query
 * is signed and opens the log to anyone. `sayOutcome` hears how the download went; a status
 * GitHub's own answer had is the caller's to say.
 */
export async function downloadedJobLog(
  answer: Response,
  apiUrl: URL,
  sayOutcome: SayOutcome,
  limits: JobLogLimits = JOB_LOG_LIMITS,
): Promise<string> {
  if (answer.status === 200) return logTextOf(answer, limits, apiUrl.host, sayOutcome);
  await answer.body?.cancel();
  const logUrl = logUrlOf(answer, apiUrl);
  const response = await fetch(logUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  }).catch((error: unknown) => failedDownload(error, logUrl.host, sayOutcome));
  sayOutcome(outcomeOfHttp(response));
  if (response.status === 200) return logTextOf(response, limits, logUrl.host, sayOutcome);
  await response.body?.cancel();
  throw new GitHubApiFailure(
    response.status === 404 || response.status === 410
      ? JOB_LOG_GONE
      : `The job's log couldn't be downloaded: ${logUrl.host}, where GitHub keeps it, refused it (HTTP ${response.status}).`,
  );
}

/** Where GitHub redirected to: https, or http only where the API itself is, as a test's is. */
function logUrlOf(answer: Response, apiUrl: URL): URL {
  const location = answer.headers.get("location") ?? "";
  const logUrl = URL.canParse(location, apiUrl.href) ? new URL(location, apiUrl) : undefined;
  const isAllowed =
    location !== "" &&
    (logUrl?.protocol === "https:" ||
      (logUrl?.protocol === "http:" && apiUrl.protocol === "http:"));
  if (logUrl === undefined || !isAllowed) {
    throw new GitHubApiFailure(
      `GitHub didn't say where the job's log can be downloaded safely (HTTP ${answer.status}).`,
    );
  }
  return logUrl;
}

async function logTextOf(
  response: Response,
  limits: JobLogLimits,
  host: string,
  sayOutcome: SayOutcome,
): Promise<string> {
  try {
    return await endOfLog(response.body ?? [], limits);
  } catch (error) {
    return failedDownload(error, host, sayOutcome);
  }
}

/**
 * The end of a log streamed in chunks, whole lines alone: a line cut by either limit is dropped,
 * since half a secret in it would no longer match the mask applied later.
 */
export async function endOfLog(
  chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
  { downloadedBytes, keptBytes }: JobLogLimits,
): Promise<string> {
  const kept: Uint8Array[] = [];
  let received = 0;
  let held = 0;
  let endIsCut = false;
  for await (const chunk of chunks) {
    const taken = chunk.subarray(0, downloadedBytes - received);
    kept.push(taken);
    received += taken.length;
    held += taken.length;
    while (kept[0] !== undefined && held - kept[0].length >= keptBytes) {
      held -= kept[0].length;
      kept.shift();
    }
    if (taken.length < chunk.length) {
      endIsCut = true;
      break;
    }
  }
  const end = Buffer.concat(kept).subarray(-keptBytes);
  const startIsCut = received > end.length;
  return new TextDecoder().decode(wholeLinesOf(end, startIsCut, endIsCut));
}

function wholeLinesOf(bytes: Buffer, startIsCut: boolean, endIsCut: boolean): Buffer {
  const firstLineEnd = bytes.indexOf(LINE_FEED);
  if (startIsCut && firstLineEnd === -1) return Buffer.alloc(0);
  const start = startIsCut ? firstLineEnd + 1 : 0;
  const end = endIsCut ? bytes.lastIndexOf(LINE_FEED) + 1 : bytes.length;
  return bytes.subarray(start, end);
}

/** The failure in words of our own: fetch's may quote the signed URL. */
function failedDownload(error: unknown, host: string, sayOutcome: SayOutcome): never {
  sayOutcome(outcomeOfError(error));
  throw new GitHubUnreachable(
    `The job's log couldn't be downloaded from ${host}${reasonOf(error)}.`,
  );
}

function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return "";
  if (error.name === "TimeoutError") return ": it took too long";
  const code = error.cause instanceof Error && "code" in error.cause ? error.cause.code : undefined;
  return typeof code === "string" ? ` (${code})` : "";
}
