import type { Experiment, ExperimentStopWay } from "@the-office/contracts";
import { Button, Dialog, RadioList, type RadioListOption } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { stopExperiment, useExperimentChange } from "../../api/experiments.ts";
import { useToast } from "../../shell/toasts.tsx";
import { ExperimentReasons } from "./experiment-reasons.tsx";
import { experimentReasons } from "./experiment-words.ts";

/**
 * Stop…: after the running try or now, or, with no try being made or scored, only a confirmation
 * (spec screens/experiments.md, "Stop…").
 */
export function StopExperimentWindow({
  experiment: { id, title, progress, hasFinalCheck },
  onClose,
}: {
  readonly experiment: Experiment;
  readonly onClose: () => void;
}): ReactNode {
  const radioName = useId();
  const [chosen, setChosen] = useState<ExperimentStopWay>("after-try");
  const showToast = useToast();
  const stopping = useExperimentChange(stopExperiment);
  const running = progress?.running ?? undefined;
  const finished = progress?.finished.length ?? 0;
  // Asked to stop after its try, all that is left to ask is to stop now.
  const stopsAfterTry = progress?.stopAfterTry ?? false;
  const way = running && stopsAfterTry ? "now" : chosen;
  const notRunWords = hasFinalCheck
    ? " The final check isn't run, though you can run it after the end."
    : "";
  const runWords = hasFinalCheck
    ? ` The final check runs then${progress?.best ? "" : ", if a try was kept"}.`
    : "";
  const cutOffWords =
    running && `Try ${running.number} is cut off and is Not finished.${notRunWords}`;
  const stop = async (): Promise<void> => {
    try {
      await stopping.mutateAsync({ experimentId: id, way });
    } catch {
      return; // The window shows why.
    }
    // Awaited, as `mutate` drops its callbacks once the Experiment, read as ended, closes the window.
    showToast(
      running && way === "after-try"
        ? `${title} stops after try ${running.number}.`
        : `${title} stopped.`,
    );
    onClose();
  };
  const ways: RadioListOption[] = [
    {
      value: "after-try",
      label: (
        <Way
          name="Stop after this try"
          words={`Try ${running?.number} is finished and scored first.${runWords}`}
        />
      ),
    },
    { value: "now", label: <Way name="Stop now" words={cutOffWords ?? ""} /> },
  ];
  return (
    <Dialog
      size="small"
      title={`Stop ${title}?`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={stopping.isPending} onClick={() => void stop()}>
          Stop the Experiment
        </Button>
      }
    >
      <div className="dialog-stack">
        {stopping.error && (
          <ExperimentReasons
            title="The Experiment wasn't stopped"
            reasons={experimentReasons(stopping.error)}
          />
        )}
        {running && !stopsAfterTry && (
          <RadioList
            label="When it stops"
            name={radioName}
            options={ways}
            value={way}
            onChange={(value) => setChosen(value === "now" ? "now" : "after-try")}
          />
        )}
        {running && stopsAfterTry && (
          <p className="dialog-text">
            It already stops after try {running.number}. Stopped now, it doesn&apos;t wait for that:
            the try is cut off and is Not finished.
          </p>
        )}
        {progress?.inFinalCheck && (
          <p className="dialog-text">
            Its tries are over, so only the final check is cut off. Their result stays, and the
            final check can be run again.
          </p>
        )}
        <p className="dialog-text">
          {finished === 0 && !running
            ? "No try was made, so it goes back to Draft and the scores of its start are dropped. It can be started again."
            : `${staysWords(finished)}It can't be started again.`}
        </p>
      </div>
    </Dialog>
  );
}

function Way({ name, words }: { readonly name: string; readonly words: string }): ReactNode {
  return (
    <span className="experiment-stop-way">
      <b>{name}</b>
      <small>{words}</small>
    </span>
  );
}

function staysWords(finished: number): string {
  if (finished === 0) return "";
  return finished === 1 ? "The finished try stays. " : `The ${finished} finished tries stay. `;
}
