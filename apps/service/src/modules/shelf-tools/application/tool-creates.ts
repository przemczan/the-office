import { randomUUID } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  ShelfToolCreateLimitReached,
  ShelfToolRecordChanged,
  ShelfToolRequestAnswered,
} from "../domain/shelf-tool-events.js";
import type { ShelfTool, UserMention } from "../domain/shelf-tool.js";
import { isInRow, type RowProjects } from "../domain/row-projects.js";
import { pickedFor, ToolCallRefused } from "../domain/tool-call.js";
import {
  accessToCreate,
  anHourBefore,
  answerableUntil,
  CreateAskedFirst,
  CREATES_AN_HOUR,
  oldestAnswerable,
  oldestRefusalKept,
  refusedTitle,
  storableContent,
  type CreateContent,
  type CreateSource,
  type NewToolCreate,
  type WaitingCreate,
} from "../domain/tool-create.js";
import { OfficeCreates } from "../ports/office-creates.js";
import { OfficeProjects } from "../ports/office-records.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository, type AnsweredCreate } from "../ports/tool-creates-repository.js";
import { runningTool } from "./running-tool.js";

export const REFUSED_CREATES_SWEEP = "delete old refused creates from the tools' records";

export interface CreatedByTool {
  readonly id: string;
}

export interface WaitingRequest extends WaitingCreate {
  readonly toolName: string;
  readonly toolIcon: string;
  readonly toolColour: string;
  /** Past it, it can't be answered any more. */
  readonly answerableUntil: Date;
}

/**
 * What a tool creates of The Office's work (spec §2.19, "Creating Ideas and Tasks"): checked against
 * its access, the fire alarm, its Projects and the limit, asked of the user first where they set
 * that, made by Work's own services, and written in the tool's record whichever way it ends.
 */
@Injectable()
export class ToolCreates implements OnModuleInit {
  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly creates: ToolCreatesRepository,
    private readonly office: OfficeCreates,
    private readonly projects: OfficeProjects,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.schedule.daily(REFUSED_CREATES_SWEEP, () =>
      this.creates.deleteRefusalsBefore(oldestRefusalKept(this.schedule.now())),
    );
  }

  /** Makes it, or answers that the user is asked first. */
  async create(
    source: CreateSource,
    asked: CreateContent,
  ): Promise<CreatedByTool | CreateAskedFirst> {
    const content = storableContent(asked);
    const tool = runningTool(await this.tools.find(source.toolId));
    const asksFirst = tool.access[accessToCreate(content.record).key] === "asked";
    const [id, recordId] = [randomUUID(), randomUUID()];
    const at = this.schedule.now();
    try {
      await this.refuseUnlessAllowed(tool, content);
      await this.addWithinLimit(
        asksFirst
          ? { ...source, id, content, state: "asked", recordId: null, at }
          : { ...source, id, content, state: "created", recordId, at },
      );
    } catch (error) {
      if (error instanceof ToolCallRefused) await this.recordRefusal(tool, source, content, error);
      throw error;
    }
    if (!asksFirst) return this.createRecorded(id, source, content, recordId);
    await this.events.publish(new ShelfToolRecordChanged(tool.id));
    return new CreateAskedFirst(id, content);
  }

  /** The user's answer to a create asked first, which is checked again, as things may have changed since. */
  async answer(
    toolId: string,
    createId: string,
    create: boolean,
    by: UserMention,
  ): Promise<CreatedByTool> {
    const at = this.schedule.now();
    const recordId = create ? randomUUID() : null;
    const asked = await this.creates.answer(toolId, createId, oldestAnswerable(at), {
      recordId,
      by,
      at,
    });
    if (!asked) {
      throw new ToolCallRefused("asked-and-declined", "This can't be answered any more.");
    }
    if (recordId === null) {
      await this.events.publish(new ShelfToolRecordChanged(toolId));
      await this.tellAnswered(asked, null);
      throw new ToolCallRefused("asked-and-declined", "The user chose not to create it.");
    }
    let created: CreatedByTool | undefined;
    try {
      created = await this.createRecorded(createId, asked, asked.content, recordId);
      return created;
    } finally {
      await this.tellAnswered(asked, created?.id ?? null);
    }
  }

  /** A page's call is answered itself; what a background run asked is told by an event. */
  private async tellAnswered(asked: AnsweredCreate, created: string | null): Promise<void> {
    if (asked.openedBy !== null) return;
    await this.events.publish(
      new ShelfToolRequestAnswered(
        asked.toolId,
        asked.id,
        { request: "create", created },
        asked.causes,
      ),
    );
  }

  /**
   * The creates one tool, or any, asked first in the background, which wait for a user while the
   * tool is on and may still create such a record.
   */
  async waitingRequests(toolId?: string): Promise<readonly WaitingRequest[]> {
    const { inBackground } = oldestAnswerable(this.schedule.now());
    const [waiting, onShelf] = await Promise.all([
      this.creates.waitingInBackground(inBackground, toolId),
      this.tools.onShelf(),
    ]);
    const tools = new Map(onShelf.map((tool) => [tool.id, tool]));
    return waiting.flatMap((create) => {
      const tool = tools.get(create.toolId);
      const mayCreate = tool?.access[accessToCreate(create.content.record).key] !== undefined;
      if (!tool || tool.switchedOff || !mayCreate) return [];
      return [
        {
          ...create,
          toolName: tool.name,
          toolIcon: tool.icon,
          toolColour: tool.colour,
          answerableUntil: answerableUntil(create.askedAt),
        },
      ];
    });
  }

  private async refuseUnlessAllowed(tool: ShelfTool, content: CreateContent): Promise<void> {
    const { key, mayNot } = accessToCreate(content.record);
    if (tool.access[key] === undefined) {
      throw new ToolCallRefused("not-allowed", `This tool may not ${mayNot}.`);
    }
    const picked = pickedFor(tool, key);
    if (await this.office.isStoppedByAlarm()) {
      throw new ToolCallRefused("alarm", "The fire alarm is on.");
    }
    const problems = [
      ...this.office.problems(content),
      ...(await this.projectProblems(picked, content)),
    ];
    if (problems.length > 0) throw new ToolCallRefused("wrong-call", problems.join(" "));
  }

  /** A Project outside those picked for the row is as unknown as one that isn't there. */
  private async projectProblems(
    picked: RowProjects,
    { projectId }: CreateContent,
  ): Promise<readonly string[]> {
    if (projectId === null) {
      return isInRow(picked, [])
        ? []
        : ["This tool may only create in its Projects, so an Office-wide Idea isn't one it may."];
    }
    const isKnown =
      isInRow(picked, [projectId]) &&
      (await this.projects.list()).some(({ id }) => id === projectId);
    return isKnown ? [] : [`There is no Project "${projectId}".`];
  }

  private async addWithinLimit(create: NewToolCreate): Promise<void> {
    const limit = { creates: CREATES_AN_HOUR, since: anHourBefore(create.at) };
    if (await this.creates.addWithin(limit, create)) return;
    throw new ToolCallRefused(
      "limit",
      `A tool creates at most ${CREATES_AN_HOUR} Ideas and Tasks an hour, and this one reached that.`,
    );
  }

  /** Makes what the tool's record already has as created, and takes that back when it isn't. */
  private async createRecorded(
    createId: string,
    { toolId, version, openedBy }: CreateSource,
    content: CreateContent,
    recordId: string,
  ): Promise<CreatedByTool> {
    try {
      const tool = runningTool(await this.tools.find(toolId));
      await this.refuseUnlessAllowed(tool, content);
      await this.office.create(content, recordId, { toolId, name: tool.name, version, openedBy });
      return { id: recordId };
    } catch (error) {
      const { code, message } =
        error instanceof ToolCallRefused
          ? error
          : new ToolCallRefused("no-answer", "The Office couldn't create it.");
      await this.creates.turnToRefused(createId, { code, refusal: message });
      throw error;
    } finally {
      await this.events.publish(new ShelfToolRecordChanged(toolId));
    }
  }

  private async recordRefusal(
    tool: ShelfTool,
    source: CreateSource,
    { record, title }: CreateContent,
    { code, message }: ToolCallRefused,
  ): Promise<void> {
    const at = this.schedule.now();
    const isNew = await this.creates.refuse(
      { ...source, record, title: refusedTitle(title), code, refusal: message, at },
      anHourBefore(at),
    );
    await this.events.publish(new ShelfToolRecordChanged(tool.id));
    if (code === "limit" && isNew) {
      await this.events.publish(new ShelfToolCreateLimitReached(tool.id, tool.name));
    }
  }
}
