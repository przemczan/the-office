import { EventBus, type Unsubscribe } from "../../platform/events/event-bus.js";
import { SignedInRequests, type SignedIn } from "../../platform/http/signed-in-requests.js";
import { ManualSchedule } from "../../platform/schedule/schedule.fixtures.js";
import { ContractPageAnswers } from "./adapters/websocket/contract-page-answers.js";
import type { PageMessage, PageRequest } from "./ports/page-bridge-link.js";
import { PendingPageRequests } from "./application/pending-page-requests.js";
import { PageOperations } from "./application/page-operations.js";
import { PageReads } from "./application/page-reads.js";
import { SharedTabs } from "./application/shared-tabs.js";
import type { PageBridgeLink } from "./ports/page-bridge-link.js";
import {
  OperateThePageAuthority,
  ReadThePageAuthority,
  Threads,
  type ShareableThread,
} from "./ports/threads.js";

export const ANN: SignedIn = { userId: "user-ann", name: "Ann", signedInDeviceId: "device-1" };
export const BEN: SignedIn = { userId: "user-ben", name: "Ben", signedInDeviceId: "device-2" };
export const THREAD_ID = "00000000-0000-4000-8000-000000000001";
export const OTHER_THREAD_ID = "00000000-0000-4000-8000-000000000002";
export const SESSION_ID = "session-1";
export const ROLE_KEY = "developer";

/** A tab's socket that remembers what it was sent and told. */
export class FakeLink implements PageBridgeLink {
  readonly requests: { requestId: string; request: PageRequest }[] = [];
  endedWith: string[] = [];
  taken = 0;
  private messageListener: ((message: PageMessage) => void) | undefined;
  private closedListener: (() => void) | undefined;

  sendRequest(requestId: string, request: PageRequest): void {
    this.requests.push({ requestId, request });
  }
  closeAsEnded(reason: string): void {
    this.endedWith.push(reason);
  }
  closeAsTaken(): void {
    this.taken += 1;
  }
  onMessage(listener: (message: PageMessage) => void): void {
    this.messageListener = listener;
  }
  onClosed(listener: () => void): void {
    this.closedListener = listener;
  }
  /** The page sends a message. */
  say(message: PageMessage): void {
    this.messageListener?.(message);
  }
  /** The socket closes. */
  close(): void {
    this.closedListener?.();
  }
}

export class FakeThreads extends Threads {
  shareableThreads = new Map<string, ShareableThread>([
    [THREAD_ID, { id: THREAD_ID, kind: "chat", title: "Chat", path: "/chat" }],
    [OTHER_THREAD_ID, { id: OTHER_THREAD_ID, kind: "chat", title: "Other", path: "/other" }],
  ]);
  sessions = new Map<string, string>([[SESSION_ID, THREAD_ID]]);
  owners = new Map<string, string>([
    [THREAD_ID, ANN.userId],
    [OTHER_THREAD_ID, ANN.userId],
  ]);
  roles = new Map<string, string>([[SESSION_ID, ROLE_KEY]]);
  stop = new AbortController();

  shareable(threadId: string): Promise<ShareableThread | undefined> {
    return Promise.resolve(this.shareableThreads.get(threadId));
  }
  inSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(this.sessions.get(sessionId));
  }
  belongsTo(threadId: string): Promise<string | undefined> {
    return Promise.resolve(this.owners.get(threadId));
  }
  personInSession(sessionId: string): Promise<string | undefined> {
    return Promise.resolve(this.roles.get(sessionId));
  }
  stopSignalOf(): AbortSignal {
    return this.stop.signal;
  }
  logLine(): Promise<void> {
    return Promise.resolve();
  }
}

export class FakeAuthority extends ReadThePageAuthority {
  allowed = true;
  allows(): Promise<boolean> {
    return Promise.resolve(this.allowed);
  }
}

export class FakeOperateAuthority extends OperateThePageAuthority {
  allowed = true;
  allows(): Promise<boolean> {
    return Promise.resolve(this.allowed);
  }
}

export class FakeSignedInRequests extends SignedInRequests {
  private readonly listeners = new Set<(ids: readonly string[]) => void>();
  signedInOf(): Promise<SignedIn | undefined> {
    return Promise.resolve(undefined);
  }
  onSignedOut(listener: (ids: readonly string[]) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  signedOutAmong(): Promise<readonly string[]> {
    return Promise.resolve([]);
  }
  signOut(ids: readonly string[]): void {
    for (const listener of this.listeners) listener(ids);
  }
}

export function pageBridgeTestbed() {
  const threads = new FakeThreads();
  const authority = new FakeAuthority();
  const operateAuthority = new FakeOperateAuthority();
  const events = new EventBus();
  const schedule = new ManualSchedule();
  const signedIn = new FakeSignedInRequests();
  const pending = new PendingPageRequests();
  const tabs = new SharedTabs(threads, pending, events, schedule, signedIn);
  tabs.onModuleInit();
  const reads = new PageReads(tabs, pending, threads, authority, new ContractPageAnswers());
  const operations = new PageOperations(
    tabs,
    pending,
    threads,
    operateAuthority,
    new ContractPageAnswers(),
  );
  return {
    threads,
    authority,
    operateAuthority,
    operations,
    events,
    schedule,
    signedIn,
    pending,
    tabs,
    reads,
  };
}
export type PageBridgeTestbed = ReturnType<typeof pageBridgeTestbed>;

/** The message a promise fails with, so a test can start waiting before the failure comes. */
export function failureOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(
    () => "did not fail",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
}
