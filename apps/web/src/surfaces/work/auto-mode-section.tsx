import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Initiative, Task } from "@the-office/contracts";
import { RadioGroup, Switch } from "@the-office/ui";
import type { ReactNode } from "react";
import {
  initiativeQueries,
  setInitiativeAutoMode,
  setTaskAutoMode,
  taskQueries,
} from "../../api/work.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import {
  autoModeEditable,
  autoModeWords,
  choiceOf,
  ownOf,
  type AutoModeChoice,
} from "./auto-mode-words.ts";
import { useInitiativeChange } from "./use-initiative-change.ts";
import { useRecordChange } from "./planning-parts.tsx";

/**
 * The Task's Auto mode: in an Initiative three choices (follow it, On, Off), in none a plain
 * switch; saved at once, read-only once Done or Dropped. A line names where the value comes from.
 */
export function AutoModeSection({ task }: { readonly task: Task }): ReactNode {
  const showToast = useToast();
  const initiative = useQuery({
    ...initiativeQueries.one(task.initiativeId ?? ""),
    enabled: task.initiativeId !== null,
  }).data;
  const changing = useRecordChange(task, (own: boolean | null) => setTaskAutoMode(task.id, own));
  const editable = autoModeEditable(task.state);
  const save = (own: boolean | null): void =>
    changing.mutate(own, {
      onSuccess: (saved) => showToast(autoModeWords.toast(saved.title, own)),
    });
  // While it saves, the controls show the choice; a refusal puts them back to what is saved.
  const own = changing.isPending ? (changing.variables ?? null) : task.ownAutoMode;
  return (
    <section className="task-record-section" aria-label={autoModeWords.title}>
      <div className="task-record-section-head">
        <h3 className="task-record-section-title">{autoModeWords.title}</h3>
      </div>
      {changing.error && <RefusalAlert title="Auto mode wasn't changed" error={changing.error} />}
      {task.initiativeId !== null ? (
        <RadioGroup
          options={(["follow", "on", "off"] as const).map((choice) => ({
            value: choice,
            label:
              choice === "follow"
                ? autoModeWords.follow(initiative?.autoMode)
                : choice === "on"
                  ? "On"
                  : "Off",
            disabled: !editable,
          }))}
          value={choiceOf(own)}
          onChange={(choice) => {
            if (choice !== choiceOf(task.ownAutoMode)) save(ownOf(choice as AutoModeChoice));
          }}
        />
      ) : (
        <Switch
          checked={own === true}
          disabled={!editable}
          onChange={save}
          label={autoModeWords.title}
          description={autoModeWords.hint}
        />
      )}
      <p className="task-quiet">{autoModeWords.source(task.autoModeFrom, task.autoMode)}</p>
    </section>
  );
}

/** The Initiative's Auto mode switch, the default for its Tasks; saved at once, read-only once Done or Dropped. */
export function InitiativeAutoModeSection({
  initiative,
}: {
  readonly initiative: Initiative;
}): ReactNode {
  const showToast = useToast();
  const queryClient = useQueryClient();
  const changing = useInitiativeChange(
    initiative,
    (on: boolean) => setInitiativeAutoMode(initiative.id, on),
    (saved) => {
      void queryClient.invalidateQueries(taskQueries.list());
      showToast(autoModeWords.initiativeToast(saved.name, saved.autoMode));
    },
  );
  const checked = changing.isPending ? (changing.variables ?? false) : initiative.autoMode;
  return (
    <section className="task-record-section" aria-label={autoModeWords.title}>
      {changing.error && <RefusalAlert title="Auto mode wasn't changed" error={changing.error} />}
      <Switch
        checked={checked}
        disabled={!autoModeEditable(initiative.state)}
        onChange={(on) => changing.mutate(on)}
        label={autoModeWords.title}
        description={autoModeWords.initiativeHint}
      />
    </section>
  );
}
