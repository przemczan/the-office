import { Link } from "@tanstack/react-router";
import type { Decision, Initiative, Project, TaskSummary } from "@the-office/contracts";
import { useMemo, type ReactNode } from "react";
import { ProjectMark } from "../../shell/project-mark.tsx";
import { TaskStateBadge } from "../../shell/work/task-state-badge.tsx";
import { planningStepNoteOf } from "./initiative-planning-words.ts";
import { ordinaryTasksOf, outsideWords, taskGraph } from "./initiative-words.ts";
import { WaitGraph, type WaitGraphNodeProps } from "./wait-graph.tsx";
import type { WaitGraphLineKind, WaitGraphNode } from "./wait-graph-layout.ts";

const LINE_WORDS: Readonly<Record<WaitGraphLineKind, string>> = {
  waits: "must be Done first",
  done: "its blocker is Done",
  outside: "from outside this Initiative",
};

/**
 * The Initiative's Tasks as a wait graph: an arrow meaning "must be Done first", and blockers from
 * outside the Initiative dashed. While the Initiative is planned (Plan the Initiative), each of its
 * Tasks says how far its planning is, Waiting for your answer while a Decision on it is open.
 */
export function TaskGraph({
  initiative,
  tasks,
  openDecisions,
  initiatives,
  projects,
}: {
  readonly initiative: Initiative;
  /** Every Task, as read: the graph is laid out again only when they change. */
  readonly tasks: readonly TaskSummary[];
  /** The Decisions waiting on the user, `GET /decisions/open`. */
  readonly openDecisions: readonly Decision[];
  readonly initiatives: readonly Initiative[] | undefined;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const graph = useMemo(
    () => taskGraph(ordinaryTasksOf(initiative, tasks), tasks),
    [initiative, tasks],
  );
  return (
    <WaitGraph
      graph={graph}
      label="Task graph"
      lineWords={LINE_WORDS}
      renderNode={(node, nodeProps) => (
        <TaskNode
          node={node}
          nodeProps={nodeProps}
          initiative={initiative}
          openDecisions={openDecisions}
          initiatives={initiatives}
          projects={projects}
        />
      )}
    />
  );
}

function TaskNode({
  node: { item: task, outside },
  nodeProps,
  initiative,
  openDecisions,
  initiatives,
  projects,
}: {
  readonly node: WaitGraphNode<TaskSummary>;
  readonly nodeProps: WaitGraphNodeProps;
  readonly initiative: Initiative;
  readonly openDecisions: readonly Decision[];
  readonly initiatives: readonly Initiative[] | undefined;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const project = projects?.find(({ id }) => id === task.projectId);
  const stepNote = outside ? undefined : planningStepNoteOf(initiative, task, openDecisions);
  return (
    <Link to="/tasks/$taskId" params={{ taskId: task.id }} {...nodeProps}>
      <span className="wait-graph-node-title">
        {project && <ProjectMark project={project} />}
        {task.title}
      </span>
      <span className="wait-graph-node-sub">
        <TaskStateBadge state={task.state} />
        {outside && <span>{outsideWords(task, initiatives)}</span>}
        {stepNote && <span className="wait-graph-node-step">{stepNote}</span>}
      </span>
    </Link>
  );
}
