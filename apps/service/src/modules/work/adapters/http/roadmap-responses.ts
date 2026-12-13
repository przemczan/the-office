import type {
  Roadmap as RoadmapResponse,
  RoadmapItem as RoadmapItemResponse,
  RoadmapList as RoadmapListResponse,
  RoadmapSummary as RoadmapSummaryResponse,
} from "@the-office/contracts";
import type { RoadmapRead } from "../../application/roadmap-service.js";
import { stateChangeCauseWords } from "../../domain/state-change.js";
import type { RoadmapViewItem } from "../../domain/roadmap-view.js";

/** GET /roadmaps: every Roadmap with its counts and the records it holds. */
export function toRoadmapListResponse(reads: readonly RoadmapRead[]): RoadmapListResponse {
  return { roadmaps: reads.map(toRoadmapSummaryResponse) };
}

/** A Roadmap as its list reads it; who made it worded as a record words it after "by". */
export function toRoadmapSummaryResponse(read: RoadmapRead): RoadmapSummaryResponse {
  return {
    ...roadmapFields(read),
    items: read.view.items.map(({ record }) => ({ kind: record.kind, id: record.id })),
  };
}

/** GET /roadmaps/:id and every Roadmap action's answer: the items in dependency order. */
export function toRoadmapResponse(read: RoadmapRead): RoadmapResponse {
  return {
    ...roadmapFields(read),
    items: read.view.items.map((item) => toRoadmapItemResponse(item, read.tasks)),
  };
}

function roadmapFields({ roadmap, view }: RoadmapRead): Omit<RoadmapSummaryResponse, "items"> {
  return {
    id: roadmap.id,
    name: roadmap.name,
    goal: roadmap.goal,
    projectIds: [...roadmap.projectIds],
    createdAt: roadmap.createdAt.toISOString(),
    createdBy: stateChangeCauseWords(roadmap.createdBy),
    archivedAt: roadmap.archivedAt?.toISOString() ?? null,
    progress: { ...view.progress },
    readyToShape: view.readyToShape,
    waiting: view.waiting,
  };
}

function toRoadmapItemResponse(
  { item, record, state, waitingWhile, waitsFor }: RoadmapViewItem,
  tasks: RoadmapRead["tasks"],
): RoadmapItemResponse {
  const progress = tasks.get(record.id);
  return {
    kind: record.kind,
    id: record.id,
    name: record.name,
    projectIds: [...record.projectIds],
    state,
    waitingWhile: waitingWhile ?? null,
    tasks: progress ? { ...progress } : null,
    waitsFor: waitsFor.map((wait) => ({
      kind: wait.record.kind,
      id: wait.record.id,
      name: wait.record.name,
      standing: wait.standing,
      inThisRoadmap: wait.inThisRoadmap,
    })),
    addedAt: item.addedAt.toISOString(),
  };
}
