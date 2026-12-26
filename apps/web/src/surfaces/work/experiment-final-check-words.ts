import type { ExperimentFinalCheckAnswer, ExperimentFinalCheckRun } from "@the-office/contracts";
import type { TriedExperiment } from "./experiment-try-words.ts";

export const ONLY_USERS_SEE_THIS = "Only users see this";

const RUNS_ON = "It runs on the last 3 kept tries. The Agent is never told how it went.";
const YOU_WEIGH = "The ranking stays as it is: you weigh the two.";

/** The final check runs on the last 3 kept tries. */
const PLACE_NAMES = ["1st", "2nd", "3rd"];

/** What came of it on a try once the tries had ended; null for the start's own. */
export function finalRunOf(
  finalCheck: ExperimentFinalCheckAnswer | undefined,
  tryNumber: number | null,
): ExperimentFinalCheckRun | undefined {
  return finalCheck?.atEnd?.find((run) => run.tryNumber === tryNumber);
}

export function runningFinalRun(
  finalCheck: ExperimentFinalCheckAnswer | undefined,
): ExperimentFinalCheckRun | undefined {
  return finalCheck?.atEnd?.find(({ state }) => state === "running");
}

/** How far it is: "Running the final check on try 9, the 2nd of 3". */
export function finalCheckNowWords(finalCheck: ExperimentFinalCheckAnswer | undefined): string {
  const running = runningFinalRun(finalCheck);
  if (!running) return "Running the final check";
  if (running.tryNumber === null) return "Running the final check on the start";
  const onTries = (finalCheck?.atEnd ?? []).filter(({ tryNumber }) => tryNumber !== null);
  const place = onTries.length > 1 ? PLACE_NAMES[onTries.indexOf(running)] : undefined;
  const which = place === undefined ? "" : `, the ${place} of ${onTries.length}`;
  return `Running the final check on try ${running.tryNumber}${which}`;
}

/** Why an ended Experiment's final check gave nothing; undefined while it goes on or once it ran. */
export function whyFinalCheckNotRun(
  { progress: { end, best } }: TriedExperiment,
  { atEnd, isAskedFor, canRun }: ExperimentFinalCheckAnswer,
): string | undefined {
  if (!end || atEnd || isAskedFor) return undefined;
  if (!best) return "Not run, as no try was kept, so there is nothing to hold up.";
  const why = {
    stopped: "you stopped the Experiment at once",
    failed: "the Experiment failed",
    "better-found": "it was stopped",
    "nothing-better": "it was stopped",
  }[end.result];
  const goOn = "Run it on the last 3 kept tries, and correct its command first if you need to.";
  return `Not run, as ${why}.${canRun ? ` ${goOn}` : ""}`;
}

/** The card's foot: once it ran, whether the best try holds up. */
export function finalCheckFootWords(
  { progress: { best } }: TriedExperiment,
  finalCheck: ExperimentFinalCheckAnswer,
): string {
  const { atEnd } = finalCheck;
  const isOver = atEnd?.every(({ state }) => state === "done" || state === "failed") ?? false;
  if (!isOver) return RUNS_ON;
  if (finalRunOf(finalCheck, null)?.state === "failed") {
    return "It failed on the start, so nothing says whether the tries hold up.";
  }
  if (best && finalRunOf(finalCheck, best.number)?.holdsUp === false) {
    return `Try ${best.number} scored best, but does no better than the start on the final check. ${YOU_WEIGH}`;
  }
  return YOU_WEIGH;
}
