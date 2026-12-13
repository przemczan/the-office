import type { Idea, Initiative, Roadmap, RoadmapItem, RoadmapSummary } from "@the-office/contracts";

/** An id for the n-th record of a test. */
export const rid = (n: number): string =>
  `5a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c${String(n).padStart(2, "0")}`;

export function aRoadmapSummary(n: number, fields: Partial<RoadmapSummary> = {}): RoadmapSummary {
  return {
    id: rid(n),
    name: `Roadmap ${n}`,
    goal: `Goal ${n}`,
    projectIds: ["billing"],
    createdAt: "2026-11-10T09:00:00.000Z",
    createdBy: "the user Ann Lee",
    archivedAt: null,
    progress: { done: 0, counted: 0 },
    readyToShape: 0,
    waiting: 0,
    items: [],
    ...fields,
  };
}

export function anItem(
  n: number,
  fields: Partial<RoadmapItem> & Pick<RoadmapItem, "state">,
): RoadmapItem {
  return {
    kind: "initiative",
    id: rid(n),
    name: `Item ${n}`,
    projectIds: ["billing"],
    waitingWhile: null,
    tasks: null,
    waitsFor: [],
    addedAt: "2026-11-11T09:00:00.000Z",
    ...fields,
  };
}

export function aRoadmap(
  n: number,
  items: readonly RoadmapItem[],
  fields: Partial<Omit<Roadmap, "items">> = {},
): Roadmap {
  return { ...aRoadmapSummary(n, fields), items: [...items] };
}

/** The list's summary of a Roadmap, its items as refs. */
export function summaryOf(roadmap: Roadmap): RoadmapSummary {
  return { ...roadmap, items: roadmap.items.map(({ kind, id }) => ({ kind, id })) };
}

export function anIdea(n: number, fields: Partial<Idea> = {}): Idea {
  return {
    id: rid(n),
    title: `Idea ${n}`,
    notes: "",
    projectId: null,
    state: "new",
    taskId: null,
    initiativeId: null,
    foundWhileWorkingOn: null,
    capturedBy: { kind: "user", user: null },
    capturedAt: "2026-11-10T09:00:00.000Z",
    droppedAt: null,
    ...fields,
  } as Idea;
}

export function anInitiative(n: number, fields: Partial<Initiative> = {}): Initiative {
  return {
    id: rid(n),
    name: `Initiative ${n}`,
    outcome: "",
    state: "active",
    originIdeaId: null,
    projectIds: ["billing"],
    createdBy: { kind: "user", user: null },
    createdAt: "2026-11-10T09:00:00.000Z",
    endedAt: null,
    archivedAt: null,
    pausedAt: null,
    planningThreadId: null,
    autoMode: false,
    pipelines: [],
    shortName: null,
    engineOverride: null,
    branches: [],
    ...fields,
  };
}
