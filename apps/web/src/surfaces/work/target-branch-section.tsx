import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TargetBranchChoices, Task } from "@the-office/contracts";
import { Alert, Button, SearchableSelect } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { chooseTargetBranch, initiativeQueries, taskQueries } from "../../api/work.ts";
import { FETCHING_BRANCHES } from "../../shell/branch-picker/branch-picker-words.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { canChooseTargetBranch, targetBranchWords } from "./target-branch-words.ts";

/**
 * "Publishes into": the Target branch the Task starts from and publishes into, the Project's base
 * branch by default, with Change until the Task starts. A Task of an Initiative with a branch
 * shows it read-only, as the Initiative decides it. A section of the Description block. The page
 * reads only the branches known here; opening the picker fetches the remote.
 */
export function TargetBranchSection({ task }: { readonly task: Task }): ReactNode {
  const [changing, setChanging] = useState(false);
  const canChange = canChooseTargetBranch(task);
  const known = useQuery({
    ...taskQueries.targetBranches(task.id, { fetch: false }),
    enabled: canChange,
  });
  const initiative = useQuery({
    ...initiativeQueries.one(task.initiativeId ?? ""),
    enabled: task.initiativeId !== null,
  }).data;
  const project = useQuery(projectQueries.list()).data?.find(({ id }) => id === task.projectId);
  const locked = known.data?.lockedByInitiative === true;
  const shown = task.targetBranch ?? targetBranchWords.defaultBranch(task, initiative, project);
  const autoModeMergeLine = targetBranchWords.autoModeMerge(task, initiative, project, shown);
  if (task.madeFor !== null) return null;
  return (
    <section className="task-record-section" aria-label="Publishes into">
      <div className="task-record-section-head">
        <h3 className="task-record-section-title">Publishes into</h3>
        {canChange && known.data && !locked && !changing && (
          <Button size="sm" variant="secondary" onClick={() => setChanging(true)}>
            Change
          </Button>
        )}
      </div>
      {changing && known.data ? (
        <TargetBranchPicker task={task} known={known.data} onClose={() => setChanging(false)} />
      ) : (
        <>
          <p className="task-plan">{shown}</p>
          {locked && <p className="task-quiet">{targetBranchWords.initiativeDecides}</p>}
          {autoModeMergeLine && <p className="task-quiet">{autoModeMergeLine}</p>}
        </>
      )}
    </section>
  );
}

/** Offers the branches known here while the remote is fetched, once per opening, then all of them. */
function TargetBranchPicker({
  task,
  known,
  onClose,
}: {
  readonly task: Task;
  readonly known: TargetBranchChoices;
  readonly onClose: () => void;
}): ReactNode {
  const showToast = useToast();
  const queryClient = useQueryClient();
  const fetched = useQuery(taskQueries.targetBranches(task.id, { fetch: true }));
  const choices = fetched.data ?? known;
  const [chosen, setChosen] = useState(task.targetBranch ?? choices.baseBranch);
  const picked = choices.branches.find(({ name }) => name === chosen);
  // The choice stays shown when the fetch finds its branch gone; saving it says why it can't be.
  const offered = picked
    ? choices.branches
    : [...choices.branches, { name: chosen, localOnly: false, isInitiativeBranch: false }];
  const saving = useMutation({
    mutationFn: () => chooseTargetBranch(task.id, chosen),
    onSuccess: (changed) => {
      queryClient.setQueryData(taskQueries.one(changed.id).queryKey, changed);
      showToast(`${changed.title} publishes into ${chosen} now.`);
      onClose();
    },
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
  return (
    <div className="dialog-stack">
      {saving.error && (
        <RefusalAlert title="The Target branch wasn't changed" error={saving.error} />
      )}
      {fetched.error && (
        <RefusalAlert title="The branches can't be fetched" error={fetched.error} />
      )}
      {choices.fetchProblem && <Alert tone="warning" title={choices.fetchProblem} />}
      <SearchableSelect
        label="Target branch"
        placeholder="Find a branch"
        value={chosen}
        options={offered.map(({ name, localOnly, isInitiativeBranch }) => ({
          value: name,
          label: name,
          line: targetBranchWords.noteOf({ localOnly, isInitiativeBranch }),
        }))}
        hint={fetched.isFetching ? FETCHING_BRANCHES : undefined}
        noMatches="No branch matches"
        onChange={setChosen}
      />
      {picked?.localOnly && <p className="task-quiet">{targetBranchWords.localOnlyHint}</p>}
      <div>
        <Button
          size="sm"
          loading={saving.isPending}
          disabled={chosen === (task.targetBranch ?? choices.baseBranch)}
          onClick={() => saving.mutate()}
        >
          Save
        </Button>{" "}
        <Button size="sm" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
