import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { Author } from "../domain/author.js";
import {
  RoadmapNotFound,
  type HeldRoadmap,
  type Roadmap,
  type RoadmapFields,
} from "../domain/roadmap.js";
import {
  archiveRoadmap,
  changeRoadmap,
  createRoadmap,
  restoreRoadmap,
} from "../domain/roadmap-changes.js";
import {
  roadmapView,
  type RoadmapProgress,
  type RoadmapRead,
  type RoadmapView,
} from "../domain/roadmap-view.js";
import type { WaitRecord } from "../domain/waits-for.js";
import { KnownProjects } from "../ports/known-projects.js";
import { RoadmapRepository, type RoadmapUpdate } from "../ports/roadmap-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { WaitRepository, type EveryWait } from "../ports/wait-repository.js";

export type { RoadmapRead } from "../domain/roadmap-view.js";

/**
 * Roadmaps (spec 2.1.7): each change saved first, its event published after; each read gives the
 * items' states and order from the items' own states and their waits, nothing stored.
 */
@Injectable()
export class RoadmapService {
  constructor(
    private readonly repository: RoadmapRepository,
    private readonly waits: WaitRepository,
    private readonly tasks: TaskRepository,
    private readonly projects: KnownProjects,
    private readonly events: EventBus,
  ) {}

  /** A new Roadmap; refused with RoadmapRefused and every reason. */
  async create(fields: RoadmapFields, by: Author): Promise<RoadmapRead> {
    const { roadmap, event } = createRoadmap(
      randomUUID(),
      fields,
      await this.knownOf(fields.projectIds),
      by,
      new Date(),
    );
    await this.repository.add(roadmap);
    await this.events.publish(event);
    return this.readHeld({ roadmap, items: [] });
  }

  /** The Roadmap's name, goal or Projects, those given; refused while it is archived. */
  async change(
    id: string,
    { name, goal, projectIds }: Partial<RoadmapFields>,
  ): Promise<RoadmapRead> {
    const given: Partial<RoadmapFields> = {
      ...(name !== undefined && { name }),
      ...(goal !== undefined && { goal }),
      ...(projectIds !== undefined && { projectIds }),
    };
    const known = await this.knownOf(projectIds ?? []);
    return this.updated(
      await this.repository.update(id, ({ roadmap }) =>
        changeRoadmap(roadmap, given, known, new Date()),
      ),
    );
  }

  /** Archives the Roadmap, keeping its items; nothing changes when it already is. */
  async archive(id: string, by: Author): Promise<RoadmapRead> {
    return this.updated(
      await this.repository.update(id, ({ roadmap }) => archiveRoadmap(roadmap, by, new Date())),
    );
  }

  /** Brings an archived Roadmap back; nothing changes when it isn't archived. */
  async restore(id: string, by: Author): Promise<RoadmapRead> {
    return this.updated(
      await this.repository.update(id, ({ roadmap }) => restoreRoadmap(roadmap, by, new Date())),
    );
  }

  /** Adds the Idea or Initiative to the Roadmap; refused with RoadmapRefused and the reason. */
  async addItem(roadmapId: string, recordId: string, by: Author): Promise<RoadmapRead> {
    const moved = await this.repository.addItem(roadmapId, recordId, by, new Date());
    await this.events.publish(moved.event);
    return this.readHeld(moved.held);
  }

  /** Takes the Idea or Initiative out of the Roadmap holding it, answering that Roadmap. */
  async takeOut(recordId: string, by: Author): Promise<RoadmapRead> {
    const moved = await this.repository.takeOut(recordId, by, new Date());
    await this.events.publish(moved.event);
    return this.readHeld(moved.held);
  }

  /** Every Roadmap, archived ones too, the one made last first, with one read of every wait. */
  async list(): Promise<readonly RoadmapRead[]> {
    const held = await this.repository.list();
    const records = await this.recordsFor(held);
    return held.map(({ roadmap, items }) => ({
      roadmap,
      view: roadmapView(items, records.waits, records.records),
      tasks: new Map(),
    }));
  }

  /** The Roadmap with its items in order; throws RoadmapNotFound for no such Roadmap. */
  async read(id: string): Promise<RoadmapRead> {
    const held = await this.repository.find(id);
    if (!held) throw new RoadmapNotFound(id);
    return this.readHeld(held);
  }

  /** The Roadmap alone, without its items' states; throws RoadmapNotFound for no such Roadmap. */
  async find(id: string): Promise<Roadmap> {
    const held = await this.repository.find(id);
    if (!held) throw new RoadmapNotFound(id);
    return held.roadmap;
  }

  /** The Roadmap holding the Idea or Initiative, if any. */
  holderOf(recordId: string): Promise<Roadmap | undefined> {
    return this.repository.holderOf(recordId);
  }

  private async updated({ held, event }: RoadmapUpdate): Promise<RoadmapRead> {
    if (event) await this.events.publish(event);
    return this.readHeld(held);
  }

  private async readHeld(held: HeldRoadmap): Promise<RoadmapRead> {
    const { waits, records } = await this.recordsFor([held]);
    const view = roadmapView(held.items, waits, records);
    return { roadmap: held.roadmap, view, tasks: await this.tasksOf(view) };
  }

  /** Every wait, with the records they and the Roadmaps' items name. */
  private async recordsFor(held: readonly HeldRoadmap[]): Promise<EveryWait> {
    const { waits, records } = await this.waits.all();
    const missing = [
      ...new Set(held.flatMap(({ items }) => items.map(({ record }) => record.id))),
    ].filter((id) => !records.has(id));
    if (missing.length === 0) return { waits, records };
    const more = await this.waits.records(missing);
    return { waits, records: new Map<string, WaitRecord>([...records, ...more]) };
  }

  /** Each active Initiative's Tasks Done of those not Dropped, from one read of their Tasks. */
  private async tasksOf(view: RoadmapView): Promise<ReadonlyMap<string, RoadmapProgress>> {
    const active = view.items
      .filter(({ record }) => record.kind === "initiative" && record.state === "active")
      .map(({ record }) => record.id);
    if (active.length === 0) return new Map();
    const progress = new Map<string, RoadmapProgress>(
      active.map((id) => [id, { done: 0, counted: 0 }]),
    );
    for (const { initiativeId, state } of await this.tasks.inInitiatives(active)) {
      const counts = initiativeId === undefined ? undefined : progress.get(initiativeId);
      if (initiativeId === undefined || !counts || state === "dropped") continue;
      progress.set(initiativeId, {
        done: counts.done + (state === "done" ? 1 : 0),
        counted: counts.counted + 1,
      });
    }
    return progress;
  }

  /** The Projects among `projectIds` The Office has. */
  private async knownOf(projectIds: readonly string[]): Promise<ReadonlySet<string>> {
    const known = await Promise.all(
      [...new Set(projectIds)].map(async (id) => ((await this.projects.find(id)) ? [id] : [])),
    );
    return new Set(known.flat());
  }
}
