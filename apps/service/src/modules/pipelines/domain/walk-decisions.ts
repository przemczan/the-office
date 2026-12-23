import { createHash } from "node:crypto";
import {
  addressableStatements,
  RESTARTS_ASKED_AT,
  type RouteAtLimit,
  statementList,
  type UnmetOutOfReach,
  type WalkQuestion,
} from "./pipeline-walk.js";
import { routesWords } from "./proposed-routes.js";
import type { Route } from "./route.js";
import { isPublishStage, type Stage } from "./stage.js";
import { tokensWords } from "./stage-budget.js";
import type {
  AgentRunDecision,
  BudgetReached,
  StageDecision,
  StageRun,
  StageRunDecision,
  HoldingUser,
  WalkAnswer,
  WalkDecisionKind,
} from "./stage-run.js";

/**
 * How the user answers a Decision: one of its options, by its index, with the comments given
 * beside it as `guidance`, or in their own words. `answeredBy` is the Consultant who answered in
 * their place, by the key of their Role; an answer given for the user at their request is the
 * user's own, so it names nobody.
 */
export type DecisionAnswer = (
  | { readonly kind: "option"; readonly option: number; readonly guidance?: string }
  | { readonly kind: "free-answer"; readonly text: string }
) & {
  readonly answeredBy?: string;
  /** The user who answered a Gate's Decision themselves, as the Gate's action names them. */
  readonly answeredByUser?: HoldingUser;
};

/** A Decision the walk opens, worded for the user, with what each of its options does. */
export interface WalkDecision {
  readonly kind: WalkDecisionKind;
  readonly draft: StageDecision;
  /** What each of the draft's options does, in its order. */
  readonly options: readonly WalkAnswer[];
}

const CONTINUE_WITH_ISSUES = "Continue with the issues recorded";
const FOLLOW_ONCE_MORE = "Follow it once more";
const DROP_THE_TASK = "Drop the Task";
const MARK_DONE = "Mark the Task Done";
const CALL_IT_MET = "Call it met and publish";
const GUIDANCE_HINT = "Or answer in your own words: your answer guides one more round.";

/**
 * The Decision for what the walk asks (spec §2.3), The Office's: when a Stage fails with no
 * failure route left or reaches its budget, the route the walk would follow is at its limit, the
 * Definition of Done isn't reported met before Publish or as a Pipeline without one ends, The
 * Office restarted during a Stage too often, a conflict at Publish is left to the user, or no route
 * out of an ended Stage holds. The Agent asks its own with an Office tool, never through the walk.
 * The user always may answer in their own words (`walkAnswerOf`).
 */
export function walkDecision(run: StageRun, question: WalkQuestion): WalkDecision {
  switch (question.kind) {
    case "no-retries-left":
      return noRetriesLeft(question);
    case "route-limit":
      return routeLimitDecision(question);
    case "budget":
      return budgetDecision(question.stage, question.reached);
    case "definition-of-done":
      return definitionOfDoneNotMet(question);
    case "restart":
      return restartDecision(question.stage, run);
    case "base-moved":
      return baseMovedDecision(question.stage, question.error);
    case "branch-moved":
      return branchMovedDecision(question.stage, question.error);
    case "after-publishing-failed":
      return afterPublishingFailedDecision(question.stage, question.error);
    case "no-route-holds":
      return noRouteHolds(question);
  }
}

/**
 * The id of the walk's Decision of `kind` on the run, the same each time the walk asks it, as a run
 * keeps at most one of each kind: asking again after The Office stopped before the run kept it
 * finds the Decision opened then, so none is opened twice and the answer given to it counts. A
 * UUID (version 8, RFC 9562) made of a hash of the two.
 */
export function walkDecisionId(runId: string, kind: WalkDecisionKind): string {
  const hex = createHash("sha256").update(`${runId} ${kind}`).digest("hex");
  const variant = ((Number.parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/**
 * What the user's answer lets the walk do: the chosen option's, its comments guiding the round
 * when it is one more round or a send-back, keeps the branch or follows a route, or for words of
 * their own, the Agent's question answered, the first route followed with their words as its notes,
 * a failed Script Stage's work sent back to the last Agent Stage, or one more round, with their
 * words as its guidance (spec §2.3). The guidance names who gave it: the Consultant (`guidedBy`),
 * or the user when it names nobody.
 */
export function walkAnswerOf(decision: StageRunDecision, answer: DecisionAnswer): WalkAnswer {
  if (answer.kind === "option") {
    const chosen = decision.options[answer.option];
    if (!chosen) throw new Error(`Decision ${decision.id} has no option ${answer.option}.`);
    return withGuidance(chosen, answer);
  }
  const words = answer.text.trim();
  if (decision.kind === "agent") return { kind: "answered", answer: words };
  if (decision.kind === "gate") return gateWordsAnswer(decision, words, answer.answeredBy);
  if (decision.kind === "branch-moved") return { kind: "keep-branch", guidance: words };
  const firstRoute = decision.options[0];
  if (decision.kind === "no-route-holds" && firstRoute?.kind === "follow-route") {
    return { ...firstRoute, guidance: words };
  }
  const raise = decision.options.find(({ kind }) => kind === "raise-budget");
  if (decision.kind === "budget" && raise) return raise;
  const guidedBy = answer.answeredBy === undefined ? {} : { guidedBy: answer.answeredBy };
  // Words on a failed Script Stage's Decision go to an Agent who reads them, never into a rerun.
  const sendBack = decision.options.find(({ kind }) => kind === "send-back");
  if (sendBack?.kind === "send-back") return { ...sendBack, guidance: words, ...guidedBy };
  // On a route at its limit, the words follow that route once more.
  const again = decision.options.find(({ kind }) => kind === "one-more-round");
  return {
    kind: "one-more-round",
    guidance: words,
    ...guidedBy,
    ...(again?.kind === "one-more-round" && again.to !== undefined && { to: again.to }),
  };
}

/**
 * Words of the person's own at a Gate send the work back with them as feedback, to the last Agent
 * Stage before it; with no Agent Stage there, to the Stage nearest it, and with none, the work
 * continues with the words as notes.
 */
function gateWordsAnswer(
  decision: StageRunDecision,
  words: string,
  answeredBy: string | undefined,
): WalkAnswer {
  const guidedBy = answeredBy === undefined ? {} : { guidedBy: answeredBy };
  const nearest = decision.options.findLast((option) => option.kind === "send-back");
  const to =
    ("routing" in decision ? decision.routing?.wordsGoTo : undefined) ??
    (nearest?.kind === "send-back" ? nearest.to : undefined);
  if (to !== undefined) return { kind: "send-back", to, guidance: words, ...guidedBy };
  return { kind: "continue-at-gate", guidance: words, ...guidedBy };
}

/**
 * The chosen option, guided by the comments given beside it when it takes guidance. One more round
 * and a send-back name the Consultant who chose them even without comments, so `asksAConsultantFirst` puts the next
 * question to the user.
 */
function withGuidance(
  chosen: WalkAnswer,
  answer: Extract<DecisionAnswer, { kind: "option" }>,
): WalkAnswer {
  const guidance = answer.guidance?.trim();
  if (
    chosen.kind === "one-more-round" ||
    chosen.kind === "send-back" ||
    chosen.kind === "continue-at-gate"
  ) {
    return {
      ...chosen,
      ...(guidance && { guidance }),
      ...(answer.answeredBy !== undefined && { guidedBy: answer.answeredBy }),
    };
  }
  if (!guidance) return chosen;
  if (chosen.kind === "keep-branch") return { kind: "keep-branch", guidance };
  if (chosen.kind === "follow-route") return { ...chosen, guidance };
  return chosen;
}

/**
 * Whether The Office puts what the walk asks to a Consultant before the user, whoever holds Asked
 * first when a Stage runs out of tries (spec §2.3, "Who is asked"): a Stage failing with no failure
 * route left, unless a Consultant already sent that Stage on, or sent its work back, once in this
 * walk; a route at its
 * limit, unless a Consultant already let that route go once more in this walk; and a Publish's
 * after publishing line failing, the first time only, so a second failure reaches the user. Every
 * other question, budget limits included, is the user's.
 */
export function asksAConsultantFirst(question: WalkQuestion, runs: readonly StageRun[]): boolean {
  if (question.kind === "after-publishing-failed") {
    return !runs.some(
      ({ stageKey, decisions }) =>
        stageKey === question.stage.key &&
        decisions.some(({ kind }) => kind === "after-publishing-failed"),
    );
  }
  if (question.kind === "route-limit") {
    const { to } = question.atLimit.route;
    return !runs.some(
      ({ stageKey, decisions }) =>
        stageKey === question.stage.key &&
        decisions.some(
          ({ kind, answer }) =>
            kind === "route-limit" &&
            answer?.kind === "one-more-round" &&
            answer.guidedBy !== undefined &&
            answer.to === to,
        ),
    );
  }
  if (question.kind !== "no-retries-left") return false;
  return !runs.some(
    ({ stageKey, decisions }) =>
      stageKey === question.stage.key &&
      decisions.some(
        ({ kind, answer }) =>
          kind === "no-retries-left" &&
          (answer?.kind === "one-more-round" || answer?.kind === "send-back") &&
          answer.guidedBy !== undefined,
      ),
  );
}

/**
 * The Decision the Agent opened with an Office tool, as its run keeps it: each option answers its
 * question in the option's words.
 */
export function agentDecision(asked: StageDecision & { readonly id: string }): AgentRunDecision {
  return {
    id: asked.id,
    kind: "agent",
    question: asked.question,
    options: asked.options.map((option) => ({ kind: "answered", answer: option })),
    answer: undefined,
  };
}

/** Raising gives the Stage its declared budget again (research §7), counted from the tokens used. */
function budgetDecision(stage: Stage, { used, budget }: BudgetReached): WalkDecision {
  const declared = stage.kind === "agent" ? stage.budget : 0;
  // From what the Stage has used, so the raise always leaves the Stage its declared amount to use.
  const raised = Math.max(used, budget) + declared;
  const decision: WalkDecision = {
    kind: "budget",
    draft: {
      question: `"${stage.name}" reached its budget: it has used ${tokensWords(used)} tokens of ${tokensWords(budget)}. Raise it?`,
      context: `The budget counts this Stage's own input, output and cache-write tokens over all its runs, with the Consultations it asked for, leaving out cache reads. Raising it to ${tokensWords(raised)} runs "${stage.name}" again; what it did so far is committed.`,
      options: [`Raise it to ${tokensWords(raised)}`, DROP_THE_TASK],
      recommendation: {
        option: 0,
        reason:
          "The work goes on from where it stopped; drop it only if the Task isn't worth more.",
      },
    },
    options: [{ kind: "raise-budget", tokens: raised - budget }, { kind: "drop" }],
  };
  return decision;
}

/**
 * A Stage failed with no failure route left (spec §2.3, "When a Stage fails"): with one used up,
 * the user follows it once more, goes on by another route out of the Stage, continues with the
 * issues or drops the Task; with none, they run the Stage once more itself instead. A Script
 * Stage's failure can also be sent back to `sendBackTo`, the last Agent Stage the walk ran, which is
 * recommended and takes the words given, as rerunning the Script Stage with no change can't use
 * them. Once more stays first, as an Off-board Task's Retry answers the first option.
 */
function noRetriesLeft({
  stage,
  error,
  atLimit,
  others,
  sendBackTo,
}: Extract<WalkQuestion, { kind: "no-retries-left" }>): WalkDecision {
  const again = atLimit
    ? {
        question: `"${stage.name}" failed, and its failure route is used up: ${routeCountWords(stage, atLimit)}. What now?`,
        context: `${error}\n\nFollow it once more and the walk takes it one time past its limit. `,
        words: FOLLOW_ONCE_MORE,
        answer: { kind: "one-more-round", guidance: undefined, to: atLimit.route.to } as const,
      }
    : {
        question: `"${stage.name}" failed, with no failure route to follow. What now?`,
        context: `${error}\n\n`,
        words:
          stage.kind === "script" ? `Run "${stage.name}" again` : `Run "${stage.name}" once more`,
        answer: { kind: "one-more-round", guidance: undefined } as const,
      };
  const rest = {
    words: [...others.map(routeOptionWords), CONTINUE_WITH_ISSUES, DROP_THE_TASK],
    answers: [
      ...others.map(({ to }) => ({ kind: "follow-route", to }) as const),
      { kind: "accept-issues" },
      { kind: "drop" },
    ] as const,
  };
  if (sendBackTo) {
    return {
      kind: "no-retries-left",
      draft: {
        question: again.question,
        context: `${again.context}Or answer in your own words: the work goes back to "${sendBackTo.name}" with them as its guidance.`,
        options: [again.words, `Send back to "${sendBackTo.name}" with these words`, ...rest.words],
        recommendation: {
          option: 1,
          reason: `"${sendBackTo.name}" can fix what failed: the failure and your words go into its Brief. Run it again only when the failure may be flaky.`,
        },
      },
      options: [
        again.answer,
        { kind: "send-back", to: sendBackTo.key, guidance: undefined },
        ...rest.answers,
      ],
    };
  }
  const hint =
    stage.kind === "script"
      ? `No Agent Stage ran before "${stage.name}" in this walk, so the work can't be sent back to one. Words of your own ${atLimit ? "follow the route once more" : `run "${stage.name}" again`}, which no Agent reads.`
      : GUIDANCE_HINT;
  return {
    kind: "no-retries-left",
    draft: {
      question: again.question,
      context: `${again.context}${hint}`,
      options: [again.words, ...rest.words],
      recommendation: {
        option: 0,
        reason:
          stage.kind === "script" && !atLimit
            ? "It may pass when it runs again, if the failure was flaky."
            : "Another round may fix it: the failure goes into its Brief.",
      },
    },
    options: [again.answer, ...rest.answers],
  };
}

/**
 * The route the walk would follow out of the ended Stage is at its limit (spec §2.3, "When a limit
 * runs out"): the user follows it once more, goes on by another route out of the Stage whatever its
 * condition, or drops the Task. Words of their own follow it once more and go with the Stages after
 * it, as a Gate's notes do.
 */
function routeLimitDecision({
  stage,
  atLimit,
  others,
  note,
}: Extract<WalkQuestion, { kind: "route-limit" }>): WalkDecision {
  const words = note === undefined ? "" : `${note}\n\n`;
  return {
    kind: "route-limit",
    draft: {
      question: `${routeCountWords(stage, atLimit)}. What now?`,
      context: `${words}Follow it once more and the walk takes it one time past its limit. Or answer in your own words: the walk follows it once more, and your answer goes with the Stages after it.`,
      options: [FOLLOW_ONCE_MORE, ...others.map(routeOptionWords), DROP_THE_TASK],
      recommendation: {
        option: 0,
        reason: "It is the route the Pipeline chose: one more time may settle what it is for.",
      },
    },
    options: [
      { kind: "one-more-round", guidance: undefined, to: atLimit.route.to },
      ...others.map(({ to }) => ({ kind: "follow-route", to }) as const),
      { kind: "drop" },
    ],
  };
}

/** "Tests" has sent the work back to "Implement" 3 times, at most 3. */
function routeCountWords(stage: Stage, { route, times, limit, back }: RouteAtLimit): string {
  const target = route.to === null ? "End" : `"${route.toName ?? route.to}"`;
  return `"${stage.name}" has sent the work ${back ? "back" : "on"} to ${target} ${timesWords(times)}, at most ${limit}`;
}

function timesWords(times: number): string {
  return times === 1 ? "once" : times === 2 ? "twice" : `${times} times`;
}

/** Another round can't help here: only the user knows what the move was (spec §2.3). */
function branchMovedDecision(stage: Stage, error: string): WalkDecision {
  return {
    kind: "branch-moved",
    draft: {
      question: `The Task's branch moved outside The Office, so "${stage.name}" didn't start. What now?`,
      context: `${error}\n\nOr answer in your own words: the branch stays as it is, and your answer guides the Stage.`,
      options: [
        "Keep the branch as it is",
        `I put the branch back: run "${stage.name}" again`,
        DROP_THE_TASK,
      ],
      recommendation: {
        option: 0,
        reason: "The Stage goes on from the branch as it is now, so nothing on it is lost.",
      },
    },
    options: [
      { kind: "keep-branch", guidance: undefined },
      { kind: "one-more-round", guidance: undefined },
      { kind: "drop" },
    ],
  };
}

/**
 * None of the routes out of the Stage holds, or one can't be weighed, as `why` says (spec §2.3,
 * "When no route holds"): the user follows one of them anyway, the first recommended as the
 * Pipeline puts it first, or drops the Task. Words of their own follow the first route and go with
 * the Stages after it, as a Gate's notes do. An Agent Stage that ended done with none of its choice
 * rows chosen says so.
 */
function noRouteHolds({
  stage,
  routes,
  why,
  choseNone,
}: Extract<WalkQuestion, { kind: "no-route-holds" }>): WalkDecision {
  const question =
    why === undefined
      ? `None of the routes out of "${stage.name}" holds. Where does the walk go on?`
      : `The Office can't weigh a route out of "${stage.name}": ${why} Where does the walk go on?`;
  const noChoice = choseNone ? ` The Agent of "${stage.name}" chose none of its choices.` : "";
  return {
    kind: "no-route-holds",
    draft: {
      question,
      context: `"${stage.name}" goes ${routesWords(routes)}.${noChoice}\n\nOr answer in your own words: the walk follows the first route, and your answer goes with the Stages after it.`,
      options: [...routes.map(routeOptionWords), DROP_THE_TASK],
      recommendation: {
        option: 0,
        reason: "It is the route the Pipeline weighs first.",
      },
    },
    options: [...routes.map(({ to }) => ({ kind: "follow-route", to }) as const), { kind: "drop" }],
  };
}

function routeOptionWords({ to, toName }: Route): string {
  return to === null ? "End the Pipeline here" : `Go on to ${toName ?? to}`;
}

/**
 * The work shipped, so going back can't help (spec §2.3 Loops): run the after line again, never
 * publishing again, or go on with the failure noted.
 */
function afterPublishingFailedDecision(stage: Stage, error: string): WalkDecision {
  return {
    kind: "after-publishing-failed",
    draft: {
      question: `"${stage.name}" published the work, but the Project's after publishing line failed. What now?`,
      context: `${error}\n\nThe work has shipped and the Task's worktree is kept. Retry runs only the after publishing line, never publishing again; Continue marks "${stage.name}" done with the failure noted, removes the worktree and goes on. Or answer in your own words: the after publishing line runs again.`,
      options: ["Retry the after publishing line", "Continue"],
      recommendation: {
        option: 0,
        reason: "Fix what the line needs, such as a Secret variable, then run it again.",
      },
    },
    options: [{ kind: "one-more-round", guidance: undefined }, { kind: "accept-issues" }],
  };
}

/**
 * The `RESTARTS_ASKED_AT`th restart in a row during the Stage, which may be a crash loop, so The
 * Office stops going on by itself (spec §2.4); words of the user's own go into the next run.
 */
function restartDecision(stage: Stage, { id, outcome }: StageRun): WalkDecision {
  if (outcome?.status !== "failed" || outcome.interrupted !== "restart") {
    throw new Error(`Stage run ${id} didn't end as The Office restarted.`);
  }
  const times = RESTART_TIMES[RESTARTS_ASKED_AT] ?? `${RESTARTS_ASKED_AT} times`;
  return {
    kind: "restart",
    draft: {
      question: `The Office restarted ${times} in a row during "${stage.name}". Run it again?`,
      context: `${outcome.error}\n\nThe Office goes on by itself after a restart, but not after ${times} in a row during one Stage, in case the Stage itself makes it stop. Or answer in your own words: your answer goes with the Stage as it runs again.`,
      options: [`Run "${stage.name}" again`, DROP_THE_TASK],
      recommendation: {
        option: 0,
        reason:
          "The Stage goes on with the edits it kept, unless something keeps stopping The Office.",
      },
    },
    options: [{ kind: "one-more-round", guidance: undefined }, { kind: "drop" }],
  };
}

const RESTART_TIMES: Readonly<Record<number, string>> = { 2: "twice", 3: "three times" };

/**
 * A conflict the user decides about directly (spec §2.3.4, "Conflicts in the flow"): a Publish
 * Stage's Conflict that none of its routes takes, or a Stage of conflict handling that failed with
 * no failure route, whose merge they resolve in the worktree, where The Office left it.
 */
function baseMovedDecision(stage: Stage, error: string): WalkDecision {
  if (isPublishStage(stage)) return conflictWithNobodyToResolve(stage, error);
  return {
    kind: "base-moved",
    draft: {
      question: `"${stage.name}" couldn't resolve the Task's conflict with the base branch. What now?`,
      context: `${error}\n\nThe Office merged the base branch into the Task's branch and left the conflicted files in the Task's worktree. Resolve them there yourself, removing every conflict marker without committing, then choose the first option: The Office commits the merge and the Pipeline goes on to Publish. Or answer in your own words: your answer guides one more round of "${stage.name}".`,
      options: ["I resolved it in the worktree", DROP_THE_TASK],
      recommendation: {
        option: 0,
        reason: "The branch keeps the Task's work; it publishes once the conflict is resolved.",
      },
    },
    options: [{ kind: "resolved-in-worktree" }, { kind: "drop" }],
  };
}

/**
 * A Publish Stage ended Conflict and none of its routes takes it (spec §2.3.4, "Publish's
 * results"): the user resolves it themselves in the worktree and publishes again, or drops the
 * Task. An older Decision's Continue without publishing still replays.
 */
function conflictWithNobodyToResolve(stage: Stage, error: string): WalkDecision {
  return {
    kind: "base-moved",
    draft: {
      question: `"${stage.name}" can't publish: the Task's branch conflicts with the base branch. What now?`,
      context: `${error}\n\nNo route of "${stage.name}" takes a conflict. Resolve it yourself in the Task's worktree, then publish again: "${stage.name}" runs again and publishes once the branch no longer conflicts with the base branch.`,
      options: ["Publish again", DROP_THE_TASK],
      recommendation: {
        option: 0,
        reason: "The branch keeps the Task's work; it publishes once the conflict is gone.",
      },
    },
    options: [{ kind: "one-more-round", guidance: undefined }, { kind: "drop" }],
  };
}

/**
 * The Definition of Done not reported met, before Publish or at the end of a Pipeline without one:
 * the statements `again` can address apart from those Out of reach, which the user checks. With
 * none to address, another round can't meet them, so calling it met (or Done) is recommended.
 */
function definitionOfDoneNotMet({
  unmet,
  outOfReach,
  again,
  before,
}: Extract<WalkQuestion, { kind: "definition-of-done" }>): WalkDecision {
  const addressable = addressableStatements(unmet, outOfReach);
  const markDone = before ? CALL_IT_MET : MARK_DONE;
  const context = notMetContext(unmet, addressable, outOfReach, again);
  const recommendation =
    addressable.length > 0
      ? {
          option: 0,
          reason:
            outOfReach.length === 0
              ? "What is left goes into its Brief, so the Agent can finish it."
              : "What it can address goes into its Brief, so the Agent can finish it; the rest is yours to check.",
        }
      : {
          option: 1,
          reason: `Another round of "${again.name}" can't meet them: check those statements yourself first, then ${before ? "call it met" : "mark it done"}.`,
        };
  return {
    kind: "definition-of-done",
    draft: {
      question: before
        ? `The Stages before ${before.name} ended, but the Definition of Done isn't reported met. What now?`
        : "The Pipeline ended, but the Definition of Done isn't reported met. What now?",
      context: `${context}\n\n${GUIDANCE_HINT}`,
      options: [`Run "${again.name}" once more`, markDone, DROP_THE_TASK],
      recommendation,
    },
    options: [
      { kind: "one-more-round", guidance: undefined },
      { kind: "mark-done" },
      { kind: "drop" },
    ],
  };
}

/** The unmet statements as one list, or apart: what `again` can address and what the user checks. */
function notMetContext(
  unmet: readonly string[],
  addressable: readonly string[],
  outOfReach: readonly UnmetOutOfReach[],
  again: Stage,
): string {
  if (outOfReach.length === 0) return `Not reported met:\n${statementList(unmet)}`;
  const unreachable = outOfReach.map(({ statement, why }) => `- ${statement} (${why})`).join("\n");
  const userChecks = `"${again.name}" can't verify these, so check them yourself:\n${unreachable}`;
  if (addressable.length === 0) return userChecks;
  return `"${again.name}" can address:\n${statementList(addressable)}\n\n${userChecks}`;
}

/** A failure the user chose to continue with, which later commit messages name. */
export interface AcceptedIssue {
  readonly stageName: string;
  readonly error: string;
}

/** The failures the user chose to continue with, in the order they happened. */
export function acceptedIssues(
  stages: readonly Stage[],
  runs: readonly StageRun[],
): AcceptedIssue[] {
  return runs.flatMap(({ stageKey, outcome, decisions }) => {
    const accepted = decisions.some(
      ({ kind, answer }) =>
        (kind === "no-retries-left" ||
          kind === "base-moved" ||
          kind === "after-publishing-failed") &&
        answer?.kind === "accept-issues",
    );
    if (!accepted || outcome?.status !== "failed") return [];
    const stageName = stages.find(({ key }) => key === stageKey)?.name ?? stageKey;
    return [{ stageName, error: outcome.error }];
  });
}
