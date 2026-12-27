import type { ExperimentRead } from "../application/experiments.js";
import { checkResult, measured, type Measured, type Reading } from "../domain/scoring.js";
import type { ExperimentStart } from "../domain/experiment-start.js";
import {
  bestAmong,
  finishedAmong,
  runningAmong,
  type Try,
  type TryState,
} from "../domain/experiment-try.js";
import { scoreWords } from "../domain/score.js";
import type { TryResult } from "../domain/tries-end.js";
import type { ExperimentCheck, ExperimentSetup, ExperimentState } from "../domain/experiment.js";

/** Whether the answer says which Experiments have a final check (spec 2.21, "How it stays hidden"). */
export interface Telling {
  readonly ofFinalChecks: boolean;
}

const STATE_WORDS: Readonly<Record<ExperimentState, string>> = {
  draft: "Draft",
  running: "Running",
  held: "Held",
  paused: "Paused",
  ended: "Ended",
};

const TRY_RESULT_WORDS: Readonly<Record<TryResult, string>> = {
  kept: "kept",
  undone: "undone",
  "no-score": "no score",
};

const TRY_STATE_WORDS: Readonly<Record<TryState, string>> = {
  making: "being made",
  scoring: "being scored",
  finished: "finished",
  "not-finished": "not finished",
};

/** An Experiment makes up to 500 tries, and the last ones tell where it is. */
const TRIES_TOLD = 50;

/** Of the 256 KB kept, as much as tells why a command failed. */
const FAILED_OUTPUT_CHARACTERS = 6000;

export function usageCapWords({
  fiveHour,
  sevenDay,
  dailyCap,
}: ExperimentSetup["usageCap"]): string {
  return `${fiveHour}% of the 5-hour window, ${sevenDay}% of the 7-day window, ${dailyCap}% of a Daily cap`;
}

export function budgetWords({ tries, tokens }: Pick<ExperimentSetup, "tries" | "tokens">): string {
  return `${tries === null ? "no limit in tries" : triesWords(tries)}, ${tokens === null ? "no limit in tokens" : `${tokens} tokens`}`;
}

export function checksWords(checks: readonly ExperimentCheck[]): string {
  return checks.map(checkWords).join("\n");
}

function checkWords(check: ExperimentCheck): string {
  if (check.kind === "must-pass") return `${check.command} must pass`;
  const from =
    check.command === null ? "the score command's output" : `the command ${check.command}`;
  return `"${check.label}" from ${from} must not get worse by more than ${check.mayGetWorseBy}% (${check.better} is better)`;
}

/** What a start would be refused for, as an Agent reads it; the final check is never in it. */
export function cannotStartWords({ experiment, cannotStart }: ExperimentRead): string {
  if (experiment.state !== "draft") return "It has started.";
  if (cannotStart.length === 0) return "Its set-up lacks nothing to start.";
  return `It can't start yet: ${cannotStart.map(({ reason }) => reason).join(" ")}`;
}

/** How far it is, in a line: what holds it, its starting score, or why it couldn't start. */
export function progressWords(read: ExperimentRead, { ofFinalChecks }: Telling): string {
  const { experiment, hold, start, startRuns, tries } = read;
  if (experiment.state === "held") return heldWords(hold);
  if (!start) return "Never started";
  if (start.failure) {
    // Its reason may be the final check. Whoever reads the line ends it.
    return ofFinalChecks
      ? `Couldn't start: ${start.failure.reason.replace(/\.$/, "")}`
      : "Couldn't start";
  }
  if (start.scoredAt === null) return "Scoring the start";
  const { endReason } = read.progress;
  if (endReason !== null) {
    // Its final check may still run, which an Agent isn't told.
    const ended = experiment.state === "ended" ? "Ended" : "Made its last try";
    return `${ended} after ${triesWords(finishedAmong(tries).length)}: ${endReason}`;
  }
  const running = runningAmong(tries);
  if (running) return `${running.state === "scoring" ? "Scoring" : "Making"} try ${running.number}`;
  if (tries.length > 0) return `Between two tries, ${triesWords(tries.length)} made`;
  const score = measured(readingsOf(startRuns), null);
  return `The start is scored${score ? `: ${measuredWords(score)}` : ""}. No try is made yet`;
}

function heldWords(hold: ExperimentRead["hold"]): string {
  if (!hold?.reason) return "Waiting for its turn";
  return hold.until ? `${hold.reason}, goes on ${hold.until.toISOString()}` : hold.reason;
}

function triesWords(count: number): string {
  return `${count} ${count === 1 ? "try" : "tries"}`;
}

/** The best, what was spent and the last tries; no line before the first try. */
function tryLines({ startRuns, progress, tries }: ExperimentRead): string[] {
  if (tries.length === 0) return [];
  const best = bestAmong(tries);
  const unit = measured(readingsOf(startRuns), null)?.unit ?? "";
  const told = tries.slice(-TRIES_TOLD);
  const left = tries.length - told.length;
  return [
    "",
    `The tries, ${finishedAmong(tries).length} finished, ${progress.tokensSpent} tokens spent:`,
    best
      ? `- The best: try ${best.number}, ${figure(best.standing, unit)} beside the start. Why it should help: ${best.reason}`
      : "- The best: still the start, as no try was kept",
    ...(progress.endWords === null
      ? []
      : [`- Why the Agent had no idea left: ${progress.endWords}`]),
    ...(left > 0 ? [`- ${triesWords(left)} before these left out`] : []),
    ...told.map((made) => tryLine(made, unit)),
  ];
}

function tryLine({ number, state, result, standing, change, why }: Try, unit: string): string {
  const came = result === null ? TRY_STATE_WORDS[state] : TRY_RESULT_WORDS[result];
  const score = standing === null ? "" : `, ${figure(standing, unit)}`;
  return `- Try ${number}, ${came}${score}${change ? `: ${change}` : ""}${why ? ` (${why})` : ""}`;
}

function figure(value: number | null, unit: string): string {
  return value === null ? "no score" : scoreWords({ value, unit });
}

function measuredWords({ value, unit, spread, varying }: Measured): string {
  if (!varying) return `${value}${unit}, steady`;
  const by = spread === null ? "" : `, its runs differing by ${Number(spread.toFixed(2))}%`;
  return `${value}${unit}, varying${by}`;
}

function readingsOf(runs: ExperimentRead["startRuns"]): Reading[] {
  return runs.flatMap(({ end }) => end?.readings ?? []);
}

/** The start's every score, its checks and why it failed; no line while it was never started. */
function startLines({ startRuns }: ExperimentRead, start: ExperimentStart): string[] {
  const readings = readingsOf(startRuns);
  const scores = readings.filter(({ check }) => check === null);
  const failedRun = startRuns.find(({ id }) => id === start.failure?.runId);
  return [
    "",
    `The start, before any change, at commit ${start.commit ?? "not fetched yet"}:`,
    `- Scores: ${scores.map(({ value, unit }) => `${value}${unit}`).join(", ") || "none yet"}`,
    ...start.plan.checks.map(({ check }, place) => {
      const result = checkResult(start.plan, place, startRuns);
      // Before all its runs passed, they can't tell whether its number varies.
      const number = result === "passed" ? measured(readings, place) : undefined;
      return `- Check ${checkWords(check)}: ${result.replace("-", " ")}${number ? `, ${measuredWords(number)}` : ""}`;
    }),
    ...(failedRun ? [`- The command that failed: ${failedRun.step.command.commandLine}`] : []),
  ];
}

/** An Experiment on a line of the list. */
export function experimentLine(read: ExperimentRead, telling: Telling): string {
  const { experiment, hasFinalCheck } = read;
  return [
    `- ${experiment.title} (id ${experiment.id}): ${STATE_WORDS[experiment.state]}`,
    progressWords(read, telling),
    `Project ${experiment.projectId}`,
    ...(telling.ofFinalChecks && hasFinalCheck ? ["has a final check"] : []),
  ].join("; ");
}

/** An Experiment's whole record, but its final check, of which it says only that there is one. */
export function experimentRecord(read: ExperimentRead, telling: Telling): string {
  const { experiment, hasFinalCheck, personName, engine } = read;
  const { endAfterNothingBetter } = experiment;
  return [
    `${experiment.title} (id ${experiment.id}), an Experiment of the Project ${experiment.projectId}`,
    `- State: ${STATE_WORDS[experiment.state]}. ${progressWords(read, telling)}.`,
    `- Set up by: ${experiment.setUpBy.name}, ${experiment.createdAt.toISOString()}`,
    `- ${cannotStartWords(read)}`,
    `- Score command: ${experiment.scoreCommand ?? "none"}`,
    `- Commands before it: ${listed(experiment.commandsBefore)}`,
    `- Score's label: ${experiment.scoreLabel}; ${experiment.better} is better`,
    `- Runs per try: ${experiment.runsPerTry}, of at most ${experiment.timeLimitMinutes} minutes each`,
    `- Smallest improvement: ${experiment.smallestImprovement}%`,
    `- Files that may change: ${listed(experiment.filesThatMayChange)}`,
    `- Never these: ${listed(experiment.lockedFiles)}`,
    `- Budget: ${budgetWords(experiment)}`,
    `- Ends after tries in a row with nothing better: ${endAfterNothingBetter ?? "never"}`,
    `- Who makes the tries: ${personName ?? "nobody"} (Role ${experiment.roleKey ?? "none"})`,
    `- Engine: ${engine ? `${engine.name} (id ${engine.engineId})` : "none"}`,
    `- Usage cap: ${usageCapWords(experiment.usageCap)}`,
    ...(telling.ofFinalChecks
      ? [`- Final check: ${hasFinalCheck ? "it has one, which only users see" : "none"}`]
      : []),
    "",
    `Goal:\n${experiment.goal || "none"}`,
    "",
    `Checks:\n${checksWords(experiment.checks) || "none"}`,
    ...(read.start ? startLines(read, read.start) : []),
    ...tryLines(read),
  ].join("\n");
}

/** The end of what the failed command printed, short enough for an answer. */
export function failedOutputWords(output: string): string {
  const end = output.trimEnd().slice(-FAILED_OUTPUT_CHARACTERS);
  return `- The end of its output:\n${end}`;
}

function listed(values: readonly string[]): string {
  return values.join(", ") || "none";
}
