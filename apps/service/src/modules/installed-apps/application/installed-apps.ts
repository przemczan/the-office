import { randomInt, randomUUID } from "node:crypto";
import { Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { pageOf, type Page, type PageRequest } from "../../../platform/paging/page.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { refusedCall, type RefusedCall } from "../domain/agent-calls.js";
import { fullAccessStateOf } from "../domain/full-access.js";
import { InstalledAppChanged } from "../domain/installed-app-events.js";
import {
  appNameTaken,
  InstalledAppNotFound,
  ProjectNotFound,
} from "../domain/installed-app-refused.js";
import {
  addInstalledApp,
  addTextToHide,
  changeCommands,
  changeNotes,
  changePermissions,
  removalEntries,
  removeTextToHide,
  renameOrMark,
  replaceKey,
  type ChangeMade,
  type CommandChanges,
  type InstalledApp,
  type InstalledAppChange,
  type InstalledAppMark,
  type RemovedInstalledApp,
} from "../domain/installed-app.js";
import { DID_NOT_FINISH } from "../domain/look.js";
import type { LookOperation } from "../domain/operations.js";
import { lineWithSecret } from "../domain/output-masking.js";
import type { Permissions } from "../domain/permissions.js";
import {
  LOOKS_KEPT_MS,
  OUTPUT_KEPT_MS,
  type ListedEntry,
  type NewestReading,
  type OperationEntry,
  type RecordAuthor,
  type RecordShows,
} from "../domain/record.js";
import { endOnRemoval } from "../domain/running-change.js";
import { nameKey, type HostKey, type Server, type UserMention } from "../domain/server.js";
import { accountFor } from "../domain/server-setup.js";
import { readStatus, type StatusFields, type StatusReading } from "../domain/status-reading.js";
import { InstalledAppProjects } from "../ports/installed-app-projects.js";
import { InstalledAppRepository } from "../ports/installed-app-repository.js";
import { ServerKeys } from "../ports/server-keys.js";
import { Servers } from "./servers.js";

/** The daily job's name in the schedule. */
const FORGET_OLD_ENTRIES = "installed-app-records";

const SUFFIX_CHARACTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const SUFFIX_LENGTH = 4;

/** An Installed app with the Server it is on. */
export interface AppOnServer {
  readonly app: InstalledApp;
  readonly server: Server;
}

/** An app whose Agents reach every other app on its Server. */
export interface FullAccessNeighbour {
  readonly id: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly name: string;
}

/** Notes held once: this line, counted from 1, looks like a secret. */
export interface NotesHeld {
  readonly secretOnLine: number;
}

/** The Installed apps (spec §2.18, "Installed app"): their settings and their records. */
@Injectable()
export class InstalledApps implements OnApplicationBootstrap {
  /** By app: its key's file and the public half kept with it change together. */
  private readonly keyLocks = new KeyedLocks();

  constructor(
    private readonly repository: InstalledAppRepository,
    private readonly servers: Servers,
    private readonly keys: ServerKeys,
    private readonly projects: InstalledAppProjects,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule.daily(FORGET_OLD_ENTRIES, () => {
      const now = this.schedule.now().getTime();
      return this.repository.forgetOld({
        looks: new Date(now - LOOKS_KEPT_MS),
        outputs: new Date(now - OUTPUT_KEPT_MS),
      });
    });
  }

  /** The apps of a Project, or of every Project, in the order added. */
  async list(projectId?: string): Promise<readonly AppOnServer[]> {
    const [apps, servers] = await Promise.all([
      this.repository.list(projectId),
      this.servers.list(),
    ]);
    const serverById = new Map(servers.map((server) => [server.id, server]));
    return apps.flatMap((app) => {
      // Gone when it was removed between the two reads.
      const server = serverById.get(app.serverId);
      return server === undefined ? [] : [{ app, server }];
    });
  }

  /** Every Project's apps, each with its Project's name, for the Servers list. */
  async listEverywhere(): Promise<readonly (AppOnServer & { readonly projectName: string })[]> {
    const found = await this.list();
    const projectIds = [...new Set(found.map(({ app }) => app.projectId))];
    const nameById = new Map(
      await Promise.all(
        projectIds.map(async (id) => [id, await this.projects.nameOf(id)] as const),
      ),
    );
    return found.flatMap((each) => {
      const projectName = nameById.get(each.app.projectId);
      return projectName === undefined ? [] : [{ ...each, projectName }];
    });
  }

  /** Tells of an app which others on its Server have Full access, on in both places. */
  async reachedWithFullAccessBy(): Promise<(app: InstalledApp) => readonly FullAccessNeighbour[]> {
    const on = (await this.repository.list()).filter((app) => fullAccessStateOf(app) === "on");
    const named = await Promise.all(
      on.map(async ({ id, projectId, serverId, name }) => {
        const projectName = (await this.projects.nameOf(projectId)) ?? projectId;
        return { serverId, neighbour: { id, projectId, projectName, name } };
      }),
    );
    return (app) =>
      named
        .filter(({ serverId, neighbour }) => serverId === app.serverId && neighbour.id !== app.id)
        .map(({ neighbour }) => neighbour);
  }

  removed(projectId: string): Promise<readonly RemovedInstalledApp[]> {
    return this.repository.removed(projectId);
  }

  async get(id: string): Promise<AppOnServer> {
    const app = await this.repository.get(id);
    if (app === undefined) throw new InstalledAppNotFound(id);
    return this.onServer(app);
  }

  async add(
    projectId: string,
    given: { readonly serverId: string; readonly name: string; readonly mark: InstalledAppMark },
    user: UserMention,
  ): Promise<AppOnServer> {
    if ((await this.projects.nameOf(projectId)) === undefined) {
      throw new ProjectNotFound(projectId);
    }
    const server = await this.servers.get(given.serverId);
    // Refused before a key is made; the unique index tells of two at once.
    await this.refuseNameTaken(projectId, given.name);
    const id = randomUUID();
    const publicKey = await this.keys.make(id);
    const { name, mark } = given;
    const account = accountFor(name, accountSuffix());
    const added = addInstalledApp(
      { id, projectId, name, mark, account, publicKey },
      server,
      this.madeBy(user),
    );
    try {
      await this.repository.add(added);
    } catch (error) {
      await this.keys.remove(id);
      throw error;
    }
    await this.publishChanged(added.app);
    return { app: added.app, server };
  }

  async change(
    id: string,
    given: Pick<InstalledApp, "name" | "mark">,
    user: UserMention,
  ): Promise<AppOnServer> {
    const { app } = await this.get(id);
    await this.refuseNameTaken(app.projectId, given.name, id);
    return this.changed(id, (held) => renameOrMark(held, given, this.madeBy(user)));
  }

  /** Deletes its key, so The Office can't sign in as it again, and keeps its record. */
  remove(id: string, user: UserMention): Promise<void> {
    return this.keyLocks.run(id, () => this.removeWithKey(id, user));
  }

  private async removeWithKey(id: string, user: UserMention): Promise<void> {
    const { app, server } = await this.get(id);
    const made = this.madeBy(user);
    const removed = await this.repository.remove(id, {
      serverName: server.name,
      removedAt: made.at,
      removedBy: user,
      entriesOf: (held) => [
        ...endOnRemoval(held, made.at),
        ...removalEntries(held, server.name, made),
      ],
    });
    await this.keys.remove(id);
    if (!removed) return;
    await this.publishChanged(app);
    if (app.fullAccess !== null) await this.tellReachedBy(app);
  }

  /** Sets, changes or clears commands all at once; `proposedBy` names whose Proposal it was. */
  async changeCommands(
    id: string,
    changes: CommandChanges,
    statusFields: StatusFields | undefined,
    user: UserMention,
    proposedBy: string | null = null,
  ): Promise<AppOnServer> {
    const readAgain = statusFields && (await this.lastStatusReader(id));
    return this.changed(id, (app) =>
      changeCommands(app, changes, statusFields, readAgain, this.madeBy(user), proposedBy),
    );
  }

  /** What the Status fields would read from the last status; undefined while none is kept. */
  async tryStatusFields(id: string, fields: StatusFields): Promise<StatusReading | undefined> {
    await this.get(id);
    return (await this.lastStatusReader(id))?.(fields);
  }

  /**
   * Saves the Notes, or holds them once when a line looks like a secret; `proposedBy` names whose
   * Proposal it was.
   */
  async changeNotes(
    id: string,
    { text, evenWithSecret }: { readonly text: string; readonly evenWithSecret: boolean },
    user: UserMention,
    proposedBy: string | null = null,
  ): Promise<AppOnServer | NotesHeld> {
    const secretOnLine = evenWithSecret ? undefined : lineWithSecret(text);
    if (secretOnLine !== undefined) return { secretOnLine };
    return this.changed(id, (app) => changeNotes(app, text, this.madeBy(user), proposedBy));
  }

  /**
   * Sets what Agents may do on the app: the user's alone, so no Office tool calls it. Users reach
   * it through `FullAccessSwitch`, which gives the key once turning Full access on is confirmed.
   */
  async changePermissions(
    id: string,
    permissions: Permissions,
    user: UserMention,
    fullAccessKey?: HostKey,
  ): Promise<AppOnServer> {
    let wasOn = false;
    const found = await this.changed(id, (app) => {
      wasOn = fullAccessStateOf(app) === "on";
      return changePermissions(app, permissions, this.madeBy(user), fullAccessKey);
    });
    if (wasOn && fullAccessStateOf(found.app) !== "on") await this.tellReachedBy(found.app);
    return found;
  }

  /** Tells who watches the other apps on its Server, which show whether it has Full access. */
  async tellReachedBy({ id, serverId }: InstalledApp): Promise<void> {
    const others = (await this.repository.list()).filter(
      (other) => other.serverId === serverId && other.id !== id,
    );
    for (const other of others) await this.publishChanged(other);
  }

  /** Hides a value from now on, in the outputs kept from before as well. */
  addTextToHide(
    id: string,
    given: { readonly name: string; readonly value: string },
    user: UserMention,
  ): Promise<AppOnServer> {
    const text = { id: randomUUID(), ...given };
    return this.changed(id, (app) => addTextToHide(app, text, this.madeBy(user)));
  }

  removeTextToHide(id: string, textId: string, user: UserMention): Promise<AppOnServer> {
    return this.changed(id, (app) => removeTextToHide(app, textId, this.madeBy(user)));
  }

  /** Make a new key: the old one is deleted at once. */
  replaceKey(id: string, user: UserMention): Promise<AppOnServer> {
    return this.keyLocks.run(id, async () => {
      // Read under the lock, so no key is made for an app removed just before.
      await this.get(id);
      const publicKey = await this.keys.make(id);
      return this.changed(id, (app) => replaceKey(app, publicKey, this.madeBy(user)));
    });
  }

  /** Changes the app with what `change` adds to its record, and tells who watches it. */
  async changed(
    id: string,
    change: (app: InstalledApp) => InstalledAppChange,
  ): Promise<AppOnServer> {
    const app = await this.repository.update(id, change);
    if (app === undefined) throw new InstalledAppNotFound(id);
    await this.publishChanged(app);
    return this.onServer(app);
  }

  /** Tells who watches the app of a change that isn't in the app itself, such as its record's. */
  async tellChanged(id: string): Promise<void> {
    const app = await this.repository.get(id);
    if (app !== undefined) await this.publishChanged(app);
  }

  /** Keeps an Agent's call that was refused before anything ran, with why. */
  async recordRefused(
    id: string,
    call: RefusedCall,
    by: RecordAuthor,
    reason: string,
  ): Promise<void> {
    const refused = { id: randomUUID(), by, at: this.schedule.now(), reason };
    await this.changed(id, (app) => ({ app, entries: [refusedCall(app, call, refused)] }));
  }

  /** The record of an app, one removed since among them. */
  async record(id: string, shows: RecordShows, page: PageRequest): Promise<Page<ListedEntry>> {
    await this.refuseUnknown(id);
    const [entries, total] = await Promise.all([
      this.repository.entries(id, shows, page.after, page.size + 1),
      this.repository.countEntries(id, shows),
    ]);
    return pageOf(entries, page, total, ({ at, id: entryId }) => ({ at, id: entryId }));
  }

  /** A run with its output, of an app removed since among them. */
  async run(id: string, entryId: string): Promise<OperationEntry | undefined> {
    await this.refuseUnknown(id);
    return this.repository.run(id, entryId);
  }

  async newestReading(id: string, operation: LookOperation): Promise<NewestReading> {
    await this.refuseUnknown(id);
    const asked = await this.repository.newestAsked(id, operation);
    if (asked === undefined || asked.ending === "succeeded" || asked.ending === "failed") {
      return { run: asked, failure: undefined };
    }
    return {
      run: await this.repository.newestEnded(id, operation),
      failure: { at: asked.endedAt ?? asked.at, reason: asked.reason ?? DID_NOT_FINISH },
    };
  }

  private async onServer(app: InstalledApp): Promise<AppOnServer> {
    return { app, server: await this.servers.get(app.serverId) };
  }

  private async lastStatusReader(
    id: string,
  ): Promise<((fields: StatusFields) => StatusReading) | undefined> {
    const last = await this.repository.newestEnded(id, "status");
    if (last === undefined || last.output === null || last.exitCode === null) return undefined;
    const { output, exitCode } = last;
    return (fields) => readStatus(output, exitCode, fields);
  }

  private async refuseUnknown(id: string): Promise<void> {
    if (!(await this.repository.isKnown(id))) throw new InstalledAppNotFound(id);
  }

  private async refuseNameTaken(projectId: string, name: string, ownId?: string): Promise<void> {
    const taken = (await this.repository.list(projectId)).some(
      (other) => other.id !== ownId && nameKey(other.name) === nameKey(name),
    );
    if (taken) throw appNameTaken(name);
  }

  madeBy(user: UserMention): ChangeMade {
    return { user, at: this.schedule.now(), newId: randomUUID };
  }

  private publishChanged({ id, projectId }: InstalledApp): Promise<void> {
    return this.events.publish(new InstalledAppChanged(id, projectId));
  }
}

function accountSuffix(): string {
  return Array.from(
    { length: SUFFIX_LENGTH },
    () => SUFFIX_CHARACTERS[randomInt(SUFFIX_CHARACTERS.length)],
  ).join("");
}
