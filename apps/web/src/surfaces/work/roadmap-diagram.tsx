import type { Project, Roadmap, RoadmapItem, RoadmapItemWait } from "@the-office/contracts";
import { Badge, Icon } from "@the-office/ui";
import { useMemo, type ReactNode } from "react";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { RoadmapItemMenu } from "./roadmap-item-menu.tsx";
import { RecordLink } from "./roadmap-parts.tsx";
import {
  ITEM_STATE_MARKS,
  itemStateWords,
  itemTasksWords,
  ROADMAP_LINE_WORDS,
  roadmapWaitGraph,
  type ItemStateMark,
  type RoadmapGraphRecord,
} from "./roadmap-words.ts";
import { WaitGraph, type WaitGraphNodeProps } from "./wait-graph.tsx";

/** The Diagram's label, the accessible name of its graph. */
export const ROADMAP_DIAGRAM_LABEL = "Roadmap diagram";

/**
 * The Roadmap's Ideas and Initiatives as a wait graph (spec screens/roadmaps.md, "Diagram"), with
 * the records from outside it they wait for; each node a link to its Idea or Initiative, and each
 * item's node its More menu while the Roadmap isn't archived.
 */
export function RoadmapDiagram({
  roadmap,
  projects,
}: {
  readonly roadmap: Roadmap;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const graph = useMemo(() => roadmapWaitGraph(roadmap), [roadmap]);
  return (
    <WaitGraph
      graph={graph}
      label={ROADMAP_DIAGRAM_LABEL}
      lineWords={ROADMAP_LINE_WORDS}
      renderNode={({ item: record }, nodeProps) => (
        <RecordNode record={record} roadmap={roadmap} nodeProps={nodeProps} projects={projects} />
      )}
    />
  );
}

function RecordNode({
  record,
  roadmap,
  nodeProps,
  projects,
}: {
  readonly record: RoadmapGraphRecord;
  readonly roadmap: Roadmap;
  readonly nodeProps: WaitGraphNodeProps;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  return record.outside ? (
    <OutsideNode record={record.record} nodeProps={nodeProps} />
  ) : (
    <ItemNode item={record.item} roadmap={roadmap} nodeProps={nodeProps} projects={projects} />
  );
}

/**
 * An item: its kind, name, Projects or Office-wide, state badge and an Active Initiative's Tasks,
 * all one link, with its More menu beside the link rather than inside it, so the menu never follows
 * the link.
 */
function ItemNode({
  item,
  roadmap,
  nodeProps,
  projects,
}: {
  readonly item: RoadmapItem;
  readonly roadmap: Roadmap;
  readonly nodeProps: WaitGraphNodeProps;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const dropped = item.state === "dropped";
  const withMenu = roadmap.archivedAt === null;
  const tasks = itemTasksWords(item);
  return (
    <div
      {...nodeProps}
      className={[
        nodeProps.className,
        "roadmap-node",
        dropped && "dropped",
        withMenu && "with-menu",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <RecordLink kind={item.kind} id={item.id} className="roadmap-node-link">
        <NodeTitle kind={item.kind}>{dropped ? <s>{item.name}</s> : item.name}</NodeTitle>
        <span className="wait-graph-node-sub roadmap-node-chips">
          {item.projectIds.length === 0 ? (
            <ProjectChip projectId={null} projects={projects} />
          ) : (
            item.projectIds.map((projectId) => (
              <ProjectChip key={projectId} projectId={projectId} projects={projects} />
            ))
          )}
        </span>
        <span className="wait-graph-node-sub">
          <StateBadge mark={ITEM_STATE_MARKS[item.state]} words={itemStateWords(item)} />
          {tasks && <span>{tasks}</span>}
        </span>
      </RecordLink>
      {withMenu && <RoadmapItemMenu item={item} roadmap={roadmap} className="roadmap-node-menu" />}
    </div>
  );
}

/**
 * A record from outside the Roadmap: its kind, name, "outside this Roadmap", and Done or Dropped
 * when it is one; a holding one has no badge, as the Roadmap doesn't read its state.
 */
function OutsideNode({
  record,
  nodeProps,
}: {
  readonly record: RoadmapItemWait;
  readonly nodeProps: WaitGraphNodeProps;
}): ReactNode {
  return (
    <RecordLink kind={record.kind} id={record.id} {...nodeProps}>
      <NodeTitle kind={record.kind}>
        {record.standing === "dropped" ? <s>{record.name}</s> : record.name}
      </NodeTitle>
      <span className="wait-graph-node-sub">
        {record.standing !== "holding" && (
          <StateBadge
            mark={ITEM_STATE_MARKS[record.standing]}
            words={ITEM_STATE_MARKS[record.standing].name}
          />
        )}
        <span>outside this Roadmap</span>
      </span>
    </RecordLink>
  );
}

function NodeTitle({
  kind,
  children,
}: {
  readonly kind: RoadmapItem["kind"];
  readonly children: ReactNode;
}): ReactNode {
  return (
    <span className="wait-graph-node-title roadmap-node-title">
      <Icon name={kind === "idea" ? "lightbulb" : "flag"} size={14} />
      <span>{children}</span>
    </span>
  );
}

function StateBadge({
  mark,
  words,
}: {
  readonly mark: ItemStateMark;
  readonly words: string;
}): ReactNode {
  return (
    <Badge tone={mark.tone} size="sm">
      {mark.icon && <Icon name={mark.icon} size={11} />}
      {words}
    </Badge>
  );
}
