import type { Action, Project, ProjectFeature } from "@the-office/contracts";
import { useState, type ReactNode } from "react";
import { OnboardingBlock } from "../onboarding-block.tsx";
import { PublishABranchDialog } from "../../../shell/work/publish-a-branch-dialog.tsx";
import { useOpenProject } from "../project-page.tsx";
import { WorkBlock } from "../work-block.tsx";
import { RunWindow } from "../actions/run-window.tsx";
import { ActionsTile } from "./actions-tile.tsx";
import { CiTile, PullRequestsTile, RemoteSignInTile } from "./code-host-tiles.tsx";
import { EnvironmentTile, TestInstancesTile } from "./environment-tiles.tsx";
import { InstalledAppsTile } from "./installed-apps-tile.tsx";
import {
  OVERVIEW_LANES,
  useLaneCount,
  type OverviewLanes,
  type OverviewTileKey,
} from "./overview-lanes.ts";
import { RoutinesTile } from "./routines-tile.tsx";
import { IdeasTile, InitiativesTile, RecentActivityTile } from "./work-record-tiles.tsx";
import "./overview.css";

interface TileProps {
  readonly project: Project;
  readonly onRun: (action: Action) => void;
  readonly onPublish: () => void;
}

interface Tile {
  readonly Tile: (props: TileProps) => ReactNode;
  /** The feature switch it hides with, as the Project's tabs do. */
  readonly feature?: ProjectFeature;
}

/** Onboarding and Work are blocks of their own, here a tile like the others. */
function inTile(block: (project: Project) => ReactNode): Tile["Tile"] {
  return ({ project }) => <div className="project-overview-tile">{block(project)}</div>;
}

/** Every tile by the key `OVERVIEW_LANES` places it by. */
const TILES: Readonly<Record<OverviewTileKey, Tile>> = {
  actions: { Tile: ActionsTile, feature: "actions" },
  routines: { Tile: RoutinesTile },
  onboarding: { Tile: inTile((project) => <OnboardingBlock project={project} />) },
  work: { Tile: inTile((project) => <WorkBlock project={project} />) },
  initiatives: { Tile: InitiativesTile },
  ideas: { Tile: IdeasTile },
  ci: { Tile: CiTile },
  "pull-requests": { Tile: PullRequestsTile },
  "test-instances": { Tile: TestInstancesTile, feature: "test-targets" },
  "installed-apps": { Tile: InstalledAppsTile },
  environment: { Tile: EnvironmentTile },
  "remote-sign-in": { Tile: RemoteSignInTile },
  "recent-activity": { Tile: RecentActivityTile },
};

/** The Project's lanes: `lanes` without the tiles whose feature is switched off. */
export function lanesOf(project: Project, lanes: OverviewLanes): OverviewLanes {
  return lanes.map((lane) =>
    lane.filter((key) => {
      const { feature } = TILES[key];
      return feature === undefined || project.features[feature];
    }),
  );
}

/**
 * The Project's Overview, a dashboard of how it stands: tiles in lanes (equal columns, each a
 * stack of its own), each linking to where its details live and refreshing from its own events.
 */
export function ProjectOverviewSection(): ReactNode {
  return <ProjectOverview project={useOpenProject()} />;
}

export function ProjectOverview({ project }: { readonly project: Project }): ReactNode {
  const laneCount = useLaneCount();
  const lanes = laneCount === undefined ? [] : lanesOf(project, OVERVIEW_LANES[laneCount]);
  // Held here, above the lanes: crossing a breakpoint re-parents the tiles, which would close them.
  const [running, setRunning] = useState<Action>();
  const [publishing, setPublishing] = useState(false);
  return (
    <div className="project-overview">
      <div
        className="project-overview-lanes"
        style={{ gridTemplateColumns: `repeat(${Math.max(lanes.length, 1)}, minmax(0, 1fr))` }}
      >
        {lanes.map((lane, position) => (
          // By position: a lane's tiles change with a feature switch, which mustn't remount the rest.
          <div key={position} className="project-overview-lane">
            {lane.map((key) => {
              const { Tile } = TILES[key];
              return (
                <Tile
                  key={key}
                  project={project}
                  onRun={setRunning}
                  onPublish={() => setPublishing(true)}
                />
              );
            })}
          </div>
        ))}
      </div>
      {running && (
        <RunWindow project={project} action={running} onClose={() => setRunning(undefined)} />
      )}
      {publishing && (
        <PublishABranchDialog
          presetProjectId={project.id}
          lockedProject
          onClose={() => setPublishing(false)}
        />
      )}
    </div>
  );
}
