import { useSyncExternalStore } from "react";

/** The pane's widths (the Project page's `page` container) from which the Overview has more lanes. */
export const THREE_LANES_FROM_PX = 1080;
export const TWO_LANES_FROM_PX = 665;

export type LaneCount = 1 | 2 | 3;

/** The Overview's tiles, by the key the lanes place them by. */
export type OverviewTileKey =
  | "actions"
  | "routines"
  | "installed-apps"
  | "onboarding"
  | "work"
  | "initiatives"
  | "ideas"
  | "ci"
  | "pull-requests"
  | "test-instances"
  | "environment"
  | "remote-sign-in"
  | "recent-activity";

/** Each lane's tiles, top to bottom. */
export type OverviewLanes = readonly (readonly OverviewTileKey[])[];

/**
 * The Overview's tiles lane by lane for each lane count (screens/project-page.md#overview).
 * Every tile stands once in every count.
 */
export const OVERVIEW_LANES: Readonly<Record<LaneCount, OverviewLanes>> = {
  3: [
    ["work", "initiatives", "ideas"],
    ["actions", "routines", "installed-apps", "test-instances", "ci", "pull-requests"],
    ["onboarding", "environment", "remote-sign-in", "recent-activity"],
  ],
  2: [
    ["work", "initiatives", "ideas", "recent-activity"],
    [
      "onboarding",
      "actions",
      "routines",
      "installed-apps",
      "test-instances",
      "ci",
      "pull-requests",
      "environment",
      "remote-sign-in",
    ],
  ],
  1: [
    [
      "onboarding",
      "work",
      "actions",
      "routines",
      "installed-apps",
      "initiatives",
      "ideas",
      "test-instances",
      "ci",
      "pull-requests",
      "environment",
      "remote-sign-in",
      "recent-activity",
    ],
  ],
};

export function laneCountOf(paneWidthPx: number): LaneCount {
  if (paneWidthPx >= THREE_LANES_FROM_PX) return 3;
  return paneWidthPx >= TWO_LANES_FROM_PX ? 2 : 1;
}

/** The pane the Overview stands in; a container query can restyle a tile but not move it to another lane. */
function paneElement(): Element | null {
  return document.querySelector(".project-page");
}

/**
 * How many lanes the Project page's pane has room for, as the pane is resized; undefined on the
 * page's first render, whose pane isn't in the document yet. React renders again with the count
 * before the browser paints. Never a guess: tiles placed by a wrong count move to other lanes right
 * after, which mounts each anew, cancelling its reads and sending them again.
 */
export function useLaneCount(): LaneCount | undefined {
  return useSyncExternalStore(subscribeToPaneWidth, currentLaneCount);
}

function subscribeToPaneWidth(changed: () => void): () => void {
  const pane = paneElement();
  if (!pane || typeof ResizeObserver === "undefined") return () => undefined;
  const resizing = new ResizeObserver(changed);
  resizing.observe(pane);
  return () => resizing.disconnect();
}

function currentLaneCount(): LaneCount | undefined {
  const pane = paneElement();
  return pane ? laneCountOf(pane.clientWidth) : undefined;
}
