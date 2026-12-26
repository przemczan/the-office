import type {
  Attachment,
  ChangedFile,
  Role,
  StageRun,
  Task,
  TaskStage,
  TaskStages,
  TestResult,
} from "@the-office/contracts";
import { attachmentsOfGateRun } from "../attachments/attachment-rounds.ts";
import { continueLabel, type WaitingGate } from "./gate-words.ts";
import { reportedMetCount, YOURS_TO_CHECK, type DefinitionOfDoneReports } from "./work-words.ts";

/** What the Gate asks of the user, as the card and its slim bar say it. */
export function gateQuestion({
  next,
  readyToPublish,
}: Pick<WaitingGate, "next" | "readyToPublish">): string {
  if (readyToPublish) return "Look at the changes: nothing is published before you let it";
  return next
    ? `Look at the changes and let the work continue to ${next.name}`
    : "Look at the changes and let the work finish";
}

/** What the card and the window are headed with: the Stage the Gate stands before, or, last, itself. */
export function gateHeading({
  gate,
  next,
  readyToPublish,
}: Pick<WaitingGate, "gate" | "next" | "readyToPublish">): string {
  if (readyToPublish) return "Ready to publish";
  return next ? `Before ${next.name}` : gate.name;
}

/** The lines the Task changed; a binary file has none to count. */
export function linesChanged(files: readonly ChangedFile[]): {
  readonly added: number;
  readonly removed: number;
} {
  return {
    added: files.reduce((sum, { lines }) => sum + (lines?.added ?? 0), 0),
    removed: files.reduce((sum, { lines }) => sum + (lines?.removed ?? 0), 0),
  };
}

/**
 * The checks a Gate answers for: those before it. One after it, such as a Build, hasn't had its
 * turn, so it says nothing about the work the Gate shows.
 */
export function testsBeforeGate(
  results: readonly TestResult[],
  taskStages: readonly TaskStage[],
  { gate }: Pick<WaitingGate, "gate">,
): TestResult[] {
  const gateAt = taskStages.findIndex(({ stage }) => stage.key === gate.key);
  const before = taskStages.slice(0, gateAt).map(({ stage }) => stage.key);
  return results.filter(({ stageKey }) => before.includes(stageKey));
}

/** Of the checks before the Gate: "2 failed"; else "Not run" if any didn't, or none is; else "Passed". */
export function testsFact(results: readonly TestResult[]): string {
  const failed = results.filter(({ state }) => state === "failed").length;
  if (failed > 0) return `${failed} failed`;
  const allPassed = results.length > 0 && results.every(({ state }) => state === "passed");
  return allPassed ? "Passed" : "Not run";
}

/** The Reported met count, from the service's numbers; with nothing to report on, why. */
export function definitionOfDoneFact(
  { definitionOfDone }: Pick<Task, "definitionOfDone">,
  reports: DefinitionOfDoneReports,
): string {
  if (definitionOfDone.length === 0) return "None";
  const { met, total } = reportedMetCount(definitionOfDone, reports);
  return total === 0 ? YOURS_TO_CHECK : `${met} of ${total}`;
}

/** A Definition of Done statement of the user's own, with the latest why when it is Out of reach. */
export interface YourStatement {
  readonly statement: string;
  readonly outOfReachWhy: string | undefined;
}

/** The statements the Gate that is the Definition of Done check lists. */
export interface StatementsAtTheCheck {
  /** Still to meet, which Continue publishes over. */
  readonly unmet: readonly string[];
  /** The user's own, checked once the Task is Done: they hold nothing up. */
  readonly yours: readonly YourStatement[];
}

/**
 * The statements still to meet, and the user's own, when the Gate is the Definition of Done check
 * for the Publish after it (spec §2.3); none at any other Gate.
 */
export function statementsAtTheCheck(
  { definitionOfDone }: Pick<Task, "definitionOfDone">,
  taskStages: Pick<
    TaskStages,
    | "definitionOfDoneMet"
    | "definitionOfDoneYours"
    | "definitionOfDoneOutOfReach"
    | "gatesCheckingDefinitionOfDone"
  >,
  { gate }: Pick<WaitingGate, "gate">,
): StatementsAtTheCheck {
  if (!taskStages.gatesCheckingDefinitionOfDone.includes(gate.key)) return { unmet: [], yours: [] };
  const outOfReach = new Map(
    taskStages.definitionOfDoneOutOfReach.map(({ statement, why }) => [statement, why]),
  );
  const { definitionOfDoneMet: met, definitionOfDoneYours: yours } = taskStages;
  return {
    unmet: definitionOfDone.filter(
      (_, index) => !met.includes(index + 1) && !yours.includes(index + 1),
    ),
    yours: definitionOfDone.flatMap((statement, index) =>
      yours.includes(index + 1) ? [{ statement, outOfReachWhy: outOfReach.get(index + 1) }] : [],
    ),
  };
}

/** Continue's label, which says so when Continue publishes over statements still to meet. */
export function continueAtGateLabel(
  waiting: WaitingGate,
  { unmet }: Pick<StatementsAtTheCheck, "unmet">,
): string {
  if (unmet.length === 0) return continueLabel(waiting);
  return waiting.readyToPublish ? "Publish anyway" : "Continue and publish anyway";
}

/** The card's line of what the window shows as facts; the files are left out until they are known. */
export function gateFactsLine(
  filesChanged: number | undefined,
  checks: readonly TestResult[],
  definitionOfDone: string,
): string {
  const files =
    filesChanged === undefined
      ? []
      : [`${filesChanged} ${filesChanged === 1 ? "file" : "files"} changed`];
  return [
    ...files,
    testsWords(checks),
    `Definition of Done ${definitionOfDone.toLowerCase()}`,
  ].join(" · ");
}

function testsWords(checks: readonly TestResult[]): string {
  const failed = checks.filter(({ state }) => state === "failed").length;
  if (failed > 0) return `${failed} ${failed === 1 ? "test" : "tests"} failed`;
  return `tests ${testsFact(checks).toLowerCase()}`;
}

/** The Attachments of the run the Gate waits in, of every kind. */
export function attachmentsOfThisRound(
  attachments: readonly Attachment[],
  taskStages: readonly TaskStage[],
  { gate }: Pick<WaitingGate, "gate">,
): Attachment[] {
  const waitingRun = taskStages.find(({ stage }) => stage.key === gate.key)?.runs.at(-1);
  if (waitingRun === undefined || waitingRun.gateAction !== null) return [];
  return attachmentsOfGateRun(attachments, taskStages, waitingRun);
}

/** What the Gate card says when its choice was put to a person in Auto mode, or nobody could decide. */
export function autoModeGateLines(
  decision: StageRun["gateDecision"],
  roles: readonly Role[] | undefined,
): string[] {
  if (!decision || decision.answered) return [];
  const nameOf = (roleKey: string): string =>
    roles?.find(({ key }) => key === roleKey)?.card.name ?? roleKey;
  const passedOver = decision.passedOver.map(
    ({ roleKey, why }) => `${nameOf(roleKey)} was passed over: ${why}.`,
  );
  const decides =
    decision.putTo === null
      ? "Nobody could decide in your place, so it waits on you."
      : `In Auto mode, ${nameOf(decision.putTo)} decides here in your place. You can still continue or send the work back yourself.`;
  return [decides, ...passedOver];
}
