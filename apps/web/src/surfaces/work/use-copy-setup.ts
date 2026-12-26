import { useNavigate } from "@tanstack/react-router";
import { copyExperiment, useExperimentChange } from "../../api/experiments.ts";
import { useToast } from "../../shell/toasts.tsx";
import { COPIED_AS_A_DRAFT } from "./experiment-words.ts";

/** Copy the set-up: a new Draft from an Experiment's, whose page then opens. */
export function useCopySetup(experimentId: string): {
  readonly copySetup: () => void;
  readonly isCopying: boolean;
} {
  const showToast = useToast();
  const navigate = useNavigate();
  const copying = useExperimentChange(copyExperiment);
  return {
    isCopying: copying.isPending,
    copySetup: () =>
      copying.mutate(experimentId, {
        onSuccess: ({ id }) => {
          showToast(COPIED_AS_A_DRAFT);
          void navigate({ to: "/work/experiments/$experimentId", params: { experimentId: id } });
        },
        onError: (error) => showToast(error.message),
      }),
  };
}
