import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project, Task, TaskSummary } from "@the-office/contracts";
import { Button, CheckboxList, Dialog, Field, Icon, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { parkTask, taskQueries, useEveryTask } from "../../api/work.ts";
import { ProjectMark } from "../../shell/project-mark.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { TaskStateBadge } from "../../shell/work/task-state-badge.tsx";
import { blockerCandidates } from "./dependency-words.ts";
import { parkedToastWords, waitSummary } from "./park-words.ts";

/**
 * Park a started Task (docs/design/park-tasks.html, "The Park window"): what is kept, and the
 * Tasks it may wait for, optional and several, found by their titles in any Project. Their
 * Dependencies are added and its resume is queued under the lock.
 */
export function ParkTaskDialog({
  task,
  onClose,
}: {
  readonly task: Task;
  readonly onClose: () => void;
}): ReactNode {
  const tasks = useEveryTask().data ?? [];
  const projects = useQuery(projectQueries.list()).data;
  const candidates = blockerCandidates(task, tasks);
  const [search, setSearch] = useState("");
  const [waitFor, setWaitFor] = useState<readonly string[]>([]);
  const parking = useParking(task);
  const words = search.trim().toLowerCase();
  const found = candidates.filter(({ title }) => title.toLowerCase().includes(words));
  // Picks the search hides still count: they stay checked in the list's order once shown again.
  return (
    <Dialog
      size="medium"
      title={`Park ${task.title}?`}
      unsavedChanges={waitFor.length > 0}
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          loading={parking.isPending}
          onClick={() => parking.mutate(waitFor, { onSuccess: onClose })}
        >
          Park the Task
        </Button>
      }
    >
      <div className="dialog-stack">
        {parking.error && <RefusalAlert title="The Task can't be parked" error={parking.error} />}
        <p className="dialog-text">
          It&apos;s held once the Agent&apos;s current turn ends, as Pause holds it, and stops
          counting against any limit, so queued Tasks can start.
        </p>
        <ul className="park-kept">
          <li>Its edits, branch, worktree and session are kept.</li>
          <li>
            Its run environment stops; its files are kept. Its Connected devices stay connected.
          </li>
          <li>
            Its open Decisions and a waiting Gate stay open; an answer is kept and runs once it
            resumes.
          </li>
        </ul>
        <Field label="Wait for Tasks" hint="optional, one or several">
          <div className="dialog-stack">
            <p className="dialog-text">
              They are added to its Dependencies, and its resume waits for them under the lock: once
              each is Done, it resumes by itself.
            </p>
            {candidates.length === 0 ? (
              <p className="task-quiet">
                No other Task can hold it back: the rest are Done, Dropped, or already wait for it.
              </p>
            ) : (
              <>
                <Input
                  aria-label="Find a Task"
                  placeholder="Find a Task by its title"
                  iconLeft={<Icon name="search" size={14} />}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                {found.length === 0 ? (
                  <p className="task-quiet">No Task&apos;s title has “{search.trim()}”.</p>
                ) : (
                  <CheckboxList
                    label="Wait for Tasks"
                    options={found.map((candidate) => ({
                      value: candidate.id,
                      label: (
                        <span className="task-dependencies-option">
                          <PickProject task={candidate} projects={projects} />
                          {candidate.title}
                        </span>
                      ),
                      aside: <TaskStateBadge state={candidate.state} />,
                    }))}
                    values={waitFor}
                    onChange={(shown) =>
                      setWaitFor([
                        ...waitFor.filter((id) => !found.some((each) => each.id === id)),
                        ...shown,
                      ])
                    }
                  />
                )}
              </>
            )}
            <p className="task-quiet">{waitSummary(waitFor.length)}</p>
          </div>
        </Field>
        <p className="task-quiet">
          Not created yet? Park it now and add the new Task under its Dependencies later.
        </p>
      </div>
    </Dialog>
  );
}

function PickProject({
  task,
  projects,
}: {
  readonly task: TaskSummary;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const project = projects?.find(({ id }) => id === task.projectId);
  return project ? <ProjectMark project={project} /> : null;
}

/** Sends the Park; the Task's own event refreshes the page. */
function useParking(task: Task) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  return useMutation({
    mutationFn: (waitFor: readonly string[]) =>
      parkTask(task.id, waitFor.length > 0 ? { waitFor: [...waitFor] } : {}),
    onSuccess: ({ task: parked }) => {
      queryClient.setQueryData(taskQueries.one(parked.id).queryKey, parked);
      showToast(parkedToastWords(parked.state));
    },
    onSettled: async () => {
      await queryClient.invalidateQueries(taskQueries.list());
      await queryClient.invalidateQueries(taskQueries.queue());
    },
  });
}
