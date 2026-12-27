import { randomUUID } from "node:crypto";
import { Injectable, Optional, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { runWithToolBehind } from "../../../platform/events/tool-behind.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { officeDayOf } from "../../../platform/office-day.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { isInRow } from "../domain/row-projects.js";
import { ShelfToolRecordChanged, ShelfToolRequestAnswered } from "../domain/shelf-tool-events.js";
import type { ShelfTool, UserMention } from "../domain/shelf-tool.js";
import { pickedFor, ToolCallRefused } from "../domain/tool-call.js";
import {
  anHourBefore,
  answerableUntil,
  oldestAnswerable,
  oldestRefusalKept,
  refusedTitle,
  type CreateSource,
} from "../domain/tool-create.js";
import { tokenLimitWords } from "../domain/tool-tokens.js";
import {
  accessToChange,
  isEmptyChange,
  kindsLimitedWith,
  storableWorkChange,
  WorkChangeAskedFirst,
  workChangesAnHour,
  type AskedWorkChange,
  type NewWorkChange,
  type WaitingWorkChange,
  type WorkChangeContent,
} from "../domain/tool-work-change.js";
import type { CreatingTool } from "../ports/office-creates.js";
import { OfficeWork } from "../ports/office-records.js";
import { OfficeWorkChanges } from "../ports/office-work-changes.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolWorkChangesRepository } from "../ports/tool-work-changes-repository.js";
import { runningTool } from "./running-tool.js";
import { ToolTokens } from "./tool-tokens.js";

export const REFUSED_WORK_CHANGES_SWEEP = "delete old refused changes from the tools' records";

const TELLING = "tell the tools";

export interface ChangedByTool {
  readonly id: string;
}

export interface WaitingToolWorkChange extends WaitingWorkChange {
  readonly toolName: string;
  readonly toolIcon: string;
  readonly toolColour: string;
  /** Past it, it can't be answered any more. */
  readonly answerableUntil: Date;
}

/**
 * What a tool changes, drops and starts of The Office's work (spec §2.19.1, "Changing work" and
 * "Starting work"): checked against its access, its Projects, the fire alarm and the limits, asked
 * of the user first where they set that, made by Work's own services, and written in the tool's
 * record whichever way it ends. The answer to one asked in the background is kept until the tool is
 * told.
 */
@Injectable()
export class ToolWorkChanges implements OnModuleInit {
  private readonly locks = new KeyedLocks();

  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly changes: ToolWorkChangesRepository,
    private readonly office: OfficeWorkChanges,
    private readonly work: OfficeWork,
    private readonly tokens: ToolTokens,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(REFUSED_WORK_CHANGES_SWEEP, () =>
      this.changes.deleteRefusalsBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  /** Makes it, or answers that the user is asked first. */
  async make(
    source: CreateSource,
    given: AskedWorkChange,
  ): Promise<ChangedByTool | WorkChangeAskedFirst> {
    const asked = storableWorkChange(given);
    const tool = runningTool(await this.tools.find(source.toolId));
    const asksFirst = tool.access[accessToChange(asked).key] === "asked";
    const id = randomUUID();
    let content: WorkChangeContent | undefined;
    try {
      content = await this.contentOf(tool, asked);
      await this.refuseWhileStopped(content);
      await this.office.check(content, creatorOf(tool, source));
      const state = asksFirst ? "asked" : "made";
      await this.addWithinLimits(tool, {
        ...source,
        id,
        content,
        state,
        at: this.schedule.now(),
      });
    } catch (error) {
      if (error instanceof ToolCallRefused) {
        await this.recordRefusal(source, asked, content?.title ?? null, error);
      }
      throw error;
    }
    if (!asksFirst) {
      return this.makeRecorded(id, source, content, () => this.refuseWhileStopped(asked));
    }
    await this.events.publish(new ShelfToolRecordChanged(tool.id));
    return new WorkChangeAskedFirst(id, content);
  }

  /** The user's answer to one asked first, which is checked again, as things may have changed since. */
  async answer(
    toolId: string,
    changeId: string,
    allow: boolean,
    by: UserMention,
  ): Promise<ChangedByTool> {
    const at = this.schedule.now();
    const answer = { allow, by, at };
    const asked = await this.changes.answer(toolId, changeId, oldestAnswerable(at), answer);
    if (!asked) {
      throw new ToolCallRefused("asked-and-declined", "This can't be answered any more.");
    }
    if (!allow) {
      await this.events.publish(new ShelfToolRecordChanged(toolId));
      await this.tellAnswered();
      throw new ToolCallRefused("asked-and-declined", DECLINED_WORDS[asked.content.record]);
    }
    try {
      return await this.makeRecorded(changeId, asked, asked.content, async () => {
        // A Start the user allowed joins the queue under the fire alarm, as their own does.
        if (asked.content.record === "start") this.refuseStartInTestInstance();
        else await this.refuseWhileStopped(asked.content);
      });
    } finally {
      await this.tellAnswered();
    }
  }

  /**
   * As The Office starts: ends what its stop cut short as not made, as Work can't tell whether it
   * was, never makes it anew, and tells the tools what was still to be told.
   */
  async settle(): Promise<void> {
    for (const { id, toolId } of await this.changes.unfinished()) {
      await this.changes.turnToRefused(id, { code: "no-answer", refusal: CUT_SHORT_WORDS });
      await this.events.publish(new ShelfToolRecordChanged(toolId));
    }
    await this.tellAnswered();
  }

  /**
   * Those one tool, or any, asked first in the background, which wait for a user while the tool is
   * on and may still do them.
   */
  async waitingRequests(toolId?: string): Promise<readonly WaitingToolWorkChange[]> {
    const { inBackground } = oldestAnswerable(this.schedule.now());
    const [waiting, onShelf] = await Promise.all([
      this.changes.waitingInBackground(inBackground, toolId),
      this.tools.onShelf(),
    ]);
    const tools = new Map(onShelf.map((tool) => [tool.id, tool]));
    return waiting.flatMap((change) => {
      const tool = tools.get(change.toolId);
      const mayChange = tool?.access[accessToChange(change.content).key] !== undefined;
      if (!tool || tool.switchedOff || !mayChange) return [];
      return [
        {
          ...change,
          toolName: tool.name,
          toolIcon: tool.icon,
          toolColour: tool.colour,
          answerableUntil: answerableUntil(change.askedAt),
        },
      ];
    });
  }

  /**
   * Tells the tools the answers to what they asked in the background; a page's call is answered
   * itself. One at a time, so none is told twice while The Office runs; what couldn't be told is told
   * again the next time.
   */
  private async tellAnswered(): Promise<void> {
    await this.locks.run(TELLING, async () => {
      for (const { id, toolId, causes, record, about, answeredAt } of await this.changes.untold()) {
        const request = record === "start" ? "start" : "change";
        const isTold = await this.events.publishAndCheck(
          new ShelfToolRequestAnswered(toolId, id, { request, about }, causes, answeredAt),
        );
        if (isTold) await this.changes.markTold(id);
      }
    });
  }

  /** The call with its record; one outside the row's Projects is as unknown as one that isn't there. */
  private async contentOf(tool: ShelfTool, asked: AskedWorkChange): Promise<WorkChangeContent> {
    const { key, mayNot } = accessToChange(asked);
    if (tool.access[key] === undefined) {
      throw new ToolCallRefused("not-allowed", `This tool may not ${mayNot}.`);
    }
    const picked = pickedFor(tool, key);
    if (isEmptyChange(asked)) {
      throw new ToolCallRefused("wrong-call", "The change names no field.");
    }
    const found =
      asked.of === "task"
        ? await this.work.task(asked.id)
        : (await this.work.ideas()).find(({ id }) => id === asked.id);
    if (!found || !isInRow(picked, found.projectId === null ? [] : [found.projectId])) {
      const kind = asked.of === "task" ? "Task" : "Idea";
      throw new ToolCallRefused("wrong-call", `There is no ${kind} "${refusedTitle(asked.id)}".`);
    }
    return { ...asked, title: found.title, projectId: found.projectId };
  }

  private async refuseWhileStopped({ record }: Pick<AskedWorkChange, "record">): Promise<void> {
    if (await this.office.isStoppedByAlarm(record)) {
      throw new ToolCallRefused("alarm", "The fire alarm is on.");
    }
    if (record === "start") this.refuseStartInTestInstance();
  }

  private refuseStartInTestInstance(): void {
    if (!this.testInstance.on) return;
    throw new ToolCallRefused("test-instance", "A tool starts no Task in a test instance.");
  }

  private async addWithinLimits(tool: ShelfTool, change: NewWorkChange): Promise<void> {
    const { at, content } = change;
    const isStart = content.record === "start";
    const most = workChangesAnHour(content.record);
    const added = await this.changes.addWithin(
      {
        records: kindsLimitedWith(content.record),
        most,
        since: anHourBefore(at),
        tokensOf: isStart ? officeDayOf(at) : null,
      },
      change,
    );
    if (added === "too-many") {
      const what = isStart ? `starts at most ${most} Tasks` : `makes at most ${most} changes`;
      throw new ToolCallRefused("limit", `A tool ${what} an hour, and this one reached that.`);
    }
    if (added === "no-tokens") return this.refuseUsedUp(tool);
  }

  private async refuseUsedUp(tool: ShelfTool): Promise<never> {
    await this.tokens.tellUsedUp(tool);
    throw new ToolCallRefused("limit", tokenLimitWords(tool.tokenLimit ?? 0, "starts"));
  }

  /** Makes what the tool's record already has as made, and takes that back when it isn't. */
  private async makeRecorded(
    changeId: string,
    source: CreateSource,
    { title: _title, projectId: _projectId, ...asked }: WorkChangeContent,
    refuseStopped: () => Promise<void>,
  ): Promise<ChangedByTool> {
    const { toolId, version, causes } = source;
    try {
      const tool = runningTool(await this.tools.find(toolId));
      const content = await this.contentOf(tool, asked);
      await refuseStopped();
      if (asked.record === "start" && (await this.tokens.isUsedUp(tool))) {
        await this.refuseUsedUp(tool);
      }
      await runWithToolBehind({ toolId, questionId: null, causes, name: tool.name, version }, () =>
        this.office.make(content, creatorOf(tool, source)),
      );
    } catch (error) {
      const { code, message } =
        error instanceof ToolCallRefused
          ? error
          : new ToolCallRefused("no-answer", FAILED_WORDS[asked.record]);
      await this.changes.turnToRefused(changeId, { code, refusal: message });
      await this.events.publish(new ShelfToolRecordChanged(toolId));
      throw error;
    }
    await this.changes.markMade(changeId);
    await this.events.publish(new ShelfToolRecordChanged(toolId));
    return { id: asked.id };
  }

  private async recordRefusal(
    source: CreateSource,
    { record, of, id }: AskedWorkChange,
    title: string | null,
    { code, message }: ToolCallRefused,
  ): Promise<void> {
    const at = this.schedule.now();
    const recordId = refusedTitle(id);
    await this.changes.refuse(
      { ...source, record, of, recordId, title, code, refusal: message, at },
      kindsLimitedWith(record),
      anHourBefore(at),
    );
    await this.events.publish(new ShelfToolRecordChanged(source.toolId));
  }
}

const DECLINED_WORDS: Readonly<Record<AskedWorkChange["record"], string>> = {
  change: "The user chose not to change it.",
  drop: "The user chose not to drop it.",
  start: "The user chose not to start it.",
};

const FAILED_WORDS: Readonly<Record<AskedWorkChange["record"], string>> = {
  change: "The Office couldn't change it.",
  drop: "The Office couldn't drop it.",
  start: "The Office couldn't start it.",
};

const CUT_SHORT_WORDS =
  "The Office stopped before it knew this was done. Look at it before you ask for it again.";

function creatorOf(
  { id, name }: ShelfTool,
  { version, openedBy }: Pick<CreateSource, "version" | "openedBy">,
): CreatingTool {
  return { toolId: id, name, version, openedBy };
}
