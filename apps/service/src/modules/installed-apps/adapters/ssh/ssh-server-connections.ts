import { execFile } from "node:child_process";
import { lookup } from "node:dns/promises";
import { connect } from "node:net";
import { Injectable } from "@nestjs/common";
import { failedCall, outcomeOfProgram } from "../../../../platform/external-calls/call-outcome.js";
import {
  ExternalCalls,
  type ExternalCall,
  type SayOutcome,
} from "../../../../platform/external-calls/external-calls.js";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { currentOperatingSystem } from "../../../../platform/os/current-operating-system.js";
import { hostKeyOf } from "../../../office-identity/index.domain.js";
import type { GuardExchange } from "../../domain/guard-answers.js";
import type { HostKey, ServerAnswer, ServerPlace } from "../../domain/server.js";
import {
  ServerConnections,
  type AskOptions,
  type GuardQuestion,
  type GuardTarget,
} from "../../ports/server-connections.js";
import { askGuard } from "./guard-connection.js";
import { serverKeyFiles } from "./server-key-files.js";

/** Connecting to a Server (spec §2.18, "Operation time limits"). */
const CONNECT_TIMEOUT_MS = 10_000;

/** The algorithms asked for, the one shown to the user first. */
const HOST_KEY_ALGORITHMS = ["ssh-ed25519", "ecdsa-sha2-nistp256", "ssh-rsa"];
const KEYSCAN_TYPES = "ed25519,ecdsa,rsa";

/** An ssh server may write lines of its own before it names itself (RFC 4253 §4.2). */
const SSH_IDENTIFICATION = /^SSH-/m;
const GREETING_LIMIT = 8 * 1024;

/** A step of the connection test that failed, in the user's words. */
class StepFailed extends Error {}

/**
 * Reaches Servers with node's own sockets and OpenSSH's `ssh-keyscan`, step by step, so a failure
 * says which step it was. It reads none of the user's ssh settings, and signs in only to ask an
 * Installed app's guard, with that app's own key.
 */
@Injectable()
export class SshServerConnections extends ServerConnections {
  private readonly keyscan = currentOperatingSystem().sshPrograms.keyscan;
  private readonly ssh = currentOperatingSystem().sshPrograms.ssh;

  constructor(
    private readonly officeData: OfficeDataDirectory,
    private readonly externalCalls: ExternalCalls,
  ) {
    super();
  }

  ask(
    target: GuardTarget,
    request: string,
    timeLimitSeconds: number,
    { question, ...options }: AskOptions,
  ): Promise<GuardExchange> {
    const files = serverKeyFiles(this.officeData, target.installedAppId, target.keyOf);
    const call = recordedCall(question, target.projectId);
    return askGuard(
      this.ssh,
      target,
      files,
      request,
      timeLimitSeconds,
      options,
      call && ((ssh) => this.externalCalls.run(call, ssh)),
    );
  }

  hostKeys(place: ServerPlace): Promise<ServerAnswer> {
    return this.externalCalls.run(
      { service: "ssh", operation: "read host keys" },
      async (sayOutcome) => {
        const answer = await this.hostKeysOf(place, sayOutcome);
        if (answer.kind === "unreachable") sayOutcome(failedCall("unreachable"));
        return answer;
      },
    );
  }

  private async hostKeysOf(
    { address, port }: ServerPlace,
    sayOutcome: SayOutcome,
  ): Promise<ServerAnswer> {
    try {
      const ipAddresses = await addressesOf(address);
      const ipAddress = await answeringAsSsh(address, ipAddresses, port);
      // The address that just answered, so the keys read are that machine's.
      const [first, ...others] = await this.keysOf(ipAddress, port, sayOutcome);
      if (first === undefined) {
        throw new StepFailed("It answered as an ssh server, but gave no host key.");
      }
      return { kind: "answered", hostKeys: [first, ...others] };
    } catch (error) {
      if (error instanceof StepFailed) return { kind: "unreachable", reason: error.message };
      throw error;
    }
  }

  private keysOf(ipAddress: string, port: number, sayOutcome: SayOutcome): Promise<HostKey[]> {
    const timeoutSeconds = CONNECT_TIMEOUT_MS / 1000;
    const options = ["-T", String(timeoutSeconds), "-t", KEYSCAN_TYPES, "-p", String(port)];
    return new Promise((resolve, reject) => {
      execFile(
        this.keyscan,
        [...options, "--", ipAddress],
        { timeout: 2 * CONNECT_TIMEOUT_MS },
        (error, stdout) => {
          // It exits with a code when the host gave no key, which the empty list says; a missing
          // program is The Office's own trouble, not the Server's.
          if (error && typeof error.code === "string") {
            sayOutcome(outcomeOfProgram(error));
            reject(new Error(`ssh-keyscan could not run: ${error.message}`, { cause: error }));
          } else {
            resolve(hostKeysIn(stdout));
          }
        },
      );
    });
  }
}

/**
 * The recorded call a question is; undefined for what runs a change or any command, which is work
 * on the Server and not a call to it.
 */
function recordedCall(question: GuardQuestion, projectId: string): ExternalCall | undefined {
  switch (question) {
    case "check":
      return { service: "ssh", operation: "check connection", project: { projectId } };
    case "status":
      return { service: "ssh", operation: "read status", project: { projectId } };
    case "logs":
      return { service: "ssh", operation: "read logs", project: { projectId } };
    case "change":
    case "any-command":
      return undefined;
  }
}

/** The keys in ssh-keyscan's output, a `<host> <type> <key>` line each, the best algorithm first. */
export function hostKeysIn(output: string): HostKey[] {
  return output
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("#"))
    .map((line) => hostKeyOf(line.trim().split(/\s+/).slice(1).join(" ")))
    .filter((key): key is HostKey => key !== undefined)
    .toSorted((one, other) => rankOf(one) - rankOf(other));
}

function rankOf({ type }: HostKey): number {
  const rank = HOST_KEY_ALGORITHMS.indexOf(type);
  return rank === -1 ? HOST_KEY_ALGORITHMS.length : rank;
}

async function addressesOf(address: string): Promise<string[]> {
  const noAnswer = new StepFailed(
    `The address of ${address} couldn't be looked up: no name server answered.`,
  );
  try {
    const found = await withinTimeout(lookup(address, { all: true }), noAnswer);
    return found.map(({ address: ipAddress }) => ipAddress);
  } catch (error) {
    if (error instanceof StepFailed) throw error;
    if (codeOf(error) === "EAI_AGAIN") throw noAnswer;
    throw new StepFailed(`${address} has no address: the name isn't known here.`);
  }
}

/** The first of a Server's addresses that answers as an ssh server. */
async function answeringAsSsh(
  address: string,
  ipAddresses: readonly string[],
  port: number,
): Promise<string> {
  const greetings = await Promise.all(
    ipAddresses.map(async (ipAddress) => ({
      ipAddress,
      greeting: await greetingOf(ipAddress, port),
    })),
  );
  const ssh = greetings.find(({ greeting }) => greeting === "ssh");
  if (ssh !== undefined) return ssh.ipAddress;
  if (greetings.some(({ greeting }) => greeting === "not-ssh")) {
    throw new StepFailed("It answered, but not as an ssh server.");
  }
  const nameFound = ipAddresses.includes(address)
    ? ""
    : ` The name was found (${ipAddresses.join(", ")}).`;
  throw new StepFailed(
    `Nothing answers on port ${port}.${nameFound} Is the machine on, and is ssh running?`,
  );
}

/** Connects and reads what is said first; an ssh server names itself without being asked. */
function greetingOf(ipAddress: string, port: number): Promise<"ssh" | "not-ssh" | "nothing"> {
  return new Promise((resolve) => {
    let connected = false;
    let greeting = "";
    const socket = connect({ host: ipAddress, port });
    const end = (found: "ssh" | "not-ssh" | "nothing"): void => {
      clearTimeout(timeout);
      socket.destroy();
      resolve(found);
    };
    const endUnnamed = (): void => end(connected ? "not-ssh" : "nothing");
    const timeout = setTimeout(endUnnamed, CONNECT_TIMEOUT_MS);
    socket.setEncoding("latin1");
    socket.on("connect", () => (connected = true));
    socket.on("data", (text: string) => {
      greeting += text;
      if (SSH_IDENTIFICATION.test(greeting)) end("ssh");
      else if (greeting.length > GREETING_LIMIT) end("not-ssh");
    });
    socket.on("error", endUnnamed);
    socket.on("close", endUnnamed);
  });
}

async function withinTimeout<Result>(promise: Promise<Result>, late: Error): Promise<Result> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(late), CONNECT_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function codeOf(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}
