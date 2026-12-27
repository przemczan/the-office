import { setTimeout as sleep } from "node:timers/promises";
import type { Answered, GuardExchange } from "../../domain/guard-answers.js";
import { fingerprintOf, isChange, OPERATIONS, type Commands } from "../../domain/operations.js";
import type { HostKey, ServerAnswer, ServerPlace } from "../../domain/server.js";
import { SETUP_VERSION } from "../../domain/server-setup.js";
import type { InstalledAppRepository } from "../../ports/installed-app-repository.js";
import {
  ServerConnections,
  type AskOptions,
  type GuardTarget,
} from "../../ports/server-connections.js";

const STATUS_OUTPUT = "active\nVersion: 1.4.2\nHealth: healthy";
const LOGS_OUTPUT = [
  "2026-01-01 10:00:00 Started",
  "2026-01-01 10:00:01 Listening on port 8470",
  "2026-01-01 10:00:02 Signed in with password=not-for-the-page",
].join("\n");
const LOGGED_ERROR = "2026-01-01 10:00:03 ERROR Can't reach the sensor hub";

/** How long a change takes, a line of its output at a time. */
const CHANGE_LINE_MS = 400;
const CHANGE_LINES = ["Stopping it", "Starting it", "Checking it"];

/**
 * The Servers of the end-to-end tests, by how their address starts: "unreachable" never answers,
 * "set-up" has the setup of each app's commands as they are now and Full access's account, and any other has none.
 * A change, or any command, prints a few lines over about a second; one whose command line holds "fail" exits with
 * 1, and one that holds "drop" loses the connection after its first line, until it is followed. A Logs command
 * line that holds "with-an-error" prints an error too.
 */
export class ScriptedServerConnections extends ServerConnections {
  constructor(
    private readonly hostKey: HostKey,
    private readonly apps: InstalledAppRepository,
  ) {
    super();
  }

  hostKeys({ address, port }: ServerPlace): Promise<ServerAnswer> {
    return Promise.resolve(
      isUnreachable(address)
        ? { kind: "unreachable", reason: nothingAnswers(port) }
        : { kind: "answered", hostKeys: [this.hostKey] },
    );
  }

  async ask(
    { address, port, installedAppId, keyOf }: GuardTarget,
    request: string,
    _timeLimitSeconds: number,
    { inputLine = "", signal, onOutput }: AskOptions,
  ): Promise<GuardExchange> {
    if (isUnreachable(address)) return { kind: "unreachable", reason: nothingAnswers(port) };
    if (!address.startsWith("set-up")) return { kind: "not-let-in" };
    if (keyOf === "full-access") {
      if (request === "check") return answered("check", "");
      return change(inputLine, false, signal, onOutput);
    }
    if (request === "check") return answered("check", await this.fingerprints(installedAppId));
    const [word = "", ...rest] = request.split(" ");
    const isFollowing = word === "follow";
    const operation = OPERATIONS.find((each) => each === (isFollowing ? rest[0] : word));
    if (operation !== undefined && isChange(operation)) {
      const line = (await this.commandsOf(installedAppId))[operation]?.line ?? "";
      return change(line, isFollowing, signal, onOutput);
    }
    const output = request.startsWith("logs ") ? await this.logsOf(installedAppId) : STATUS_OUTPUT;
    return answered("started", `${output}\nthe-office-guard ended 0\n`);
  }

  private async fingerprints(installedAppId: string): Promise<string> {
    const commands = await this.commandsOf(installedAppId);
    return OPERATIONS.flatMap((operation) => {
      const command = commands[operation];
      return command === undefined ? [] : [`${operation} ${fingerprintOf(command)}\n`];
    }).join("");
  }

  private async logsOf(installedAppId: string): Promise<string> {
    const { logs } = await this.commandsOf(installedAppId);
    return logs?.line.includes("with-an-error") ? `${LOGS_OUTPUT}\n${LOGGED_ERROR}` : LOGS_OUTPUT;
  }

  private async commandsOf(installedAppId: string): Promise<Commands> {
    return (await this.apps.get(installedAppId))?.commands ?? {};
  }
}

async function change(
  line: string,
  isFollowing: boolean,
  signal: AbortSignal | undefined,
  onOutput: AskOptions["onOutput"],
): Promise<GuardExchange> {
  let output = "";
  for (const printed of CHANGE_LINES) {
    output += `${printed}\n`;
    const soFar = answered("started", output);
    onOutput?.(() => soFar);
    await sleep(CHANGE_LINE_MS);
    if (signal?.aborted || (line.includes("drop") && !isFollowing)) return soFar;
  }
  const exitCode = line.includes("fail") ? 1 : 0;
  return answered("started", `${output}\nthe-office-guard ended ${exitCode}\n`);
}

function isUnreachable(address: string): boolean {
  return address.startsWith("unreachable");
}

function nothingAnswers(port: number): string {
  return `Nothing answers on port ${port}.`;
}

function answered(word: "check" | "started", rest: string): Answered {
  const firstLine = `the-office-guard ${SETUP_VERSION} ${word}`;
  return { kind: "answered", firstLine, rest, cutBytes: 0, timedOut: false };
}
