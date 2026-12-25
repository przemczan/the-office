import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rename, writeFile } from "node:fs/promises";
import {
  ABORTED,
  ANSWERED,
  failedCall,
  type CallOutcome,
} from "../../../../platform/external-calls/call-outcome.js";
import type { SayOutcome } from "../../../../platform/external-calls/external-calls.js";
import { runAnswerIn, type Answered, type GuardExchange } from "../../domain/guard-answers.js";
import type { ConnectionOptions, GuardTarget } from "../../ports/server-connections.js";
import type { ServerKeyFiles } from "./server-key-files.js";

/** Connecting to a Server (spec §2.18, "Operation time limits"). */
const CONNECT_TIMEOUT_SECONDS = 10;
/** Past what is kept of an output, so masking still sees whole what the cut would split. */
const OUTPUT_READ_BYTES = 4 * 1024 * 1024;
const ERRORS_READ_BYTES = 16 * 1024;
const NEW_LINE = 0x0a;

/** Every option The Office signs in with: none of the user's ssh settings, that key and host key alone. */
export function sshArguments(
  { account, address, port, hostKey, installedAppId }: GuardTarget,
  files: ServerKeyFiles,
  request: string,
): string[] {
  const options = [
    "BatchMode=yes",
    "CheckHostIP=no",
    "ClearAllForwardings=yes",
    `ConnectTimeout=${CONNECT_TIMEOUT_SECONDS}`,
    "ControlMaster=no",
    "ControlPath=none",
    "GlobalKnownHostsFile=/dev/null",
    // An RSA key signs with SHA-2 too, under names of its own.
    `HostKeyAlgorithms=${hostKey.type === "ssh-rsa" ? "rsa-sha2-512,rsa-sha2-256,ssh-rsa" : hostKey.type}`,
    `HostKeyAlias=${installedAppId}`,
    "IdentitiesOnly=yes",
    "IdentityAgent=none",
    "PreferredAuthentications=publickey",
    "ServerAliveCountMax=3",
    "ServerAliveInterval=10",
    "StrictHostKeyChecking=yes",
    "UpdateHostKeys=no",
    `UserKnownHostsFile="${files.knownHosts}"`,
  ];
  return [
    "-F",
    "none",
    "-T",
    "-a",
    "-x",
    "-i",
    files.privateKey,
    "-p",
    String(port),
    ...options.flatMap((option) => ["-o", option]),
    "-l",
    account,
    "--",
    address,
    request,
  ];
}

/** Runs ssh, told how the call to the Server counts, and answers what it answered. */
export type RunSsh = (
  ssh: (sayOutcome: SayOutcome) => Promise<GuardExchange>,
) => Promise<GuardExchange>;

const unrecorded: RunSsh = (ssh) => ssh(() => undefined);

/**
 * Sends the guard one request over a connection of its own. Its input stays open until the end: the
 * guard ends a Status or Logs once that closes, so ending ssh leaves neither running on the Server.
 */
export async function askGuard(
  ssh: string,
  target: GuardTarget,
  files: ServerKeyFiles,
  request: string,
  timeLimitSeconds: number,
  { inputLine, signal, onOutput }: ConnectionOptions = {},
  runSsh: RunSsh = unrecorded,
): Promise<GuardExchange> {
  await writeKnownHost(target, files);
  return runSsh(
    (sayOutcome) =>
      new Promise((resolve, reject) => {
        const answer = new GuardAnswer();
        let errors = "";
        let timedOut = false;
        const child = spawn(ssh, sshArguments(target, files, request), {
          stdio: ["pipe", "pipe", "pipe"],
        });
        const timeout = setTimeout(
          () => {
            timedOut = true;
            child.kill();
          },
          (CONNECT_TIMEOUT_SECONDS + timeLimitSeconds) * 1000,
        );
        const stop = (): void => {
          child.kill();
        };
        signal?.addEventListener("abort", stop);
        if (signal?.aborted) stop();
        const settle = (): void => {
          clearTimeout(timeout);
          signal?.removeEventListener("abort", stop);
        };
        child.stdin.on("error", () => undefined);
        // Never ended here: the guard takes the input's end for the connection's.
        if (inputLine !== undefined) child.stdin.write(`${inputLine}\n`);
        child.stdout.on("data", (bytes: Buffer) => {
          answer.take(bytes);
          onOutput?.(() => answer.exchange(false));
        });
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (text: string) => {
          errors = (errors + text).slice(-ERRORS_READ_BYTES);
        });
        child.on("error", (error) => {
          settle();
          sayOutcome(failedCall("couldn't start"));
          reject(new Error(`ssh could not run: ${error.message}`, { cause: error }));
        });
        child.on("close", (code) => {
          settle();
          // Ended without a word, but by the Server: something other than the guard answers there.
          const cameThrough = answer.hasBegun || (!timedOut && code !== SSH_FAILED);
          const exchange = cameThrough ? answer.exchange(timedOut) : failureIn(errors, target.port);
          sayOutcome(outcomeOfSsh(exchange, code, timedOut, signal?.aborted === true));
          resolve(exchange);
        });
      }),
  );
}

/**
 * How the call to the Server counts: what the app's own command came to there, its exit code
 * included, is an answer.
 */
function outcomeOfSsh(
  exchange: GuardExchange,
  code: number | null,
  timedOut: boolean,
  aborted: boolean,
): CallOutcome {
  if (timedOut) return failedCall("timed out");
  if (aborted) return ABORTED;
  switch (exchange.kind) {
    case "not-let-in":
      return failedCall("refused sign-in");
    case "host-key-changed":
      return failedCall("other failure");
    case "unreachable":
      return failedCall("unreachable");
    case "answered":
      if (code === null) return failedCall("other failure");
      // ssh's own 255 once the answer began is a lost connection, unless the command ended with it.
      return code === SSH_FAILED && runAnswerIn(exchange).kind !== "ended"
        ? failedCall("unreachable")
        : ANSWERED;
  }
}

/** Moved into place whole: another reading of the app may be connecting by the same file. */
async function writeKnownHost(
  { installedAppId, hostKey: { type, key } }: GuardTarget,
  { knownHosts }: ServerKeyFiles,
): Promise<void> {
  const written = `${knownHosts}.${randomUUID()}`;
  await writeFile(written, `${installedAppId} ${type} ${key}\n`, { mode: 0o600 });
  await rename(written, knownHosts);
}

/** What ssh exits with for a failure of its own. */
const SSH_FAILED = 255;

/** What the Server printed: its first line apart, and the newest part of the rest. */
export class GuardAnswer {
  private firstLine: Buffer = Buffer.alloc(0);
  private firstLineEnded = false;
  private readonly parts: Buffer[] = [];
  private partsBytes = 0;
  private droppedBytes = 0;

  get hasBegun(): boolean {
    return this.firstLine.length > 0 || this.firstLineEnded;
  }

  take(bytes: Buffer): void {
    if (this.firstLineEnded) return this.takeRest(bytes);
    const lineEnd = bytes.indexOf(NEW_LINE);
    const ofFirstLine = lineEnd === -1 ? bytes : bytes.subarray(0, lineEnd);
    this.firstLine = Buffer.concat([this.firstLine, ofFirstLine]).subarray(0, ERRORS_READ_BYTES);
    if (lineEnd === -1) return;
    this.firstLineEnded = true;
    this.takeRest(bytes.subarray(lineEnd + 1));
  }

  exchange(timedOut: boolean): Answered {
    const read = Buffer.concat(this.parts);
    const excess = Math.max(0, read.length - OUTPUT_READ_BYTES);
    return {
      kind: "answered",
      firstLine: this.firstLine.toString().trimEnd(),
      rest: read.subarray(excess).toString(),
      cutBytes: this.droppedBytes + excess,
      timedOut,
    };
  }

  private takeRest(bytes: Buffer): void {
    if (bytes.length === 0) return;
    this.parts.push(bytes);
    this.partsBytes += bytes.length;
    let oldest = this.parts[0];
    while (oldest && this.partsBytes - oldest.length >= OUTPUT_READ_BYTES) {
      this.parts.shift();
      this.partsBytes -= oldest.length;
      this.droppedBytes += oldest.length;
      oldest = this.parts[0];
    }
  }
}

/** Why ssh itself failed, from its own words. */
export function failureIn(errors: string, port: number): GuardExchange {
  if (/host key verification failed|identification has changed|no matching host key/i.test(errors))
    return { kind: "host-key-changed" };
  if (/permission denied|too many authentication failures/i.test(errors))
    return { kind: "not-let-in" };
  return {
    kind: "unreachable",
    reason: `The connection on port ${port} failed. Test the connection to see why.`,
  };
}
