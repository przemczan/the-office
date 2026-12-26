import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import { ShelfToolChanged, ShelfToolRecordChanged } from "../../shelf-tools/index.js";
import { ToolRequestsChanged } from "../domain/now-events.js";
import type { ToolRequestWaiting } from "../domain/now.js";
import { NotificationRepository } from "../ports/notification-repository.js";
import { ToolRequestsWaiting } from "../ports/tool-requests-waiting.js";

export const TOOL_REQUESTS_LOOK = "look at what tools ask to create";

const LOOK = "look";

/**
 * Tells when what Shelf tools ask to create from the background changes, as nothing tells it
 * whole: a tool's record changes with each of its runs too, a tool switched off or without the
 * access ends what it asked, and so does time alone.
 */
@Injectable()
export class ToolRequestsWatch implements OnModuleInit, OnModuleDestroy {
  private readonly looks = new KeyedLocks();
  /** Those that waited at the last look, by id. */
  private known: ReadonlySet<string> = new Set();
  private nextEnd: Wait | undefined;

  constructor(
    private readonly requests: ToolRequestsWaiting,
    private readonly notifications: NotificationRepository,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    for (const eventClass of [ShelfToolChanged, ShelfToolRecordChanged]) {
      this.events.subscribe(eventClass, () => this.look());
    }
    // It runs as The Office starts, to end what ended while it was stopped.
    this.schedule.daily(TOOL_REQUESTS_LOOK, () => this.lookFromNotifications());
  }

  onModuleDestroy(): void {
    this.nextEnd?.cancel();
  }

  private look(): Promise<void> {
    return this.looks.run(LOOK, () => this.tellChanges());
  }

  private lookFromNotifications(): Promise<void> {
    return this.looks.run(LOOK, async () => {
      const told = (await this.notifications.listOpen()).flatMap(({ pointsTo }) =>
        pointsTo.kind === "shelf-tool" && pointsTo.requestId !== undefined
          ? [pointsTo.requestId]
          : [],
      );
      this.known = new Set([...this.known, ...told]);
      await this.tellChanges();
    });
  }

  private async tellChanges(): Promise<void> {
    const waiting = await this.requests.waitingRequests();
    const ids = new Set(waiting.map(({ id }) => id));
    const ended = [...this.known].filter((id) => !ids.has(id));
    const hasNew = waiting.some(({ id }) => !this.known.has(id));
    this.known = ids;
    this.lookAtNextEnd(waiting);
    if (hasNew || ended.length > 0) {
      await this.events.publish(new ToolRequestsChanged(waiting, ended));
    }
  }

  private lookAtNextEnd(waiting: readonly ToolRequestWaiting[]): void {
    this.nextEnd?.cancel();
    this.nextEnd = undefined;
    if (waiting.length === 0) return;
    const end = Math.min(...waiting.map(({ answerableUntil }) => answerableUntil.getTime()));
    // Detached, as this wait is set while the lock is held and must queue for it like any look.
    this.nextEnd = this.schedule.once(TOOL_REQUESTS_LOOK, new Date(end), () =>
      this.looks.runDetached(LOOK, () => this.tellChanges()),
    );
  }
}
