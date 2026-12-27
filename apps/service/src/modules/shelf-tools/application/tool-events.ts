import { randomUUID } from "node:crypto";
import { Injectable, Optional, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { toolBehind } from "../../../platform/events/tool-behind.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import {
  ShelfToolQuestionAnswered,
  ShelfToolRequestAnswered,
  ShelfToolTold,
} from "../domain/shelf-tool-events.js";
import { runsInBackground } from "../domain/shelf-tool.js";
import { mayBeTold, type OfficeEvent, type ToolEventKind } from "../domain/tool-event.js";
import { BackgroundRepository } from "../ports/background-repository.js";
import { OfficeWork } from "../ports/office-records.js";
import { ShelfToolRepository, type ListeningTool } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import { ToolQuestionsRepository } from "../ports/tool-questions-repository.js";
import { ToldCauses } from "./told-causes.js";
import { ToolRuns } from "./tool-runs.js";

/** What happened to a record of Work, which may be more than one event: a Task Done also changed its state. */
export interface Happening {
  readonly kinds: readonly ToolEventKind[];
  readonly record: { readonly kind: "task" | "initiative" | "idea"; readonly id: string };
  readonly at: Date;
  readonly from?: string;
  readonly to?: string;
}

/** The kinds a tool can cause itself; any other change of a record is somebody else's doing. */
const CAUSED_BY_CREATING: readonly ToolEventKind[] = ["task.created", "idea.captured"];

/**
 * Tells the tools of what happens in The Office (spec §2.19, "Events" and "Loops"): each one that
 * declared it and may read the record, in its open pages and, kept until its next run, in the
 * background. A tool is never told of what it caused.
 */
@Injectable()
export class ToolEvents implements OnModuleInit {
  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly creates: ToolCreatesRepository,
    private readonly questions: ToolQuestionsRepository,
    private readonly background: BackgroundRepository,
    private readonly work: OfficeWork,
    private readonly runs: ToolRuns,
    private readonly toldCauses: ToldCauses,
    private readonly events: EventBus,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(ShelfToolRequestAnswered, (answered) => this.requestAnswered(answered));
    this.events.subscribe(ShelfToolQuestionAnswered, (answered) => this.questionAnswered(answered));
  }

  async happened({ kinds, record, at, from, to }: Happening): Promise<void> {
    const listening = (await this.tools.listening()).filter(({ background }) =>
      kinds.some((kind) => background.events.includes(kind)),
    );
    if (listening.length === 0) return;
    const projectIds = await this.projectsOf(record);
    if (!projectIds) return;
    const causes = [
      ...new Set([
        ...(kinds.some((kind) => CAUSED_BY_CREATING.includes(kind))
          ? await this.creates.causesOf(record.id)
          : []),
        ...(await this.causesBehind()),
      ]),
    ];
    for (const kind of kinds) {
      const event: OfficeEvent = {
        id: randomUUID(),
        kind,
        record: record.id,
        at,
        ...(from !== undefined && { from }),
        ...(to !== undefined && { to }),
        projectIds,
        causes,
      };
      for (const listener of listening) {
        if (!mayBeTold(listener.tool, listener.background.events, event)) continue;
        if (causes.includes(listener.tool.id)) await this.leaveOut(listener);
        else await this.tell(listener, event);
      }
    }
    this.runs.wake();
  }

  /** The answer is the user's, so the tool that asked is told, whatever set it off. */
  private async requestAnswered({
    toolId,
    requestId,
    outcome,
    causes,
    occurredAt,
  }: ShelfToolRequestAnswered): Promise<void> {
    const listener = (await this.tools.listening()).find(({ tool }) => tool.id === toolId);
    if (!listener?.background.events.includes("request.answered")) return;
    await this.tell(listener, {
      // The request's own, so an answer told again after a restart is the same event.
      id: requestId,
      kind: "request.answered",
      record: requestId,
      at: occurredAt,
      ...outcome,
      projectIds: [],
      causes,
    });
    this.runs.wake();
  }

  /**
   * The answer is the person's, so the tool that asked is told, whatever set it off: its open pages
   * when one asked, and its background part too when it declared the event.
   */
  private async questionAnswered({
    toolId,
    questionId,
    byPage,
    ending,
    causes,
    occurredAt,
  }: ShelfToolQuestionAnswered): Promise<void> {
    const listener = (await this.tools.listening()).find(({ tool }) => tool.id === toolId);
    const declared = listener?.background.events.includes("question.answered") ?? false;
    if (!byPage && !declared) return;
    const tool = listener?.tool ?? (await this.tools.find(toolId));
    if (!tool || tool.removed || tool.switchedOff) return;
    const event: OfficeEvent = {
      // The question's own, so an answer told again after a restart is the same event.
      id: questionId,
      kind: "question.answered",
      record: questionId,
      at: occurredAt,
      ...ending,
      projectIds: [],
      causes,
    };
    await this.tellPages(tool.id, event);
    if (declared && this.runsHere({ tool })) await this.background.keep(tool.id, event);
    this.runs.wake();
  }

  /** The tools behind a change a tool makes, or a person in a Thread a tool started. */
  private async causesBehind(): Promise<readonly string[]> {
    const behind = toolBehind();
    if (!behind) return [];
    const { toolId, questionId, causes = [] } = behind;
    return [toolId, ...(questionId === null ? causes : await this.questions.causesOf(questionId))];
  }

  private async tell({ tool }: ListeningTool, event: OfficeEvent): Promise<void> {
    await this.tellPages(tool.id, event);
    if (this.runsHere({ tool })) await this.background.keep(tool.id, event);
  }

  private async tellPages(toolId: string, event: OfficeEvent): Promise<void> {
    const { projectIds: _projectIds, causes, ...told } = event;
    this.toldCauses.told(toolId, causes);
    await this.events.publish(new ShelfToolTold(toolId, told));
  }

  private async leaveOut({ tool }: ListeningTool): Promise<void> {
    if (this.runsHere({ tool })) await this.background.countLeftOut(tool.id);
  }

  private runsHere({ tool }: Pick<ListeningTool, "tool">): boolean {
    return !this.testInstance.on && runsInBackground(tool);
  }

  /** The Projects the record is in; undefined for one no tool reads, such as a Task off the board. */
  private async projectsOf({
    kind,
    id,
  }: Happening["record"]): Promise<readonly string[] | undefined> {
    switch (kind) {
      case "task": {
        const task = await this.work.task(id);
        return task && [task.projectId];
      }
      case "initiative": {
        const initiative = (await this.work.initiatives()).find((each) => each.id === id);
        return initiative?.tasks.map(({ projectId }) => projectId);
      }
      case "idea": {
        const idea = (await this.work.ideas()).find((each) => each.id === id);
        return idea && (idea.projectId === null ? [] : [idea.projectId]);
      }
    }
  }
}
