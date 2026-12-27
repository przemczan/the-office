import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { moveAttachment } from "../domain/attachment-changes.js";
import type { Author, Creator, ToolCreator } from "../domain/author.js";
import { newIdeaProblems, type Idea, type IdeaEdit, type NewIdea } from "../domain/idea.js";
import {
  captureIdea,
  dropIdea,
  editIdea,
  restoreIdea,
  shapeIdeaIntoTask,
  type IdeaTaskShaping,
  type IdeaChange,
} from "../domain/idea-changes.js";
import { IdeaNotFound } from "../domain/idea-not-found.js";
import { captureIdeaPlaced, type IdeaPlacement, type PlacedIdea } from "../domain/idea-placed.js";
import { IdeaRefused } from "../domain/idea-refused.js";
import { orderAfter } from "../domain/manual-order.js";
import {
  historyOf,
  withIdeaEdits,
  type HistoryEntry,
  type RecordEdit,
} from "../domain/record-edits.js";
import type { Task } from "../domain/task.js";
import { changeIdeaByTool, dropIdeaByTool, type ToolIdeaChange } from "../domain/tool-changes.js";
import { IdeaRepository } from "../ports/idea-repository.js";
import { KnownProjects } from "../ports/known-projects.js";
import { RecordEdits } from "../ports/record-edits.js";
import { RoadmapRepository } from "../ports/roadmap-repository.js";
import { WaitRepository } from "../ports/wait-repository.js";

/**
 * The Ideas use cases: captured in seconds, then shaped into a Task or dropped. Each change is
 * saved first and its events published after.
 */
@Injectable()
export class IdeaService {
  constructor(
    private readonly repository: IdeaRepository,
    private readonly projects: KnownProjects,
    private readonly events: EventBus,
    private readonly edits: RecordEdits,
    private readonly waits: WaitRepository,
    private readonly roadmaps: RoadmapRepository,
  ) {}

  /** Why `capture` would refuse the Idea, its Project aside. */
  problemsOf(given: NewIdea): readonly string[] {
    return newIdeaProblems(given);
  }

  /**
   * A new Idea, found while working on the Task `foundWhileWorkingOn` when one is given, which the
   * caller has found to be there. Refuses with every reason, before saving, when the Idea breaks a
   * rule. `id` is given only by a maker that recorded it before, to make it once.
   */
  async capture(
    given: NewIdea,
    capturedBy: Creator,
    foundWhileWorkingOn?: string,
    id: string = randomUUID(),
  ): Promise<Idea> {
    if (given.projectId !== undefined && !(await this.projects.find(given.projectId))) {
      throw new IdeaRefused([...newIdeaProblems(given), unknownProject(given.projectId)]);
    }
    const { idea, event } = captureIdea(id, given, capturedBy, new Date(), foundWhileWorkingOn);
    await this.repository.add(idea);
    await this.events.publish(event);
    return idea;
  }

  /**
   * A new Idea, last in the Roadmap `placement` names and waiting for the Ideas and Initiatives it
   * names (spec 2.1.2, "Capturing into a Roadmap"): all or nothing, refused with every reason, its
   * events published once everything is saved.
   */
  async capturePlaced(
    given: NewIdea,
    placement: IdeaPlacement,
    capturedBy: Author,
    foundWhileWorkingOn?: string,
  ): Promise<PlacedIdea> {
    const projectProblems =
      given.projectId !== undefined && !(await this.projects.find(given.projectId))
        ? [unknownProject(given.projectId)]
        : [];
    const capture = {
      id: randomUUID(),
      given,
      capturedBy,
      capturedAt: new Date(),
      foundWhileWorkingOn,
    };
    const placed = await this.repository.capturePlaced(placement.roadmapId, (held) =>
      captureIdeaPlaced(capture, placement, held, projectProblems),
    );
    const events: DomainEvent[] = [
      placed.captured.event,
      ...(placed.roadmapItem ? [placed.roadmapItem.event] : []),
      ...placed.waits.map(({ event }) => event),
    ];
    for (const event of events) await this.events.publish(event);
    return placed;
  }

  /**
   * Its title, notes and Project, by `by`, each field that changed kept in its History. Refuses with
   * every reason, before saving, when the edit breaks a rule or the Idea is shaped.
   */
  async edit(id: string, given: IdeaEdit, by: Author): Promise<Idea> {
    if (given.projectId !== undefined && !(await this.projects.find(given.projectId))) {
      throw new IdeaRefused([...newIdeaProblems(given), unknownProject(given.projectId)]);
    }
    return this.update(id, (idea) => withIdeaEdits(editIdea(idea, given, new Date()), idea, by));
  }

  /**
   * The Idea's History, oldest first: its capture, the edits of its fields, the removals of its Attachments, the
   * changes of its waits and its moves into and out of a Roadmap, each with who made it.
   */
  async history(id: string): Promise<readonly HistoryEntry[]> {
    const { capturedAt, capturedBy } = await this.read(id);
    const record = { kind: "idea", id } as const;
    const [edits, removals, waitChanges, roadmapChanges] = await Promise.all([
      this.edits.of(record),
      this.edits.attachmentRemovalsOf(record),
      this.waits.changesOf(id),
      this.roadmaps.changesOf(id),
    ]);
    return [
      { kind: "captured", at: capturedAt, by: capturedBy },
      ...historyOf([], edits, removals, [], [], [], [], [], waitChanges, roadmapChanges),
    ];
  }

  /** The Idea's kept edits, oldest first, each with who made it. */
  async editsOf(id: string): Promise<readonly RecordEdit[]> {
    return this.edits.of({ kind: "idea", id });
  }

  async list(): Promise<readonly Idea[]> {
    return this.repository.list();
  }

  async read(id: string): Promise<Idea> {
    const idea = await this.repository.find(id);
    if (!idea) throw new IdeaNotFound(id);
    return idea;
  }

  /**
   * Makes the Idea a Task in Backlog in the Project, of the Kind given (a Feature by default), with
   * no Pipeline yet, last on the board; the Idea's Attachments move to the Task.
   */
  async shape(
    id: string,
    projectId: string,
    shapedBy: Author,
    given: Pick<IdeaTaskShaping, "kind" | "description"> = {},
  ): Promise<Task> {
    if (!(await this.projects.find(projectId))) throw new IdeaRefused([unknownProject(projectId)]);
    const taskId = randomUUID();
    const shaped = await this.repository.shape(id, (idea, attachments, takenOrders) => ({
      ...shapeIdeaIntoTask(
        idea,
        { id: taskId, projectId, ...given },
        { order: orderAfter(takenOrders), createdBy: shapedBy },
        new Date(),
      ),
      moves: attachments.map((attachment) => moveAttachment(attachment, { kind: "task", taskId })),
    }));
    const events: DomainEvent[] = [
      shaped.taskCreated.event,
      shaped.ideaShaped.event,
      ...shaped.moves.map((move) => move.event),
      ...(shaped.waitsChanged ? [shaped.waitsChanged] : []),
      ...(shaped.roadmapChanged ? [shaped.roadmapChanged] : []),
    ];
    for (const event of events) await this.events.publish(event);
    return shaped.taskCreated.task;
  }

  /** Drops the Idea, by `by`, kept in its History. */
  async drop(id: string, by: Author): Promise<Idea> {
    return this.update(id, (idea) => withIdeaEdits(dropIdea(idea, new Date()), idea, by));
  }

  /**
   * What a Shelf tool changes of the Idea, only while it is new (spec 2.19.1, "Changing work"), kept
   * in its History as the tool's. Throws `ChangedSince` when a field isn't as the tool read it.
   */
  async changeByTool(id: string, change: ToolIdeaChange, tool: ToolCreator): Promise<Idea> {
    return this.update(id, (idea) => changeIdeaByTool(idea, change, tool, new Date()));
  }

  /** The Idea as it is, refused as `changeByTool` would refuse the change now; it saves nothing. */
  async checkChangeByTool(id: string, change: ToolIdeaChange, tool: ToolCreator): Promise<Idea> {
    const idea = await this.read(id);
    changeIdeaByTool(idea, change, tool, new Date());
    return idea;
  }

  /** Drops the Idea for a Shelf tool, only while it is new. */
  async dropByTool(id: string, tool: ToolCreator): Promise<Idea> {
    return this.update(id, (idea) => dropIdeaByTool(idea, tool, new Date()));
  }

  /** The Idea as it is, refused as `dropByTool` would refuse its drop now. */
  async checkDropByTool(id: string, tool: ToolCreator): Promise<Idea> {
    const idea = await this.read(id);
    dropIdeaByTool(idea, tool, new Date());
    return idea;
  }

  async restore(id: string): Promise<Idea> {
    return this.update(id, restoreIdea);
  }

  private async update<Event extends DomainEvent>(
    id: string,
    change: (idea: Idea) => IdeaChange<Event> | undefined,
  ): Promise<Idea> {
    const { idea, event } = await this.repository.update(id, change);
    if (event) await this.events.publish(event);
    return idea;
  }
}

function unknownProject(projectId: string): string {
  return `There is no Project "${projectId}".`;
}
