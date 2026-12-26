import type { ExperimentRead } from "../application/experiments.js";
import type { ExperimentCheck, ExperimentSetup, ExperimentState } from "../domain/experiment.js";

const STATE_WORDS: Readonly<Record<ExperimentState, string>> = {
  draft: "Draft",
  running: "Running",
  held: "Held",
  paused: "Paused",
  ended: "Ended",
};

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
export function cannotStartWords({ cannotStart }: ExperimentRead): string {
  if (cannotStart.length === 0) return "Its set-up lacks nothing to start.";
  return `It can't start yet: ${cannotStart.map(({ reason }) => reason).join(" ")}`;
}

/** An Experiment on a line of the list. */
export function experimentLine({ experiment, hasFinalCheck }: ExperimentRead): string {
  return [
    `- ${experiment.title} (id ${experiment.id}): ${STATE_WORDS[experiment.state]}`,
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
    `- State: ${STATE_WORDS[experiment.state]}`,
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
  ].join("\n");
}

function listed(values: readonly string[]): string {
  return values.join(", ") || "none";
}
