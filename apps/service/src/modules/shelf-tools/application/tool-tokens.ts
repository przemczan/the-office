import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { toolBehind, type ToolBehind } from "../../../platform/events/tool-behind.js";
import { officeDayBounds, officeDayOf } from "../../../platform/office-day.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ShelfToolNotFound } from "../domain/shelf-tool-refused.js";
import {
  ShelfToolRecordChanged,
  ShelfToolTokenLimitRaised,
  ShelfToolTokenLimitReached,
} from "../domain/shelf-tool-events.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import { oldestRefusalKept } from "../domain/tool-create.js";
import {
  heldAtTokenLimitWords,
  startAtTokenLimitWords,
  type ThreadCount,
  type UsedByEntry,
} from "../domain/tool-tokens.js";
import { OfficePeople } from "../ports/office-people.js";
import { OfficeQueue, type HoldOfStarts } from "../ports/office-queue.js";
import { OfficeWork } from "../ports/office-records.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolTokensRepository } from "../ports/tool-tokens-repository.js";

export const OLD_TOKENS_SWEEP = "delete the tools' old token counts";

/** What used the day's tokens; a Task with its title, null for one that is gone. */
export type UsedToday = UsedByEntry & {
  readonly title: string | null;
  /** Whether it started on an earlier office day. */
  readonly startedEarlier: boolean;
};

export interface TokensToday {
  readonly used: number;
  readonly resetsAt: Date;
  readonly usedBy: readonly UsedToday[];
}

/**
 * What each tool uses of its day (spec §2.19.1, "The daily token limit"): the questions it puts and
 * the Tasks it starts, or people in their Threads, counted on the day they are used. A Task counts
 * from that Start until it is Done or Dropped, or a user starts it over or reopens it.
 */
@Injectable()
export class ToolTokens implements OnModuleInit {
  /** The Tasks the queue is starting now, which start by themselves whoever's call let it. */
  private readonly startingFromQueue = new Set<string>();

  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly tokens: ToolTokensRepository,
    private readonly work: OfficeWork,
    private readonly people: OfficePeople,
    private readonly queue: OfficeQueue,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.people.holdStartsBy((toolId) => this.refusalOfStart(toolId));
    this.queue.holdStartsBy((toolId) => this.holdOfQueued(toolId));
    this.events.subscribe(ShelfToolTokenLimitRaised, () => this.queue.release());
    this.schedule.daily(OLD_TOKENS_SWEEP, () => {
      const oldest = oldestRefusalKept(this.schedule.now());
      return this.tokens.deleteBefore(officeDayOf(oldest), oldest);
    });
  }

  /** Counts a Thread that may count toward a tool; `turnEnded` when no more of its turn comes. */
  async count(count: ThreadCount, at: Date, turnEnded: boolean): Promise<void> {
    const toolId = await this.tokens.count(count, officeDayOf(at));
    if (toolId === undefined) return;
    if (turnEnded) await this.events.publish(new ShelfToolRecordChanged(toolId));
    const tool = await this.tools.find(toolId);
    if (tool && (await this.isUsedUp(tool))) await this.tellUsedUp(tool);
  }

  async isUsedUp({ id, tokenLimit }: ShelfTool): Promise<boolean> {
    return (await this.tokens.usedOn(id, this.today())) >= (tokenLimit ?? 0);
  }

  /**
   * Why a person starts no Task now in a Thread the tool started: it used its tokens for today. A
   * tool with no limit, as one removed has none, holds nobody back.
   */
  private async refusalOfStart(toolId: string): Promise<string | undefined> {
    const tool = await this.tools.find(toolId);
    if (!tool || tool.tokenLimit === null || !(await this.isUsedUp(tool))) return undefined;
    await this.tellUsedUp(tool);
    return startAtTokenLimitWords(tool.name, tool.tokenLimit);
  }

  /** What holds the Tasks the tool queued: it used its tokens for today. One with no limit holds none. */
  private async holdOfQueued(toolId: string): Promise<HoldOfStarts | undefined> {
    const tool = await this.tools.find(toolId);
    if (!tool || tool.tokenLimit === null || !(await this.isUsedUp(tool))) return undefined;
    return { ...heldAtTokenLimitWords(tool.name), until: this.dayBounds().end };
  }

  /** Tells that the tool used its limit, once an office day, and its page to show it so. */
  async tellUsedUp({ id, name, tokenLimit }: ShelfTool): Promise<void> {
    if (tokenLimit === null || !(await this.tokens.markLimitTold(id, this.today()))) return;
    await this.events.publish(new ShelfToolTokenLimitReached(id, name, tokenLimit));
    await this.events.publish(new ShelfToolRecordChanged(id));
  }

  async tokensToday(toolId: string): Promise<TokensToday> {
    const tool = await this.tools.find(toolId);
    if (!tool || tool.removed) throw new ShelfToolNotFound(toolId);
    const day = this.today();
    const bounds = this.dayBounds();
    const usedBy = await this.tokens.usedBy(toolId, day);
    return {
      used: await this.tokens.usedOn(toolId, day),
      resetsAt: bounds.end,
      usedBy: await Promise.all(
        usedBy.map(async (entry) => ({
          ...entry,
          title:
            entry.kind === "task" ? ((await this.work.task(entry.taskId))?.title ?? null) : null,
          startedEarlier: entry.startedAt < bounds.start,
        })),
      ),
    };
  }

  /** A Task joined the queue: a Start by a tool, or in a Thread it started, counts from here. */
  async taskQueued(taskId: string, at: Date): Promise<void> {
    const tool = toolBehind();
    if (!tool) return;
    // A Parked Task's resume queues too, and is no Start.
    if ((await this.work.task(taskId))?.state === "parked") return;
    await this.tokens.startTask({ ...sourceOf(tool), taskId, at, queued: true });
  }

  async taskLeftQueue(taskId: string, started: boolean): Promise<void> {
    if (started) this.startingFromQueue.add(taskId);
    else await this.tokens.forgetQueued(taskId);
  }

  async taskStarted(taskId: string, at: Date): Promise<void> {
    const byItself = this.startingFromQueue.delete(taskId);
    const tool = toolBehind();
    if (tool && !byItself)
      await this.tokens.startTask({ ...sourceOf(tool), taskId, at, queued: false });
    await this.tokens.taskRuns(taskId);
  }

  /** The Task is Done or Dropped, or a user started it over or reopened it. */
  async taskEnded(taskId: string, at: Date): Promise<void> {
    // A Parked Task's resume leaves the queue too, and no Start of its own follows.
    this.startingFromQueue.delete(taskId);
    await this.tokens.endTask(taskId, at);
  }

  private dayBounds(): NonNullable<ReturnType<typeof officeDayBounds>> {
    const bounds = officeDayBounds(this.today());
    if (!bounds) throw new Error("Today is always an office day.");
    return bounds;
  }

  private today(): string {
    return officeDayOf(this.schedule.now());
  }
}

function sourceOf({ toolId, questionId }: ToolBehind): Pick<ToolBehind, "toolId" | "questionId"> {
  return { toolId, questionId };
}
