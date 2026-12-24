import { randomUUID } from "node:crypto";
import { Injectable, Optional } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import {
  addServer,
  changeServer,
  confirmHostKey,
  nameKey,
  removeServer,
  testServer,
  type Server,
  type ServerChange,
  type ServerGiven,
  type ServerPlace,
  type TestedServer,
  type UserMention,
} from "../domain/server.js";
import { appsOnServer, nameTaken, ServerNotFound } from "../domain/server-refused.js";
import { InstalledAppRepository } from "../ports/installed-app-repository.js";
import { ServerConnections } from "../ports/server-connections.js";
import { ServerRepository } from "../ports/server-repository.js";

/** How old a connection test may be before opening the Servers list runs it again (spec §2.18). */
const CONNECTION_TEST_AGE_MS = 5 * 60_000;

export const TEST_INSTANCE_CONNECTS_NOWHERE =
  "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't connect to Servers.";

/** The Servers (spec §2.18, "Server"): the Office-wide list, each one's host key and its connection test. */
@Injectable()
export class Servers {
  /** The connection tests running now, by place, so two readers of the list share one. */
  private readonly testsRunning = new Map<string, Promise<TestedServer>>();

  constructor(
    private readonly repository: ServerRepository,
    private readonly apps: InstalledAppRepository,
    private readonly connections: ServerConnections,
    private readonly events: EventBus,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  /** Every Server, by name. */
  list(): Promise<readonly Server[]> {
    return this.repository.list();
  }

  async get(id: string): Promise<Server> {
    const server = await this.repository.get(id);
    if (server === undefined) throw new ServerNotFound(id);
    return server;
  }

  async add(given: ServerGiven, user: UserMention): Promise<Server> {
    await this.refuseNameTaken(given.name);
    const { server, event } = addServer(randomUUID(), given, await this.tested(given), user);
    await this.repository.add(server);
    await this.events.publish(event);
    return server;
  }

  async change(id: string, given: ServerGiven): Promise<Server> {
    await this.get(id);
    await this.refuseNameTaken(given.name, id);
    const tested = await this.tested(given);
    return this.changed(id, (server) => changeServer(server, given, tested));
  }

  confirmHostKey(id: string, fingerprint: string, user: UserMention): Promise<Server> {
    return this.changed(id, (server) => confirmHostKey(server, fingerprint, user, new Date()));
  }

  /** Test the connection: answers the Server as the test found it. */
  async test(id: string): Promise<Server> {
    const { address, port } = await this.get(id);
    const place = { address, port };
    const tested = await this.tested(place);
    return this.changed(id, (server) => testServer(server, place, tested));
  }

  /** Runs the connection test of every Server whose last one is too old; answers every Server. */
  async testStale(): Promise<readonly Server[]> {
    const oldest = Date.now() - CONNECTION_TEST_AGE_MS;
    const stale = (await this.list()).filter(({ testedAt }) => testedAt.getTime() < oldest);
    await Promise.all(
      stale.map(({ id }) =>
        this.test(id).catch((error: unknown) => {
          // Removed while its test ran: the list answered no longer has it.
          if (!(error instanceof ServerNotFound)) throw error;
        }),
      ),
    );
    return this.list();
  }

  /** Refused while an Installed app is on it, which would be left with nowhere to run. */
  async remove(id: string): Promise<void> {
    const server = await this.get(id);
    const apps = (await this.apps.list()).filter(({ serverId }) => serverId === id);
    if (apps.length > 0) throw appsOnServer(apps.map(({ name }) => name));
    if (await this.repository.remove(id)) await this.events.publish(removeServer(server));
  }

  private async changed(
    id: string,
    change: (server: Server) => ServerChange | undefined,
  ): Promise<Server> {
    const result = await this.repository.update(id, change);
    if (result === undefined) return this.get(id);
    await this.events.publish(result.event);
    return result.server;
  }

  /** Refused before the connection test, so the user doesn't wait for one to hear of a name. */
  private async refuseNameTaken(name: string, ownId?: string): Promise<void> {
    const taken = (await this.list()).some(
      (other) => other.id !== ownId && nameKey(other.name) === nameKey(name),
    );
    if (taken) throw nameTaken(name);
  }

  private tested({ address, port }: ServerPlace): Promise<TestedServer> {
    const key = `${address} ${port}`;
    const running = this.testsRunning.get(key);
    if (running !== undefined) return running;
    const test = this.connect({ address, port }).finally(() => this.testsRunning.delete(key));
    this.testsRunning.set(key, test);
    return test;
  }

  private async connect(place: ServerPlace): Promise<TestedServer> {
    const answer = this.testInstance.on
      ? ({ kind: "unreachable", reason: TEST_INSTANCE_CONNECTS_NOWHERE } as const)
      : await this.connections.hostKeys(place);
    return { answer, testedAt: new Date() };
  }
}
