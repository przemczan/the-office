import type { ExperimentFinalCheckAnswer, ExperimentTry } from "@the-office/contracts";
import { isBetter, type TriedExperiment } from "./experiment-try-words.ts";

export type TriesOrder = "ranking" | "as-they-came";

/**
 * The finished tries, best score first, whether kept or undone; equal ones, and those with no score
 * at the end, as they came (spec §2.21, "The ranking").
 */
export function rankedTries(
  { experiment }: TriedExperiment,
  tries: readonly ExperimentTry[],
): ExperimentTry[] {
  const direction = experiment.better === "lower" ? 1 : -1;
  return tries
    .filter(({ result }) => result !== null)
    .toSorted((one, other) => {
      if (one.standing === null || other.standing === null) {
        return Number(one.standing === null) - Number(other.standing === null);
      }
      return direction * (one.standing - other.standing);
    });
}

/** The place of each finished try in the ranking, from 1, by its number. */
export function placesOf(
  tried: TriedExperiment,
  tries: readonly ExperimentTry[],
): ReadonlyMap<number, number> {
  return new Map(rankedTries(tried, tries).map(({ number }, index) => [number, index + 1]));
}

/**
 * The tries as the list shows them, the start among them: first as they came; in the ranking right
 * under what beat it, with a try that isn't finished at the end.
 */
export function triesInOrder(
  tried: TriedExperiment,
  tries: readonly ExperimentTry[],
  order: TriesOrder,
): readonly (ExperimentTry | "start")[] {
  if (order === "as-they-came") return ["start", ...tries];
  const { experiment, start } = tried;
  const ranked = rankedTries(tried, tries);
  const beatTheStart = ranked.filter(
    ({ standing }) => standing !== null && isBetter(experiment.better, standing, start.value),
  );
  return [
    ...beatTheStart,
    "start",
    ...ranked.slice(beatTheStart.length),
    ...tries.filter(({ result }) => result === null),
  ];
}

/** Whether a Task can be made from it: it has a score, and no Task but a Dropped one. */
export function canBecomeTask({ result, score, task }: ExperimentTry): boolean {
  // One that changed nothing, or was given up, is undone before it is scored.
  const hasScore = (result === "kept" || result === "undone") && score !== null;
  return hasScore && (task === null || task.state === "dropped");
}

/**
 * The try the next step makes a Task from, once ended: the kept one with the best score, or the
 * best that holds up when any does (spec §2.21, "A Task from a try").
 */
export function winningTry(
  tried: TriedExperiment,
  tries: readonly ExperimentTry[],
  finalCheck: ExperimentFinalCheckAnswer | undefined,
): ExperimentTry | undefined {
  if (!tried.progress.end) return undefined;
  const kept = rankedTries(tried, tries).filter(({ result }) => result === "kept");
  const holdsUp = kept.find(({ number }) =>
    finalCheck?.atEnd?.some((run) => run.tryNumber === number && run.holdsUp === true),
  );
  return holdsUp ?? kept[0];
}

/**
 * The try that shows while none was opened: the winning one, else the one in the best place, else
 * the running one, else the one the Experiment ended during.
 */
export function firstOpenTry(
  tried: TriedExperiment,
  tries: readonly ExperimentTry[],
  finalCheck: ExperimentFinalCheckAnswer | undefined,
): number | undefined {
  const first = winningTry(tried, tries, finalCheck) ?? rankedTries(tried, tries)[0];
  return first?.number ?? tried.progress.running?.number ?? tries.at(-1)?.number;
}
