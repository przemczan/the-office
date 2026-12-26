import type { Experiment, ExperimentFinalCheckAnswer, Project } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { saveFinalCheck, useExperimentChange } from "../../api/experiments.ts";
import { useToast } from "../../shell/toasts.tsx";
import {
  experimentDraftOf,
  readDraft,
  type ExperimentDraft,
  type FieldErrors,
} from "./experiment-draft.ts";
import { FinalCheckInputs } from "./experiment-final-check-fields.tsx";
import { ExperimentReasons } from "./experiment-reasons.tsx";
import { experimentReasons } from "./experiment-words.ts";

/** Corrects the final check of an ended Experiment, the one part of it that can still change. */
export function CorrectFinalCheckWindow({
  experiment,
  finalCheck,
  project,
  onClose,
}: {
  readonly experiment: Experiment;
  readonly finalCheck: ExperimentFinalCheckAnswer;
  readonly project: Project | undefined;
  readonly onClose: () => void;
}): ReactNode {
  const [opened] = useState(() => experimentDraftOf(experiment, finalCheck.finalCheck));
  const [draft, setDraft] = useState<ExperimentDraft>(opened);
  const [errors, setErrors] = useState<FieldErrors>({});
  const showToast = useToast();
  const saving = useExperimentChange(saveFinalCheck);
  const save = (): void => {
    const answer = readDraft(draft);
    setErrors("errors" in answer ? answer.errors : {});
    if ("errors" in answer || !answer.read.finalCheck) return;
    saving.mutate(
      { experimentId: experiment.id, finalCheck: answer.read.finalCheck },
      {
        onSuccess: () => {
          showToast("Final check saved.");
          onClose();
        },
      },
    );
  };
  return (
    <Dialog
      size="medium"
      title="Change the final check"
      unsavedChanges={draft !== opened}
      onClose={onClose}
      actions={
        <Button loading={saving.isPending} onClick={save}>
          Save
        </Button>
      }
    >
      <form
        data-private
        className="experiment-final-check"
        aria-label="Change the final check"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving.isPending) save();
        }}
      >
        {saving.error && (
          <ExperimentReasons
            title="The final check wasn't saved"
            reasons={experimentReasons(saving.error)}
          />
        )}
        <FinalCheckInputs
          draft={draft}
          change={(fields) => setDraft((current) => ({ ...current, ...fields }))}
          errors={errors}
          project={project}
        />
      </form>
    </Dialog>
  );
}
