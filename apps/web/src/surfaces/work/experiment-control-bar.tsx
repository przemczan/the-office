import type { Experiment } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { startExperiment, stopExperiment, useExperimentChange } from "../../api/experiments.ts";
import { useToast } from "../../shell/toasts.tsx";
import { isGoingOn } from "../../shell/work/work-section-counts.ts";
import { ExperimentReasons } from "./experiment-reasons.tsx";
import { TimeSoFar } from "./experiment-start-card.tsx";
import {
  COULD_NOT_START,
  experimentReasons,
  figureWords,
  NEVER_STARTED,
  NEXT_IN_TURN,
  scoringWords,
  STARTED,
  STATE_NAMES,
} from "./experiment-words.ts";
import { ControlBar, type ControlBarWords, type RecordAction } from "./record-actions.tsx";

/** What is happening, and what can be done about it (spec screens/experiments.md, "Control bar"). */
export function ExperimentControlBar({
  experiment,
  onChange,
}: {
  readonly experiment: Experiment;
  readonly onChange: () => void;
}): ReactNode {
  const { id, state, cannotStart } = experiment;
  const [stopping, setStopping] = useState(false);
  const showToast = useToast();
  const starting = useExperimentChange(startExperiment);
  const draftActions: RecordAction[] = [
    { key: "change", label: "Change the set-up", icon: "pencil", onSelect: onChange },
    {
      key: "start",
      label: "Start",
      icon: "play",
      variant: "primary",
      tone: "go",
      disabled: cannotStart.length > 0,
      pending: starting.isPending,
      onSelect: () => starting.mutate(id, { onSuccess: () => showToast(STARTED) }),
    },
  ];
  const goingOnActions: RecordAction[] = [
    {
      key: "stop",
      label: "Stop…",
      icon: "square",
      tone: "stop",
      zone: "hold",
      onSelect: () => setStopping(true),
    },
  ];
  const goingOn = isGoingOn(experiment);
  return (
    <div className={`experiment-control-bar ${state}`}>
      <ControlBar
        size="sm"
        words={controlBarWords(experiment)}
        actions={state === "draft" ? draftActions : goingOn ? goingOnActions : []}
      >
        {state === "draft" && starting.error && (
          <ExperimentReasons
            title="The Experiment wasn't started"
            reasons={experimentReasons(starting.error)}
          />
        )}
        {state === "draft" && cannotStart.length > 0 && (
          <div className="experiment-needs">
            <span id="experiment-needs">Before it can start:</span>
            <ul aria-labelledby="experiment-needs">
              {cannotStart.map(({ field, reason }) => (
                <li key={`${field} ${reason}`}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
      </ControlBar>
      {/* Its start may end while the window is open, which leaves nothing to stop. */}
      {stopping && goingOn && (
        <StopExperimentDialog experiment={experiment} onClose={() => setStopping(false)} />
      )}
    </div>
  );
}

/** The bar reads its lead and its words as one line, so the lead ends as a sentence. */
function controlBarWords(experiment: Experiment): ControlBarWords {
  const { lead, ...rest } = wordsNow(experiment);
  return { lead: `${lead}.`, ...rest };
}

function wordsNow({ state, start, heldBy }: Experiment): ControlBarWords {
  switch (state) {
    case "draft":
      return start?.failure
        ? {
            lead: COULD_NOT_START,
            words: "No try was made and no token was spent.",
            icon: "flask-conical",
          }
        : {
            lead: NEVER_STARTED,
            words: "Starting scores the code as it is, before any change.",
            icon: "flask-conical",
          };
    case "running": {
      if (start?.scoredAt && start.score) {
        return {
          lead: `The start is scored: ${figureWords(start.score)}`,
          words: "The score every try has to beat. No try was made yet.",
          icon: "circle-check",
        };
      }
      const since = start?.runs.find((run) => run.state === "running")?.startedAt;
      return {
        lead: scoringWords(start),
        words: <>The code as it is, before any change. {since && <TimeSoFar since={since} />}</>,
        icon: "loader-circle",
      };
    }
    case "held":
      return { lead: heldBy ?? NEXT_IN_TURN, words: "It goes on by itself.", icon: "hourglass" };
    case "paused":
    case "ended":
      return { lead: STATE_NAMES[state], icon: "flask-conical" };
  }
}

function StopExperimentDialog({
  experiment: { id, title },
  onClose,
}: {
  readonly experiment: Experiment;
  readonly onClose: () => void;
}): ReactNode {
  const showToast = useToast();
  const stopping = useExperimentChange(stopExperiment);
  return (
    <Dialog
      size="small"
      title={`Stop ${title}?`}
      onClose={onClose}
      actions={
        <Button
          variant="danger"
          loading={stopping.isPending}
          onClick={() =>
            stopping.mutate(id, {
              onSuccess: () => {
                showToast(`${title} stopped.`);
                onClose();
              },
            })
          }
        >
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
        <p className="dialog-text">
          No try was made, so it goes back to Draft and the scores of its start are dropped. It can
          be started again.
        </p>
      </div>
    </Dialog>
  );
}
