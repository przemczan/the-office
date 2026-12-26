import type { ExperimentRead } from "../application/experiments.js";
import { checkResult, measured, type Measured, type Reading } from "../domain/scoring.js";
import type { ExperimentStart } from "../domain/experiment-start.js";
import type { ExperimentCheck, ExperimentSetup, ExperimentState } from "../domain/experiment.js";

const STATE_WORDS: Readonly<Record<ExperimentState, string>> = {
  draft: "Draft",
  running: "Running",
  held: "Held",
  paused: "Paused",
  ended: "Ended",
};

/** Of the 256 KB kept, as much as tells why a command failed. */
const FAILED_OUTPUT_CHARACTERS = 6000;

export function usageCapWords({
  fiveHour,
  sevenDay,
  dailyCap,
}: ExperimentSetup["usageCap"]): string {
  return `${fiveHour}% of the 5-hour window, ${sevenDay}% of the 7-day window, ${dailyCap}% of a Daily cap`;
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
export function progressWords(read: ExperimentRead): string {
  const { experiment, heldBy, start, startRuns } = read;
  if (experiment.state === "held") return heldBy ?? "Waiting for its turn";
  if (!start) return "Never started";
  // Whoever reads the line ends it.
  if (start.failure) return `Couldn't start: ${start.failure.reason.replace(/\.$/, "")}`;
  const score = measured(readingsOf(startRuns), null);
  if (start.scoredAt === null) return "Scoring the start";
  return `The start is scored${score ? `: ${measuredWords(score)}` : ""}. No try is made yet`;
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
export function experimentLine(read: ExperimentRead): string {
  const { experiment, hasFinalCheck } = read;
  return [
    `- ${experiment.title} (id ${experiment.id}): ${STATE_WORDS[experiment.state]}`,
    progressWords(read),
    `Project ${experiment.projectId}`,
    ...(hasFinalCheck ? ["has a final check"] : []),
  ].join("; ");
}

/** An Experiment's whole record, but its final check, of which it says only that there is one. */
export function experimentRecord(read: ExperimentRead): string {
  const { experiment, hasFinalCheck, personName, engine } = read;
  const { tries, tokens, endAfterNothingBetter } = experiment;
  return [
    `${experiment.title} (id ${experiment.id}), an Experiment of the Project ${experiment.projectId}`,
    `- State: ${STATE_WORDS[experiment.state]}. ${progressWords(read)}.`,
    `- Set up by: ${experiment.setUpBy.name}, ${experiment.createdAt.toISOString()}`,
    `- ${cannotStartWords(read)}`,
    `- Score command: ${experiment.scoreCommand ?? "none"}`,
    `- Commands before it: ${listed(experiment.commandsBefore)}`,
    `- Score's label: ${experiment.scoreLabel}; ${experiment.better} is better`,
    `- Runs per try: ${experiment.runsPerTry}, of at most ${experiment.timeLimitMinutes} minutes each`,
    `- Smallest improvement: ${experiment.smallestImprovement}%`,
    `- Files that may change: ${listed(experiment.filesThatMayChange)}`,
    `- Never these: ${listed(experiment.lockedFiles)}`,
    `- Budget: ${tries === null ? "no limit in tries" : `${tries} tries`}, ${tokens === null ? "no limit in tokens" : `${tokens} tokens`}`,
    `- Ends after tries in a row with nothing better: ${endAfterNothingBetter ?? "never"}`,
    `- Who makes the tries: ${personName ?? "nobody"} (Role ${experiment.roleKey ?? "none"})`,
    `- Engine: ${engine ? `${engine.name} (id ${engine.engineId})` : "none"}`,
    `- Usage cap: ${usageCapWords(experiment.usageCap)}`,
    `- Final check: ${hasFinalCheck ? "it has one, which only users see" : "none"}`,
    "",
    `Goal:\n${experiment.goal || "none"}`,
    "",
    `Checks:\n${checksWords(experiment.checks) || "none"}`,
    ...(read.start ? startLines(read, read.start) : []),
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
