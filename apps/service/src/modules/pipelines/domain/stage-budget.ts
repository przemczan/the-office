import type { AgentStage } from "./stage.js";
import type { BudgetReached, StageOutcome, StageRun } from "./stage-run.js";
import { runsOfLatestStart } from "./start-over.js";
import { countedTokens } from "./usage-history.js";

/**
 * A Consultation on the Task and what it used, input, output and cache writes. One called from
 * inside another carries the outermost one's Decision, start and asking Thread, as it counts to
 * whoever asked for that one.
 */
export interface ConsultationTokens {
  readonly tokens: number;
  readonly decisionId: string;
  readonly startedAt: Date;
  readonly askingThreadId: string;
}

/** The Stage's budget now: what it declares, plus every raise the user gave it in a Decision. */
export function stageBudget(stage: AgentStage, runs: readonly StageRun[]): number {
  return runs
    .filter(({ stageKey }) => stageKey === stage.key)
    .flatMap(({ decisions }) => decisions)
    .reduce(
      (budget, { kind, answer }) =>
        kind === "budget" && answer?.kind === "raise-budget" ? budget + answer.tokens : budget,
      stage.budget,
    );
}

/**
 * What the Stage has used itself (spec §2.3.1, "A Stage's Budget"): its runs since the Task's latest
 * Start over and the Consultations they asked for. `runs` are all the Task's, so a Consultation from
 * before a Start over is given to its own run, never to a later one.
 */
export function stageTokensUsed(
  stageKey: string,
  runs: readonly StageRun[],
  consultations: readonly ConsultationTokens[],
): number {
  const ownRuns = runsOfLatestStart(runs).filter((run) => run.stageKey === stageKey);
  const ownRunIds = new Set(ownRuns.map(({ id }) => id));
  const consulted = consultations.filter((consultation) => {
    const asking = askingRun(consultation, runs);
    return asking !== undefined && ownRunIds.has(asking.id);
  });
  return (
    ownRuns.reduce((sum, { tokens }) => sum + countedTokens(tokens), 0) +
    consulted.reduce((sum, { tokens }) => sum + tokens, 0)
  );
}

/**
 * The run that asked for the Consultation: the one keeping its Decision, or, as an Agent's own is
 * kept only once its turn ends, the latest that started before it in the Thread that asked.
 * Undefined for one asked from a Thread no run works in, such as a person's.
 */
function askingRun(
  { decisionId, askingThreadId, startedAt }: ConsultationTokens,
  runs: readonly StageRun[],
): StageRun | undefined {
  return (
    runs.find(({ decisions }) => decisions.some(({ id }) => id === decisionId)) ??
    runs.findLast((run) => run.threadId === askingThreadId && run.startedAt <= startedAt)
  );
}

/**
 * Whether the Stage's own tokens have reached its budget, checked before every engine call;
 * undefined while they haven't. `runs` are all the Task's: the tokens and the raises are both read
 * from those since its latest Start over.
 */
export function budgetReached(
  stage: AgentStage,
  runs: readonly StageRun[],
  consultations: readonly ConsultationTokens[],
): BudgetReached | undefined {
  const used = stageTokensUsed(stage.key, runs, consultations);
  const budget = stageBudget(stage, runsOfLatestStart(runs));
  return used >= budget ? { used, budget } : undefined;
}

/** How a run ends when its Stage reached its budget before an engine call. */
export function budgetOutcome(stageName: string, reached: BudgetReached): StageOutcome {
  return {
    status: "failed",
    error: `"${stageName}" reached its budget: it has used ${tokensWords(reached.used)} tokens of ${tokensWords(reached.budget)}. The Office stopped before the next engine call.`,
    budgetReached: reached,
  };
}

/** "250k" for 250,000 tokens; small counts as they are, as the web shows tokens. */
export function tokensWords(tokens: number): string {
  if (tokens < 1_000) return String(tokens);
  if (tokens < 10_000) return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.round(tokens / 1_000)}k`;
}
