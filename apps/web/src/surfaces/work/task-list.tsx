import { Link } from "@tanstack/react-router";
import type { Decision, Initiative, Project, TaskSummary } from "@the-office/contracts";
import { Button, Icon } from "@the-office/ui";
import { useMemo, useState, type ReactNode } from "react";
import { ProjectMark } from "../../shell/project-mark.tsx";
import { TaskStateBadge } from "../../shell/work/task-state-badge.tsx";
import { planningStepNoteOf } from "./initiative-planning-words.ts";
import { taskList, waitsForWords, type TaskListRow } from "./initiative-words.ts";
import "./initiative-page.css";

/** A list longer than this shows only its first `SHOWN_OF_LONG` rows until Show more. */
const LONG_LIST = 5;
const SHOWN_OF_LONG = 4;

/**
 * The Initiative's Tasks as a list, on a phone, where the graph has no room: in the order they can
 * start, each Task under every Task it waits for, and each row saying what it waits for.
 */
export function TaskList({
  initiative,
  initiativeTasks,
  tasks,
  openDecisions,
  initiatives,
  projects,
}: {
  readonly initiative: Initiative;
  readonly initiativeTasks: readonly TaskSummary[];
  /** Every Task, as read: the blockers are found among them. */
  readonly tasks: readonly TaskSummary[];
  /** The Decisions waiting on the user, `GET /decisions/open`. */
  readonly openDecisions: readonly Decision[];
  readonly initiatives: readonly Initiative[] | undefined;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const rows = useMemo(() => taskList(initiativeTasks, tasks), [initiativeTasks, tasks]);
  const [showingAll, setShowingAll] = useState(false);
  const shown = rows.length > LONG_LIST && !showingAll ? rows.slice(0, SHOWN_OF_LONG) : rows;
  return (
    <>
      <p className="task-list-note">
        In the order they can start: each Task stands under every Task it waits for.
      </p>
      <div className="task-list" role="group" aria-label="Tasks in the order they can start">
        {shown.map((row) => (
          <TaskRow
            key={row.task.id}
            row={row}
            stepNote={planningStepNoteOf(initiative, row.task, openDecisions)}
            initiatives={initiatives}
            project={projects?.find(({ id }) => id === row.task.projectId)}
          />
        ))}
      </div>
      {shown.length < rows.length && (
        <Button variant="secondary" className="task-list-more" onClick={() => setShowingAll(true)}>
          {`Show ${rows.length - shown.length} more`}
        </Button>
      )}
    </>
  );
}

function TaskRow({
  row,
  stepNote,
  initiatives,
  project,
}: {
  readonly row: TaskListRow;
  readonly stepNote: string | undefined;
  readonly initiatives: readonly Initiative[] | undefined;
  readonly project: Project | undefined;
}): ReactNode {
  const { task } = row;
  return (
    <Link to="/tasks/$taskId" params={{ taskId: task.id }} className="task-list-row">
      <span className="task-list-title">
        {project && <ProjectMark project={project} />}
        {task.title}
      </span>
      <span className="task-list-waits">
        <Icon name="lock" size={12} />
        {waitsForWords(row, initiatives)}
      </span>
      <span className="task-list-sub">
        <TaskStateBadge state={task.state} />
        {stepNote && <span>{stepNote}</span>}
      </span>
    </Link>
  );
}
