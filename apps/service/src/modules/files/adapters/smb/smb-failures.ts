import { SmbError, SmbProtocolError } from "@clinth/smb3-client";
import {
  ANSWERED,
  failedCall,
  outcomeOfError,
  type CallOutcome,
} from "../../../../platform/external-calls/call-outcome.js";
import { StorageFailure, type StorageFailureKind } from "../../domain/storage-failure.js";

// How an SMB server's answers are answered through the port (spec §2.17, "The storage port"): by
// the answer's NT status, else as a connection lost or never made, keeping the server's message
// with the password hidden.

/** NT statuses by the port's kind (MS-ERREF §2.3.1). */
const KIND_BY_STATUS: ReadonlyMap<number, StorageFailureKind> = new Map([
  [0xc0000022, "not-allowed"], // STATUS_ACCESS_DENIED
  [0xc0000061, "not-allowed"], // STATUS_PRIVILEGE_NOT_HELD
  [0xc000006d, "not-allowed"], // STATUS_LOGON_FAILURE
  [0xc000006e, "not-allowed"], // STATUS_ACCOUNT_RESTRICTION
  [0xc0000071, "not-allowed"], // STATUS_PASSWORD_EXPIRED
  [0xc0000072, "not-allowed"], // STATUS_ACCOUNT_DISABLED
  [0xc0000193, "not-allowed"], // STATUS_ACCOUNT_EXPIRED
  [0xc0000234, "not-allowed"], // STATUS_ACCOUNT_LOCKED_OUT
  [0xc0000043, "not-allowed"], // STATUS_SHARING_VIOLATION
  [0xc0000054, "not-allowed"], // STATUS_FILE_LOCK_CONFLICT
  [0xc0000055, "not-allowed"], // STATUS_LOCK_NOT_GRANTED
  [0xc000007f, "full"], // STATUS_DISK_FULL
  [0xc0000044, "full"], // STATUS_QUOTA_EXCEEDED
  [0xc000000f, "not-found"], // STATUS_NO_SUCH_FILE
  [0xc0000034, "not-found"], // STATUS_OBJECT_NAME_NOT_FOUND
  [0xc000003a, "not-found"], // STATUS_OBJECT_PATH_NOT_FOUND
  [0xc0000225, "not-found"], // STATUS_NOT_FOUND
  [0xc0000103, "not-found"], // STATUS_NOT_A_DIRECTORY, a path through a file
  [0xc00000cc, "not-found"], // STATUS_BAD_NETWORK_NAME, a share that isn't there
  [0xc0000035, "already-there"], // STATUS_OBJECT_NAME_COLLISION
  // The session or the share went away under the call: the next call connects again.
  [0xc00000c9, "unreachable"], // STATUS_NETWORK_NAME_DELETED
  [0xc0000203, "unreachable"], // STATUS_USER_SESSION_DELETED
  [0xc000035c, "unreachable"], // STATUS_NETWORK_SESSION_EXPIRED
]);

/** Node's errors for a server it couldn't reach or lost on the way. */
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

/**
 * A server's answer as the port's failure, its message without the password; one already a
 * `StorageFailure` as it is. `whileConnecting` marks an error of the connection's set-up, where
 * anything but refused credentials or a refused dialect leaves the server unreached.
 */
export function storageFailureOf(
  error: unknown,
  password: string,
  whileConnecting = false,
): StorageFailure {
  if (error instanceof StorageFailure) return error;
  const kind = kindOf(error, whileConnecting);
  return new StorageFailure(
    kind,
    hidden(messageOf(error), password),
    kind === "not-allowed" && (whileConnecting || isSignInRefusal(error)),
  );
}

/** Where an SMB Files space's root is, as its settings name it: never who signs in. */
export interface SmbRoot {
  readonly server: string;
  readonly share: string;
  /** The root folder's names in the share; none for the share's root. */
  readonly rootNames: readonly string[];
}

const STATUS_BAD_NETWORK_NAME = 0xc00000cc;

/**
 * A call on the root itself that failed because the share or the root folder isn't there, in
 * plain words naming them from the settings alone (spec §2.17, "Connection check"); undefined for
 * any other failure.
 */
export function missingRootFailureOf(error: unknown, root: SmbRoot): StorageFailure | undefined {
  if (!(error instanceof SmbError)) return undefined;
  if (error.status === STATUS_BAD_NETWORK_NAME) {
    return new StorageFailure(
      "not-found",
      `The share ${root.share} doesn't exist on ${root.server}. Check its name.`,
    );
  }
  if (KIND_BY_STATUS.get(error.status) !== "not-found" || root.rootNames.length === 0) {
    return undefined;
  }
  return new StorageFailure(
    "not-found",
    `The root folder ${root.rootNames.join("/")} doesn't exist on the share \\\\${root.server}\\${root.share}. Create it there first.`,
  );
}

/**
 * The statuses that refuse the account itself, as against one file's access or lock; while
 * connecting, any not allowed answer refuses the sign-in or the share.
 */
const SIGN_IN_REFUSALS: ReadonlySet<number> = new Set([
  0xc000006d, // STATUS_LOGON_FAILURE
  0xc000006e, // STATUS_ACCOUNT_RESTRICTION
  0xc0000071, // STATUS_PASSWORD_EXPIRED
  0xc0000072, // STATUS_ACCOUNT_DISABLED
  0xc0000193, // STATUS_ACCOUNT_EXPIRED
  0xc0000234, // STATUS_ACCOUNT_LOCKED_OUT
]);

function isSignInRefusal(error: unknown): boolean {
  return error instanceof SmbError && SIGN_IN_REFUSALS.has(error.status);
}

const STATUS_IO_TIMEOUT = 0xc00000b5;

/** The statuses that say the server itself failed or is overloaded. */
const SERVER_FAILURES: ReadonlySet<number> = new Set([
  0xc0000001, // STATUS_UNSUCCESSFUL
  0xc000009a, // STATUS_INSUFFICIENT_RESOURCES
  0xc00000ce, // STATUS_TOO_MANY_SESSIONS
  0xc00000d0, // STATUS_REQUEST_NOT_ACCEPTED
  0xc00000e5, // STATUS_INTERNAL_ERROR
  0xc00000e9, // STATUS_UNEXPECTED_IO_ERROR
  0xc0000185, // STATUS_IO_DEVICE_ERROR
  0xc0000205, // STATUS_INSUFF_SERVER_RESOURCES
]);

/**
 * How a call that failed counts as a call to the server: a file not there, a name taken and one
 * file's access or lock are answers, and so is a refusal of the adapter's own.
 */
export function outcomeOfSmbError(error: unknown, whileConnecting = false): CallOutcome {
  if (error instanceof StorageFailure) return ANSWERED;
  if (!(error instanceof SmbError)) {
    const outcome = outcomeOfError(error);
    // The library's connect timeout and hang-ups carry no code.
    const isUntold = outcome.kind === "failed" && outcome.reason === "other failure";
    return whileConnecting && isUntold ? failedCall("unreachable") : outcome;
  }
  const kind = kindOf(error, whileConnecting);
  if (isSignInRefusal(error) || (whileConnecting && kind === "not-allowed")) {
    return failedCall("refused sign-in");
  }
  if (kind === "unreachable") return failedCall("unreachable");
  if (error.status === STATUS_IO_TIMEOUT) return failedCall("timed out");
  if (SERVER_FAILURES.has(error.status)) return failedCall("server error");
  // With no status of the server's, the library itself gave up, such as on a share's encryption.
  return whileConnecting || error.status === 0 ? failedCall("other failure") : ANSWERED;
}

function kindOf(error: unknown, whileConnecting: boolean): StorageFailureKind {
  if (error instanceof SmbError) {
    const byStatus = KIND_BY_STATUS.get(error.status);
    if (byStatus) return byStatus;
    // The library answers a connection closed, cut or timed out with a protocol error and no status
    // of the server's; its other errors with no status are refusals, such as a share needing
    // encryption the session can't give.
    if (error instanceof SmbProtocolError && error.status === 0) return "unreachable";
    return "refused-by-the-storage";
  }
  if (networkCodeOf(error) !== undefined || whileConnecting) return "unreachable";
  return "refused-by-the-storage";
}

function networkCodeOf(error: unknown): string | undefined {
  if (!isObject(error)) return undefined;
  for (const candidate of [error, error["cause"]]) {
    if (isObject(candidate) && typeof candidate["code"] === "string") {
      if (UNREACHABLE_CODES.has(candidate["code"])) return candidate["code"];
    }
  }
  return undefined;
}

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const message = error.message || error.name;
  if (!(error instanceof SmbError) || error.status === 0) return message;
  return message.includes(error.statusName) ? message : `${message} (${error.statusName})`;
}

function hidden(message: string, password: string): string {
  return password === "" ? message : message.replaceAll(password, HIDDEN);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
