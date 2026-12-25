import {
  ANSWERED,
  failedCall,
  outcomeOfError,
  type CallOutcome,
} from "../../../../platform/external-calls/call-outcome.js";
import { StorageFailure, type StorageFailureKind } from "../../domain/storage-failure.js";

// How an S3-compatible provider's errors are answered through the port (spec §2.17, "The storage
// port"): by the error's name (the S3 error code), else its HTTP status, else the Node network
// error under it, keeping the provider's message with the secret access key hidden.

const KIND_BY_NAME: Readonly<Record<string, StorageFailureKind>> = {
  NoSuchKey: "not-found",
  NotFound: "not-found",
  NoSuchUpload: "not-found",
  // A bucket gone (or never there) leaves the Files space nothing to reach.
  NoSuchBucket: "unreachable",
  PreconditionFailed: "already-there",
  // AWS's answer to two conditional writes on one key at once: the other one won.
  ConditionalRequestConflict: "already-there",
  AccessDenied: "not-allowed",
  Forbidden: "not-allowed",
  InvalidAccessKeyId: "not-allowed",
  SignatureDoesNotMatch: "not-allowed",
  AccountProblem: "not-allowed",
  QuotaExceeded: "full",
  XMinioStorageFull: "full",
  XMinioAdminBucketQuotaExceeded: "full",
  TimeoutError: "unreachable",
  RequestTimeout: "unreachable",
};

const KIND_BY_STATUS: Readonly<Record<number, StorageFailureKind>> = {
  403: "not-allowed",
  404: "not-found",
  412: "already-there",
  507: "full",
};

/** Node's errors for a provider it couldn't reach or lost on the way. */
const UNREACHABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
]);

const HIDDEN = "[hidden]";

/** Where an S3-compatible Files space's bucket is, as its settings name it. */
export interface S3Bucket {
  readonly bucket: string;
  /** The provider's endpoint; left out for AWS S3. */
  readonly endpoint?: string;
  readonly region: string;
}

/**
 * A provider's error as the port's failure, its message without the secret access key; one already
 * a `StorageFailure` as it is. A bucket that isn't there is answered in plain words naming it and
 * where it was looked for (spec §2.17, "Connection check").
 */
export function storageFailureOf(
  error: unknown,
  secretAccessKey: string,
  bucket?: S3Bucket,
): StorageFailure {
  if (error instanceof StorageFailure) return error;
  if (bucket !== undefined && isObject(error) && error.name === "NoSuchBucket") {
    return new StorageFailure("unreachable", missingBucketMessage(bucket));
  }
  const kind = kindOf(error);
  // A Files space is one bucket, or a prefix of one, under one key: a refusal is of that key.
  return new StorageFailure(
    kind,
    hidden(messageOf(error), secretAccessKey),
    kind === "not-allowed",
  );
}

const THROTTLED_NAMES = new Set([
  "SlowDown",
  "Throttling",
  "ThrottlingException",
  "TooManyRequests",
  "TooManyRequestsException",
  "RequestLimitExceeded",
]);

/**
 * How a request that failed counts as a call to the provider: a key or bucket not there, a name
 * taken and a quota used up are answers.
 */
export function outcomeOfS3Error(error: unknown): CallOutcome {
  const status = statusOf(error);
  if (status === undefined) return outcomeOfError(error);
  const name = isObject(error) ? error.name : undefined;
  if (name === "RequestTimeout") return failedCall("timed out");
  if (status === 429 || status >= 500) return failedCall(`HTTP ${status}`);
  if (typeof name === "string" && THROTTLED_NAMES.has(name)) return failedCall("server error");
  // A Files space is one bucket under one key, so a refusal is of that key.
  if (status === 401 || kindOf(error) === "not-allowed") return failedCall("refused sign-in");
  return ANSWERED;
}

function missingBucketMessage({ bucket, endpoint, region }: S3Bucket): string {
  const where = endpoint === undefined ? `AWS S3 in ${region}` : endpoint;
  return `The bucket ${bucket} doesn't exist at ${where}. Create it there first.`;
}

function kindOf(error: unknown): StorageFailureKind {
  if (!isObject(error)) return "refused-by-the-storage";
  const byName = typeof error.name === "string" ? KIND_BY_NAME[error.name] : undefined;
  if (byName) return byName;
  if (networkCodeOf(error) !== undefined) return "unreachable";
  const status = statusOf(error);
  return (status !== undefined && KIND_BY_STATUS[status]) || "refused-by-the-storage";
}

/** The HTTP status the provider answered, when it answered. */
function statusOf(error: unknown): number | undefined {
  if (!isObject(error) || !isObject(error.$metadata)) return undefined;
  const status = error.$metadata.httpStatusCode;
  return typeof status === "number" ? status : undefined;
}

function networkCodeOf(error: Record<string, unknown>): string | undefined {
  for (const candidate of [error, error.cause]) {
    if (isObject(candidate) && typeof candidate.code === "string") {
      if (UNREACHABLE_CODES.has(candidate.code)) return candidate.code;
    }
  }
  return undefined;
}

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // A HEAD answer has no body, so the SDK's message is only the error's name or "UnknownError".
  const status = statusOf(error);
  const message = error.message || error.name;
  return status === undefined || message.includes(String(status))
    ? message
    : `${message} (HTTP ${status})`;
}

function hidden(message: string, secret: string): string {
  return secret === "" ? message : message.replaceAll(secret, HIDDEN);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
