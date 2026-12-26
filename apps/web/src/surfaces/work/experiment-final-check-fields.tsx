import { Alert, Input } from "@the-office/ui";
import type { ReactNode } from "react";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { SwitchChoice } from "../../shell/window-part.tsx";
import { FINAL_CHECK_TIME_LIMIT, type FinalCheckDraft } from "./experiment-draft.ts";
import { OnlyUsers } from "./experiment-only-users.tsx";
import { BetterField, errorOf, type SetupFieldsProps } from "./experiment-setup-fields.tsx";
import { ONLY_USERS_SEE } from "./experiment-words.ts";

/** The window's part "Final check", private whole: a person reading a shared tab isn't sent it. */
export function FinalCheckFields({
  draft,
  change,
  errors,
  project,
  unreadError,
}: SetupFieldsProps & {
  /** Why it couldn't be read; it is then left as it is. */
  readonly unreadError: Error | null;
}): ReactNode {
  if (unreadError) {
    return <RefusalAlert title="The final check can't be read" error={unreadError} />;
  }
  return (
    <div data-private className="experiment-final-check">
      <SwitchChoice
        name="Check the best tries at the end"
        line="A second command the Agent never sees, run on the start and on the last 3 kept tries."
        on={draft.finalCheck.on}
        onChange={(on) => change({ finalCheck: { ...draft.finalCheck, on } })}
      />
      {draft.finalCheck.on && (
        <FinalCheckInputs draft={draft} change={change} errors={errors} project={project} />
      )}
    </div>
  );
}

/** All the final check is made of; whoever shows it wraps it in `data-private`. */
export function FinalCheckInputs({
  draft: { finalCheck },
  change,
  errors,
  project,
}: SetupFieldsProps): ReactNode {
  const changeIt = (fields: Partial<FinalCheckDraft>): void =>
    change({ finalCheck: { ...finalCheck, ...fields } });
  return (
    <>
      <Alert tone="info" title={<OnlyUsers words={ONLY_USERS_SEE} />}>
        No Agent sees this command, its data or its scores, now or later. The Office can only hide
        what is here: don&apos;t put the data in the repository, and don&apos;t mention it in a
        chat, a Task or the goal. Data already in the repository, or in its history, isn&apos;t
        hidden.
      </Alert>
      <Input
        label="Command line"
        value={finalCheck.commandLine}
        onChange={(event) => changeIt({ commandLine: event.target.value })}
      />
      <Input
        label="Data folder"
        hint="Optional, on the workstation. The command finds it in OFFICE_FINAL_CHECK_DATA and can only read it."
        value={finalCheck.dataFolder}
        onChange={(event) => changeIt({ dataFolder: event.target.value })}
      />
      {project?.runEnvironment === "off" && (
        <Alert tone="warning" title="The code being tried could find this folder">
          With the Project&apos;s Run environment Off, it runs on the workstation itself, and could
          print what is in the folder. Turn the Project&apos;s Run environment on to keep the code
          being tried away from it.
        </Alert>
      )}
      <div className="window-part-row">
        <Input
          label="Final score's label"
          value={finalCheck.label}
          onChange={(event) => changeIt({ label: event.target.value })}
        />
        <Input
          label="Final check at most"
          inputMode="numeric"
          suffix="min"
          {...errorOf(errors[FINAL_CHECK_TIME_LIMIT])}
          value={finalCheck.timeLimitMinutes}
          onChange={(event) => changeIt({ timeLimitMinutes: event.target.value })}
        />
      </div>
      <BetterField better={finalCheck.better} onChange={(better) => changeIt({ better })} />
    </>
  );
}
