import type { EngineId, Project, ProjectStandIns } from "@the-office/contracts";
import {
  placeProjectStandInEngine,
  removeProjectStandInEngine,
  useProjectStandInEngines,
} from "../../api/projects.ts";

/** One change of a Project's own Stand-in Engines, saved on its own (spec 5.4.6). */
export type StandInChange =
  | { readonly kind: "use-own-list"; readonly useOwnList: boolean }
  | { readonly kind: "place"; readonly engineId: EngineId; readonly after: EngineId | null }
  | { readonly kind: "remove"; readonly engineId: EngineId };

/** Sends the change as its own request; the answer is the Project saved. */
export function saveStandInChange(projectId: string, change: StandInChange): Promise<Project> {
  switch (change.kind) {
    case "use-own-list":
      return useProjectStandInEngines(projectId, change.useOwnList);
    case "place":
      return placeProjectStandInEngine(projectId, change.engineId, change.after);
    case "remove":
      return removeProjectStandInEngine(projectId, change.engineId);
  }
}

/**
 * The Stand-in Engines as they read once `change` is made over `standIns`, as the service makes it:
 * what the Engine card shows while the change is being saved, over whatever the Project was read as
 * meanwhile. A placing after an engine the list doesn't have changes nothing here: the service
 * refuses it.
 */
export function standInsAfter(standIns: ProjectStandIns, change: StandInChange): ProjectStandIns {
  switch (change.kind) {
    case "use-own-list":
      return { ...standIns, useOwnList: change.useOwnList };
    case "remove":
      return {
        ...standIns,
        engineIds: standIns.engineIds.filter((each) => each !== change.engineId),
      };
    case "place": {
      const others = standIns.engineIds.filter((each) => each !== change.engineId);
      const at = change.after === null ? -1 : others.indexOf(change.after);
      if (change.after !== null && at < 0) return standIns;
      return {
        ...standIns,
        engineIds: [...others.slice(0, at + 1), change.engineId, ...others.slice(at + 1)],
      };
    }
  }
}
