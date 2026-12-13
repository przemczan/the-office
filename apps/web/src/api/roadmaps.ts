import { queryOptions, useQuery } from "@tanstack/react-query";
import {
  ADD_TO_ROADMAP_ACTION,
  ARCHIVE_ROADMAP_ACTION,
  CHANGE_ROADMAP_ACTION,
  CREATE_ROADMAP_ACTION,
  RESTORE_ROADMAP_ACTION,
  roadmapListSchema,
  roadmapSchema,
  TAKE_OUT_OF_ROADMAP_ACTION,
  type NewRoadmap,
  type Roadmap,
  type RoadmapChange,
  type RoadmapList,
  type RoadmapSummary,
} from "@the-office/contracts";
import { callOfficeAction, getFromApi } from "./api-client.ts";

/**
 * Every Roadmap and each one's page: under one key, as an item's state, waits and Tasks change
 * what both show. The work events read it again (`workEventInvalidations` in work.ts).
 */
export const ROADMAPS = ["roadmaps"] as const;

export const roadmapQueries = {
  /** Every Roadmap, archived ones too, the one made last first (spec 2.1.7). */
  list: () =>
    queryOptions({
      queryKey: ROADMAPS,
      queryFn: ({ signal }): Promise<RoadmapList> =>
        getFromApi("/roadmaps", roadmapListSchema, signal),
    }),
  /** A Roadmap with its items in the order they can be done; 404 for an unknown id. */
  one: (id: string) =>
    queryOptions({
      queryKey: [...ROADMAPS, id],
      queryFn: ({ signal }): Promise<Roadmap> =>
        getFromApi(`/roadmaps/${encodeURIComponent(id)}`, roadmapSchema, signal),
    }),
};

const NO_ROADMAPS: readonly RoadmapSummary[] = [];

/** Every Roadmap as the list reads it, none while it loads or can't be read. */
export function useRoadmaps(): readonly RoadmapSummary[] {
  return useQuery(roadmapQueries.list()).data?.roadmaps ?? NO_ROADMAPS;
}

/** The Roadmap that holds the Idea or Initiative with `recordId`, if any (an item is in one at most). */
export function roadmapHolding(
  roadmaps: readonly RoadmapSummary[],
  recordId: string,
): RoadmapSummary | undefined {
  return roadmaps.find(({ items }) => items.some(({ id }) => id === recordId));
}

/** The Roadmap that holds the record, from the Roadmaps list the work events keep current. */
export function useRoadmapHolding(recordId: string): RoadmapSummary | undefined {
  return roadmapHolding(useRoadmaps(), recordId);
}

export function createRoadmap(roadmap: NewRoadmap): Promise<Roadmap> {
  return callOfficeAction(CREATE_ROADMAP_ACTION, roadmap);
}

/** Only the fields given change. */
export function changeRoadmap(roadmapId: string, change: RoadmapChange): Promise<Roadmap> {
  return callOfficeAction(CHANGE_ROADMAP_ACTION, { roadmapId, ...change });
}

export function archiveRoadmap(roadmapId: string): Promise<Roadmap> {
  return callOfficeAction(ARCHIVE_ROADMAP_ACTION, { roadmapId });
}

export function restoreRoadmap(roadmapId: string): Promise<Roadmap> {
  return callOfficeAction(RESTORE_ROADMAP_ACTION, { roadmapId });
}

/** The Idea or Initiative joins the Roadmap; refused for one in another Roadmap, and more. */
export function addToRoadmap(roadmapId: string, itemId: string): Promise<Roadmap> {
  return callOfficeAction(ADD_TO_ROADMAP_ACTION, { roadmapId, itemId });
}

/** The item leaves the Roadmap it is in; answers that Roadmap. */
export function takeOutOfRoadmap(itemId: string): Promise<Roadmap> {
  return callOfficeAction(TAKE_OUT_OF_ROADMAP_ACTION, { itemId });
}
