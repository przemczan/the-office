import type { GuardExchange } from "../../domain/guard-answers.js";
import { fingerprintOf, OPERATIONS } from "../../domain/operations.js";
import type { HostKey, ServerAnswer, ServerPlace } from "../../domain/server.js";
import { SETUP_VERSION } from "../../domain/server-setup.js";
import type { InstalledAppRepository } from "../../ports/installed-app-repository.js";
import { ServerConnections, type GuardTarget } from "../../ports/server-connections.js";

const STATUS_OUTPUT = "active\nVersion: 1.4.2\nHealth: healthy";
const LOGS_OUTPUT = [
  "2026-01-01 10:00:00 Started",
  "2026-01-01 10:00:01 Listening on port 8470",
  "2026-01-01 10:00:02 Signed in with password=not-for-the-page",
].join("\n");

/**
 * The Servers of the end-to-end tests, by how their address starts: "unreachable" never answers,
 * "set-up" has the setup of each app's commands as they are now, and any other has none.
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
    { address, port, installedAppId }: GuardTarget,
    request: string,
  ): Promise<GuardExchange> {
    if (isUnreachable(address)) return { kind: "unreachable", reason: nothingAnswers(port) };
    if (!address.startsWith("set-up")) return { kind: "not-let-in" };
    if (request === "check") return answered("check", await this.fingerprints(installedAppId));
    const output = request.startsWith("logs ") ? LOGS_OUTPUT : STATUS_OUTPUT;
    return answered("started", `${output}\nthe-office-guard ended 0\n`);
  }

  private async fingerprints(installedAppId: string): Promise<string> {
    const commands = (await this.apps.get(installedAppId))?.commands ?? {};
    return OPERATIONS.flatMap((operation) => {
      const command = commands[operation];
      return command === undefined ? [] : [`${operation} ${fingerprintOf(command)}\n`];
    }).join("");
  }
}

function isUnreachable(address: string): boolean {
  return address.startsWith("unreachable");
}

function nothingAnswers(port: number): string {
  return `Nothing answers on port ${port}.`;
}

function answered(word: "check" | "started", rest: string): GuardExchange {
  const firstLine = `the-office-guard ${SETUP_VERSION} ${word}`;
  return { kind: "answered", firstLine, rest, cutBytes: 0, timedOut: false };
}
