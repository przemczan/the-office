import type { ProviderOverride } from "../../../test/test-application.js";
import { ANOTHER_ED25519_KEY, ED25519_KEY } from "./domain/server.fixtures.js";
import type { HostKey } from "./domain/server.js";
import { InstalledAppDatabaseAnswerMask } from "./adapters/conversations/installed-app-database-answer-mask.js";
import { InstalledAppMentions } from "./adapters/conversations/installed-app-mentions.js";
import { AppsForAgents } from "./adapters/office-tools/apps-for-agents.js";
import { CommandOnServerTool } from "./adapters/office-tools/command-on-server-tool.js";
import { InstalledAppNotesTool } from "./adapters/office-tools/installed-app-notes-tool.js";
import { InstalledAppOfficeTools } from "./adapters/office-tools/installed-app-office-tools.js";
import { InstalledAppOperationTools } from "./adapters/office-tools/installed-app-operation-tools.js";
import { InstalledAppReadingTools } from "./adapters/office-tools/installed-app-reading-tools.js";
import { InstalledAppRefused } from "./domain/installed-app-refused.js";
import { AgentSessions, type PersonAuthor } from "./ports/agent-sessions.js";
import { CommandChatThreads } from "./ports/command-chats.js";
import { InstalledAppProjects } from "./ports/installed-app-projects.js";
import { OfficeFireAlarm } from "./ports/office-fire-alarm.js";
import { ServerKeys, type KeyOf } from "./ports/server-keys.js";

/** One Project, "the-office", whose Secret variable's value is "project-secret-value". */
export class OneProject extends InstalledAppProjects {
  nameOf(projectId: string): Promise<string | undefined> {
    return Promise.resolve(projectId === "the-office" ? "The Office" : undefined);
  }

  maskOf(): Promise<(output: string) => string> {
    return Promise.resolve((output) => output.replaceAll("project-secret-value", "[secret TOKEN]"));
  }

  /** Its secret is of one line, so whole lines hold no part of it. */
  maskSoFarOf(): Promise<(output: string) => string> {
    return this.maskOf();
  }
}

export class SwitchedAlarm extends OfficeFireAlarm {
  on = false;
  private readonly listeners: (() => void)[] = [];

  isOn(): Promise<boolean> {
    return Promise.resolve(this.on);
  }

  onSoundedAsap(listener: () => void): void {
    this.listeners.push(listener);
  }

  soundAsap(): void {
    this.on = true;
    for (const listener of this.listeners) listener();
  }
}

/** Keeps the ids of the apps that have a key; a second key of an app is another one. */
export class KeysInMemory extends ServerKeys {
  readonly held = new Map<string, HostKey>();
  readonly fullAccess = new Set<string>();

  make(installedAppId: string, keyOf: KeyOf = "operations"): Promise<HostKey> {
    if (keyOf === "full-access") {
      this.fullAccess.add(installedAppId);
      return Promise.resolve(ANOTHER_ED25519_KEY);
    }
    const key = this.held.has(installedAppId) ? ANOTHER_ED25519_KEY : ED25519_KEY;
    this.held.set(installedAppId, key);
    return Promise.resolve(key);
  }

  removeFullAccess(installedAppId: string): Promise<void> {
    this.fullAccess.delete(installedAppId);
    return Promise.resolve();
  }

  remove(installedAppId: string): Promise<void> {
    this.fullAccess.delete(installedAppId);
    this.held.delete(installedAppId);
    return Promise.resolve();
  }
}

/** Chats with "devops", while they are here; a session's id is its Thread's. */
export class ChatsWithDevops extends CommandChatThreads {
  refusal: string | undefined;
  readonly titles: string[] = [];

  start(title: string): Promise<{ readonly threadId: string; readonly roleKey: string }> {
    if (this.refusal !== undefined) return Promise.reject(new InstalledAppRefused([this.refusal]));
    this.titles.push(title);
    return Promise.resolve({ threadId: `thread-${this.titles.length}`, roleKey: "devops" });
  }

  threadInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(sessionId);
  }
}

/** Every session is Dwight's, of the Role "devops", on Ann's word; a session's id is its Thread's. */
export class DwightsSessions extends AgentSessions {
  private readonly stops = new Map<string, AbortController>();

  stopOf(sessionId: string): AbortSignal {
    const stop = this.stops.get(sessionId) ?? new AbortController();
    this.stops.set(sessionId, stop);
    return stop.signal;
  }

  stop(sessionId: string): void {
    this.stops.get(sessionId)?.abort();
  }

  authorIn(sessionId: string): Promise<PersonAuthor | undefined> {
    return Promise.resolve({
      kind: "person",
      roleKey: "devops",
      name: "Dwight",
      threadId: sessionId,
      taskId: null,
      askedBy: { userId: "user-ann", name: "Ann Lee" },
    });
  }

  nameOf(roleKey: string): Promise<string> {
    return Promise.resolve(roleKey === "devops" ? "Dwight" : roleKey);
  }
}

/** What stands in for the other modules and the key files in a test of this module alone. */
export function installedAppStandIns({
  alarm = new SwitchedAlarm(),
  keys = new KeysInMemory(),
  chats = new ChatsWithDevops(),
}: {
  readonly alarm?: SwitchedAlarm;
  readonly keys?: KeysInMemory;
  readonly chats?: ChatsWithDevops;
} = {}): ProviderOverride[] {
  return [
    { provide: InstalledAppProjects, useValue: new OneProject() },
    { provide: OfficeFireAlarm, useValue: alarm },
    { provide: ServerKeys, useValue: keys },
    { provide: CommandChatThreads, useValue: chats },
    { provide: AgentSessions, useValue: new DwightsSessions() },
    // Their own tests make them, with the Engine's and Conversations' registries and People's cards.
    ...[
      AppsForAgents,
      CommandOnServerTool,
      InstalledAppDatabaseAnswerMask,
      InstalledAppMentions,
      InstalledAppNotesTool,
      InstalledAppOfficeTools,
      InstalledAppOperationTools,
      InstalledAppReadingTools,
    ].map((provide) => ({ provide, useValue: {} })),
  ];
}
