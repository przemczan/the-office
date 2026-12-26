import { useQuery } from "@tanstack/react-query";
import type {
  Experiment,
  ExperimentFinalCheckAnswer,
  ExperimentTry,
  ExperimentTryRun,
  Project,
} from "@the-office/contracts";
import { useState, type ReactNode } from "react";
import {
  experimentQueries,
  goOnPastUsageCap,
  runFinalCheck,
  startExperiment,
  useExperimentChange,
} from "../../api/experiments.ts";
import { namedTimeWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { isGoingOn } from "../../shell/work/work-section-counts.ts";
import { finalCheckNowWords, runningFinalRun } from "./experiment-final-check-words.ts";
import { canBecomeTask } from "./experiment-ranking.ts";
import { ExperimentReasons } from "./experiment-reasons.tsx";
import { TimeSoFar } from "./experiment-start-card.tsx";
import { StopExperimentWindow } from "./experiment-stop-window.tsx";
import { MakeTaskWindow } from "./experiment-task-window.tsx";
import { asSentence } from "./experiment-try-words.ts";
import {
  COULD_NOT_START,
  experimentReasons,
  figureWords,
  NEVER_STARTED,
  NEXT_IN_TURN,
  runName,
  scoringWords,
  STARTED,
  STATE_NAMES,
  triesNowWords,
  triesWords,
} from "./experiment-words.ts";
import { ControlBar, type ControlBarWords, type RecordAction } from "./record-actions.tsx";
import { useCopySetup } from "./use-copy-setup.ts";

/** What is happening, and what can be done about it (spec screens/experiments.md, "Control bar"). */
export function ExperimentControlBar({
  experiment,
  finalCheck,
  winner,
  project,
  onChange,
}: {
  readonly experiment: Experiment;
  /** Undefined with no final check, or when it can't be read. */
  readonly finalCheck: ExperimentFinalCheckAnswer | undefined;
  /** The try the next step makes a Task from; undefined until it ended, or with none kept. */
  readonly winner: ExperimentTry | undefined;
  readonly project: Project | undefined;
  readonly onChange: () => void;
}): ReactNode {
  const { id, state, cannotStart, heldFor } = experiment;
  const [stopping, setStopping] = useState(false);
  /** The try its window makes a Task from, which stays while the ranking changes behind it. */
  const [taskFromTry, setTaskFromTry] = useState<number>();
  const showToast = useToast();
  const starting = useExperimentChange(startExperiment);
  const goingOnPastCap = useExperimentChange(goOnPastUsageCap);
  const runningFinalCheck = useExperimentChange(runFinalCheck);
  const canRunFinalCheck = state === "ended" && finalCheck?.canRun === true;
  const heldByItsCap = state === "held" && heldFor === "usage-cap";
  const { copySetup, isCopying } = useCopySetup(id);
  const scoringRun = useScoringRun(experiment);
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
  const pastCapAction: RecordAction = {
    key: "past-usage-cap",
    label: "Go on past the cap once",
    icon: "play",
    tone: "go",
    pending: goingOnPastCap.isPending,
    onSelect: () => goingOnPastCap.mutate(id),
  };
  const goingOnActions: RecordAction[] = [
    {
      key: "stop",
      label: "Stop…",
      icon: "square",
      tone: "stop",
      zone: "hold",
      onSelect: () => setStopping(true),
    },
    ...(heldByItsCap ? [pastCapAction] : []),
  ];
  const finalCheckAction: RecordAction = {
    key: "final-check",
    label: "Run the final check",
    icon: "shield",
    tone: "go",
    pending: runningFinalCheck.isPending,
    onSelect: () => runningFinalCheck.mutate(id),
  };
  const endedActions: RecordAction[] = [
    ...(canRunFinalCheck ? [finalCheckAction] : []),
    {
      key: "copy",
      label: "Copy the set-up",
      icon: "copy",
      pending: isCopying,
      onSelect: copySetup,
    },
    ...(winner && canBecomeTask(winner)
      ? [
          {
            key: "make-task",
            label: `Make a Task from try ${winner.number}`,
            icon: "plus",
            variant: "primary",
            // Which try it names tells how the final check went, whether or not it is the best one.
            isPrivate: Boolean(finalCheck?.atEnd),
            onSelect: () => setTaskFromTry(winner.number),
          } as const,
        ]
      : []),
  ];
  const goingOn = isGoingOn(experiment);
  // It may end while the window is open: nothing is left to stop, and a later start opens none.
  if (stopping && !goingOn) setStopping(false);
  return (
    <div className={`experiment-control-bar ${state}`}>
      <ControlBar
        size="sm"
        words={controlBarWords(experiment, scoringRun, finalCheck)}
        actions={state === "draft" ? draftActions : goingOn ? goingOnActions : endedActions}
      >
        {state === "draft" && starting.error && (
          <ExperimentReasons
            title="The Experiment wasn't started"
            reasons={experimentReasons(starting.error)}
          />
        )}
        {heldByItsCap && goingOnPastCap.error && (
          <ExperimentReasons
            title="The Experiment didn't go on"
            reasons={experimentReasons(goingOnPastCap.error)}
          />
        )}
        {canRunFinalCheck && runningFinalCheck.error && (
          <div data-private>
            <ExperimentReasons
              title="The final check wasn't run"
              reasons={experimentReasons(runningFinalCheck.error)}
            />
          </div>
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
      {stopping && (
        <StopExperimentWindow experiment={experiment} onClose={() => setStopping(false)} />
      )}
      {taskFromTry !== undefined && (
        <MakeTaskWindow
          experiment={experiment}
          number={taskFromTry}
          project={project}
          onClose={() => setTaskFromTry(undefined)}
        />
      )}
    </div>
  );
}

/** The command that runs now for the try being scored, which only the open try's record names. */
function useScoringRun({ id, state, progress }: Experiment): ExperimentTryRun | undefined {
  const scored = state === "running" && progress?.running?.state === "scoring";
  const { data } = useQuery({
    ...experimentQueries.oneTry(id, progress?.running?.number ?? 0),
    enabled: scored,
  });
  return scored ? data?.runs.findLast((run) => run.state === "running") : undefined;
}

/** The bar reads its lead and its words as one line, so the lead ends as a sentence. */
function controlBarWords(
  experiment: Experiment,
  scoringRun: ExperimentTryRun | undefined,
  finalCheck: ExperimentFinalCheckAnswer | undefined,
): ControlBarWords {
  const { lead, words, ...rest } = wordsNow(experiment, scoringRun, finalCheck);
  const { progress } = experiment;
  const stopsAfterTry = progress?.stopAfterTry === true && !progress.inFinalCheck;
  return {
    lead: asSentence(lead),
    words: isGoingOn(experiment) && stopsAfterTry ? <>{words} It stops after this try.</> : words,
    ...rest,
  };
}

function wordsNow(
  experiment: Experiment,
  scoringRun: ExperimentTryRun | undefined,
  finalCheck: ExperimentFinalCheckAnswer | undefined,
): ControlBarWords {
  const { state, start, heldBy, heldUntil, progress } = experiment;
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
    case "running":
      if (progress?.inFinalCheck) return finalCheckWordsNow(finalCheck);
      return tryWordsNow(experiment, scoringRun) ?? startWordsNow(experiment, finalCheck);
    case "held":
      return {
        lead: heldBy ?? NEXT_IN_TURN,
        words: goesOnWords(heldUntil),
        icon: "hourglass",
      };
    case "paused":
      return { lead: STATE_NAMES.paused, icon: "flask-conical" };
    case "ended":
      return endWords(progress);
  }
}

/** The tries are over, so only their final check is left. */
function finalCheckWordsNow(finalCheck: ExperimentFinalCheckAnswer | undefined): ControlBarWords {
  const since = runningFinalRun(finalCheck)?.startedAt;
  return {
    lead: finalCheckNowWords(finalCheck),
    words: <>The tries are over. {since && <TimeSoFar since={since} />}</>,
    icon: "loader-circle",
  };
}

/** The try being made or scored, with how long; undefined before the first. */
function tryWordsNow(
  { progress, personName }: Experiment,
  scoringRun: ExperimentTryRun | undefined,
): ControlBarWords | undefined {
  const lead = triesNowWords(progress);
  if (lead === undefined) return undefined;
  const icon = "loader-circle";
  const running = progress?.running;
  if (!running) return { lead, words: "The next one begins by itself.", icon };
  if (running.state === "making") {
    return {
      lead,
      words: (
        <>
          {personName ?? "The Agent"} is at it, <TimeSoFar since={running.startedAt} />.
        </>
      ),
      icon,
    };
  }
  if (!scoringRun) return { lead, icon };
  return {
    lead: `${lead}: ${scoringRunWords(scoringRun)}`,
    words: (
      <>
        This run, <TimeSoFar since={scoringRun.startedAt} />.
      </>
    ),
    icon,
  };
}

/** "the best beside it, run 2 of 3", "run 1 of 3", or the command that isn't the score's. */
function scoringRunWords(run: ExperimentTryRun): string {
  const which = run.kind === "score" ? `run ${run.run} of ${run.runs}` : runName(run);
  return run.ofBest ? `the best beside it, ${which}` : which;
}

function startWordsNow(
  { start }: Experiment,
  finalCheck: ExperimentFinalCheckAnswer | undefined,
): ControlBarWords {
  if (start?.scoredAt && start.score) {
    return {
      lead: `The start is scored: ${figureWords(start.score)}`,
      words: "The score every try has to beat. No try was made yet.",
      icon: "circle-check",
    };
  }
  const onStart = finalCheck?.atStart;
  if (onStart?.state === "running" && onStart.startedAt !== null) {
    return {
      lead: "Running the final check on the start",
      words: <TimeSoFar since={onStart.startedAt} />,
      icon: "loader-circle",
    };
  }
  const since = start?.runs.find((run) => run.state === "running")?.startedAt;
  return {
    lead: scoringWords(start),
    words: <>The code as it is, before any change. {since && <TimeSoFar since={since} />}</>,
    icon: "loader-circle",
  };
}

function goesOnWords(heldUntil: string | null): string {
  return heldUntil !== null && Date.parse(heldUntil) > Date.now()
    ? `It goes on ${namedTimeWords(heldUntil)}, by itself.`
    : "It goes on by itself.";
}

const END_ICONS = {
  "better-found": "circle-check",
  "nothing-better": "circle-check",
  stopped: "square",
  failed: "circle-alert",
} as const;

function endWords(progress: Experiment["progress"]): ControlBarWords {
  if (!progress?.end) return { lead: STATE_NAMES.ended, icon: "flask-conical" };
  const { result, reason, agentsWords } = progress.end;
  return {
    lead: `Ended after ${triesWords(progress.finished.length)}: ${reason}`,
    words: agentsWords === null ? undefined : `“${agentsWords}”`,
    icon: END_ICONS[result],
  };
}
