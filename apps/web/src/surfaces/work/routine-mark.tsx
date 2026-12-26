import { Link } from "@tanstack/react-router";
import type { TaskRoutineRun } from "@the-office/contracts";
import { Icon, PlainMark } from "@the-office/ui";
import type { ReactNode } from "react";

/** "Routine · run 12": the Routine's run a Task was made for (spec §2.20, "The Routine's Task"). */
function routineRunName({ number }: TaskRoutineRun): string {
  return `Routine · run ${number}`;
}

/** On a board card: its icon, with which run on hover. */
export function RoutineCardMark({ run }: { readonly run: TaskRoutineRun }): ReactNode {
  return (
    <PlainMark words={routineRunName(run)} className="card-mark">
      <Icon name="calendar-clock" size={13} />
    </PlainMark>
  );
}

/** In the Task page's facts line, linking to the Routine on its Project's page. */
export function RoutineFact({
  projectId,
  run,
}: {
  readonly projectId: string;
  readonly run: TaskRoutineRun;
}): ReactNode {
  return (
    <Link
      className="task-head-priority"
      to="/projects/$projectId/routines/$routineId"
      params={{ projectId, routineId: run.routineId }}
      title={run.title}
    >
      <Icon name="calendar-clock" size={12} />
      {routineRunName(run)}
    </Link>
  );
}
