import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { routineScheduleWords, type Project, type Routine } from "@the-office/contracts";
import { Button, Card, Dialog, Icon, PickList, PickListItem } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  removeRoutine,
  routineQueries,
  switchRoutine,
  useRoutineChange,
} from "../../../api/routines.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { useOpenProject } from "../project-page.tsx";
import { OpenRoutine } from "./open-routine.tsx";
import { RoutineEditorDialog } from "./routine-editor-dialog.tsx";
import { LastResultBadge, RoutineStandingBadge, RoutineSwitch } from "./routine-parts.tsx";
import { nextDueLine, NO_ROUTINES, ROUTINES_NOTE } from "./routine-words.ts";
// The list beside the open Routine lays out as Actions do.
import "../actions/project-actions.css";
import "./project-routines.css";

/**
 * A Project's Routines section (spec: project-page.md, "Routines"): the list with each one's
 * switch on the left, the open Routine on the right.
 */
export function ProjectRoutinesSection(): ReactNode {
  const project = useOpenProject();
  const { routineId } = useParams({ strict: false });
  const read = useQuery(routineQueries.ofProject(project.id));
  const [editing, setEditing] = useState<{ readonly routine?: Routine }>();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState<Routine>();
  const showToast = useToast();
  const switching = useRoutineChange(
    ({ routine, on }: { readonly routine: Routine; readonly on: boolean }) =>
      switchRoutine(routine.id, on),
  );
  if (read.error && !read.data) {
    return <RefusalAlert title={`${project.name}'s Routines can't be read`} error={read.error} />;
  }
  if (!read.data) return null;
  const { routines, timeZone } = read.data;
  const open = routines.find(({ id }) => id === routineId);
  const isSwitching = ({ id }: Routine): boolean =>
    switching.isPending && switching.variables.routine.id === id;
  const switchTo = (routine: Routine, on: boolean): void =>
    switching.mutate(
      { routine, on },
      { onSuccess: () => showToast(`${routine.title} switched ${on ? "on" : "off"}.`) },
    );
  const refusedOnOpen = open !== undefined && switching.variables?.routine.id === open.id;
  const refused = switching.error && (
    <RefusalAlert
      title={`${switching.variables.routine.title} wasn't switched ${switching.variables.on ? "on" : "off"}`}
      error={switching.error}
    />
  );
  return (
    <div className={routineId === undefined ? "project-actions" : "project-actions showing-detail"}>
      <div className="project-actions-list">
        <div className="actions-list routines-list">
          <PickList
            name={`${project.name}'s Routines`}
            count={routines.length}
            action={
              <Button
                size="sm"
                variant="secondary"
                iconLeft={<Icon name="plus" size={14} />}
                onClick={() => setEditing({})}
              >
                Add a Routine
              </Button>
            }
            empty={NO_ROUTINES}
            note={ROUTINES_NOTE}
          >
            {routines.map((routine) => (
              <RoutineItem
                key={routine.id}
                routine={routine}
                picked={routine.id === open?.id}
                switching={isSwitching(routine)}
                onSwitch={(on) => switchTo(routine, on)}
              />
            ))}
          </PickList>
        </div>
        {!refusedOnOpen && refused}
      </div>
      <div className="project-actions-detail">
        <Link
          className="project-actions-back"
          to="/projects/$projectId/routines"
          params={{ projectId: project.id }}
        >
          <Icon name="chevron-left" size={14} />
          {project.name}'s Routines
        </Link>
        {refusedOnOpen && refused}
        {open ? (
          <OpenRoutine
            key={open.id}
            project={project}
            routine={open}
            timeZone={timeZone}
            switching={isSwitching(open)}
            onSwitch={(on) => switchTo(open, on)}
            onChange={() => setEditing({ routine: open })}
            onRemove={() => setRemoving(open)}
          />
        ) : (
          <Card>
            <p className="project-block-text">
              {routineId === undefined
                ? "Open a Routine to see its runs."
                : `${project.name} has no such Routine: it may have been removed.`}
            </p>
          </Card>
        )}
      </div>
      {editing && (
        <RoutineEditorDialog
          project={project}
          timeZone={timeZone}
          routine={editing.routine}
          onClose={() => setEditing(undefined)}
          onSaved={({ id }) => {
            setEditing(undefined);
            void navigate({
              to: "/projects/$projectId/routines/$routineId",
              params: { projectId: project.id, routineId: id },
            });
          }}
        />
      )}
      {removing && (
        <RemoveRoutineDialog
          project={project}
          routine={removing}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </div>
  );
}

function RoutineItem({
  routine,
  picked,
  switching,
  onSwitch,
}: {
  readonly routine: Routine;
  readonly picked: boolean;
  readonly switching: boolean;
  readonly onSwitch: (on: boolean) => void;
}): ReactNode {
  return (
    <PickListItem
      picked={picked}
      name={routine.title}
      line={routineScheduleWords(routine.schedule)}
      secondLine={nextDueLine(routine)}
      renderLink={(parts) => (
        <>
          <Link
            to="/projects/$projectId/routines/$routineId"
            params={{ projectId: routine.projectId, routineId: routine.id }}
            {...parts}
          />
          <RoutineSwitch routine={routine} switching={switching} onSwitch={onSwitch} />
          <span className="routine-badges">
            <LastResultBadge routine={routine} />
            <RoutineStandingBadge routine={routine} />
          </span>
        </>
      )}
    />
  );
}

/** Removing asks first; it goes back to the list, as only the open Routine is removed. */
function RemoveRoutineDialog({
  project,
  routine: { id, title },
  onClose,
}: {
  readonly project: Project;
  readonly routine: Routine;
  readonly onClose: () => void;
}): ReactNode {
  const removing = useRoutineChange(() => removeRoutine(id));
  const showToast = useToast();
  const navigate = useNavigate();
  const remove = (): void =>
    removing.mutate(undefined, {
      onSuccess: () => {
        showToast(`${title} removed.`);
        onClose();
        void navigate({ to: "/projects/$projectId/routines", params: { projectId: project.id } });
      },
    });
  return (
    <Dialog
      size="small"
      title={`Remove ${title}`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={removing.isPending} onClick={remove}>
          Remove
        </Button>
      }
    >
      <p className="project-block-text">
        Remove {title}? Its list of runs goes with it. Its open Task and the Tasks it found stay.
      </p>
      {removing.error && <RefusalAlert title="Nothing was removed" error={removing.error} />}
    </Dialog>
  );
}
