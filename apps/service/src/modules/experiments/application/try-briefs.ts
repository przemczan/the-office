import { Injectable } from "@nestjs/common";
import { PromptTemplates, type PromptTexts } from "../../prompt-templates/index.js";
import {
  EXPERIMENT_PROMPT_TEMPLATES,
  GO_ON_WITH_TRY,
  NEXT_TRY,
  TRIES_BRIEF,
  TRIES_BUDGET_SPENT,
  TRIES_HARD_LIMIT,
  TRIES_INSTRUCTIONS,
  TRY_NEEDS_TOOL,
} from "../domain/experiment-prompt-templates.js";
import { bestAmong, finishedAmong, type FinishedTry, type Try } from "../domain/experiment-try.js";
import { measured } from "../domain/scoring.js";
import { needsAFreshLook, type TryResult } from "../domain/tries-end.js";
import { improvementNeeded } from "../domain/try-comparison.js";
import { lockedWords, type WhatMayChange } from "../domain/what-may-change.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import type { TryingExperiment } from "./try-scoring.js";

/** The texts of one work on a try, read together, so an edit in Settings reaches the next. */
export interface TryTexts {
  readonly instructions: string;
  /** What a new session's Brief starts with. */
  readonly record: string;
  /** What is asked as the try begins. */
  readonly next: string;
  readonly needsTool: string;
  readonly budgetSpent: string;
  readonly hardLimit: string;
  /** What is asked when it goes on after being cut off, with the Agent's own note, if any. */
  goOn(note: string | undefined): string;
}

const RESULT_WORDS: Readonly<Record<TryResult, string>> = {
  kept: "Kept",
  undone: "Undone",
  "no-score": "No score",
};

/** Of the last run's output, as much as tells how it went. */
const OUTPUT_LINES = 20;
const OUTPUT_CHARACTERS = 2000;

/** What the Agent of an Experiment's tries is told (spec 2.21, "What the Agent is told"). */
@Injectable()
export class TryBriefs {
  constructor(
    private readonly prompts: PromptTemplates,
    private readonly runs: ScoringRunRepository,
  ) {}

  async textsFor(
    trying: TryingExperiment,
    tries: readonly Try[],
    made: Try,
    allowed: WhatMayChange,
  ): Promise<TryTexts> {
    const texts = await this.prompts.textsOf(EXPERIMENT_PROMPT_TEMPLATES);
    const finished = finishedAmong(tries);
    const last = finished.at(-1);
    const budgetLeft = budgetLeftWords(trying, finished.length);
    const number = String(made.number);
    return {
      instructions: texts.render(TRIES_INSTRUCTIONS, {}),
      record: await this.record(texts, trying, finished, allowed, budgetLeft),
      next: texts.render(NEXT_TRY, {
        number,
        last: last ? tryWords(last) : "",
        output: last ? await this.outputOf(trying.experiment.id, last.number) : "",
        budgetLeft,
        lookElsewhere: needsAFreshLook(finished.map(({ result }) => result)),
      }),
      needsTool: texts.render(TRY_NEEDS_TOOL, {}),
      budgetSpent: texts.render(TRIES_BUDGET_SPENT, {}),
      hardLimit: texts.render(TRIES_HARD_LIMIT, {}),
      goOn: (note) => texts.render(GO_ON_WITH_TRY, { number, note: note ?? "" }),
    };
  }

  private async record(
    texts: PromptTexts,
    { experiment, start, progress }: TryingExperiment,
    finished: readonly FinishedTry[],
    allowed: WhatMayChange,
    budgetLeft: string,
  ): Promise<string> {
    const ofStart = (await this.runs.of([experiment.id])).get(experiment.id) ?? [];
    const readings = ofStart.flatMap(({ end }) => end?.readings ?? []);
    const score = measured(readings, null);
    const unit = score?.unit ?? "";
    const needed = improvementNeeded(experiment.smallestImprovement, progress);
    return texts.render(TRIES_BRIEF, {
      title: experiment.title,
      goal: experiment.goal,
      better: experiment.better === "lower" ? "Lower" : "Higher",
      startScore: figure(score?.value, unit),
      bestScore: figure(bestAmong(finished)?.standing ?? score?.value, unit),
      judging: `A try is kept when it beats the best by at least ${rounded(needed)}% and no check gets worse; otherwise its change is undone.`,
      checks: start.plan.checks.map(({ check, command }, place) => {
        if (check.kind === "must-pass") return `${command?.name ?? check.command} must pass`;
        const number = measured(readings, place);
        return `“${check.label}” (${check.better} is better) may get worse by ${check.mayGetWorseBy}% at most; it was ${figure(number?.value, number?.unit ?? "")} at the start`;
      }),
      files: [...allowed.files],
      locked: lockedWords(allowed),
      budgetLeft,
      hasTries: finished.length > 0,
      tries: finished.map(tryWords),
    });
  }

  /** The last lines of what the score command printed for the try, or of the run that failed. */
  private async outputOf(experimentId: string, number: number): Promise<string> {
    const own = (await this.runs.ofTry(experimentId, number)).filter(({ ofBest }) => !ofBest);
    const told =
      own.findLast(({ end }) => end?.failed) ?? own.findLast(({ step }) => step.kind === "score");
    const output = told && (await this.runs.output(experimentId, told.id));
    if (!output?.trim()) return "";
    const lines = output.trimEnd().split("\n").slice(-OUTPUT_LINES).join("\n");
    return `The end of what ${told?.step.command.name} printed:\n${lines.slice(-OUTPUT_CHARACTERS)}`;
  }
}

function tryWords({ number, change, reason, score, standing, result, why }: FinishedTry): string {
  const told = [
    `Try ${number}: ${change || "no change"}.`,
    ...(reason ? [`Reason: ${reason}`] : []),
    ...(score ? [`Score: ${figure(standing ?? score.value, score.unit)}.`] : []),
    `${RESULT_WORDS[result]}${why ? `: ${why}` : "."}`,
  ];
  return told.join(" ");
}

function budgetLeftWords(
  { experiment: { tries, tokens }, progress }: TryingExperiment,
  finished: number,
): string {
  const left = [
    ...(tries === null ? [] : [`${tries - finished} of ${tries} tries`]),
    ...(tokens === null
      ? []
      : [`${Math.max(0, tokens - progress.tokensSpent)} of ${tokens} tokens`]),
  ];
  return `Left of the budget: ${left.join(" and ")}.`;
}

function figure(value: number | undefined, unit: string): string {
  return value === undefined ? "unknown" : `${rounded(value)}${unit}`;
}

function rounded(value: number): number {
  return Math.abs(value) >= 1000 ? Math.round(value) : Number(value.toPrecision(4));
}
