import type { OutOfReachStatement, StageOutcome, StageRun } from "./stage-run.js";

/**
 * How a Definition of Done statement only the user can check begins (spec §2.1.5). Matched here
 * alone: everything else asks `definitionOfDoneStandings`.
 */
const USERS_STATEMENT_START = "You check: ";

/**
 * Where a Definition of Done statement stands (spec §2.3.3): the user's own to check, as it begins
 * "You check: " or is Out of reach; else met, as reported; else still to meet, which alone raises
 * the question before Publish.
 */
export type StatementStanding = "yours" | "met" | "still-to-meet";

/** A Definition of Done statement, by its number from 1, with where it stands. */
export interface StandingStatement {
  readonly number: number;
  readonly statement: string;
  readonly standing: StatementStanding;
  /** Whether it begins "You check: ": the user's whatever an Agent reports. */
  readonly writtenForTheUser: boolean;
  /** The latest why, while it is Out of reach. */
  readonly outOfReachWhy: string | undefined;
}

/**
 * The numbers, from 1, of the Definition of Done statements Reported met (spec §2.3): met once any
 * Agent Stage run that ended done reported it, until a later report lists it as no longer met.
 * Script Stages report none. `runs` are the Task's, oldest first.
 */
export function reportedMet(runs: readonly StageRun[]): readonly number[] {
  return [...definitionOfDoneReports(outcomesOf(runs)).met].toSorted((one, other) => one - other);
}

/**
 * The statements Out of reach, by their numbers with the latest why, counted across reports as
 * `reportedMet` is: a statement later reported met, or as no longer met, is no longer Out of reach.
 */
export function reportedOutOfReach(runs: readonly StageRun[]): readonly OutOfReachStatement[] {
  return [...definitionOfDoneReports(outcomesOf(runs)).outOfReach]
    .map(([statement, why]) => ({ statement, why }))
    .toSorted((one, other) => one.statement - other.statement);
}

/** Where each statement stands after `runs`, the Task's, oldest first. */
export function definitionOfDoneStandings(
  definitionOfDone: readonly string[],
  runs: readonly StageRun[],
): StandingStatement[] {
  return definitionOfDoneStandingsIn(definitionOfDone, outcomesOf(runs));
}

/** `definitionOfDoneStandings` over the outcomes of the Task's runs, oldest first. */
export function definitionOfDoneStandingsIn(
  definitionOfDone: readonly string[],
  outcomes: readonly (StageOutcome | undefined)[],
): StandingStatement[] {
  const { met, outOfReach } = definitionOfDoneReports(outcomes);
  return definitionOfDone.map((statement, index) => {
    const number = index + 1;
    const writtenForTheUser = statement.trimStart().startsWith(USERS_STATEMENT_START);
    const outOfReachWhy = outOfReach.get(number);
    const reported = met.has(number) ? "met" : "still-to-meet";
    return {
      number,
      statement,
      standing: writtenForTheUser || outOfReachWhy !== undefined ? "yours" : reported,
      writtenForTheUser,
      outOfReachWhy,
    };
  });
}

/** The statements that stand as `standing` says. */
export function standingAs(
  standings: readonly StandingStatement[],
  standing: StatementStanding,
): StandingStatement[] {
  return standings.filter((each) => each.standing === standing);
}

/** Why a statement is left for the user to check on the Done Task. */
export type LeftToCheckReason = "yours" | "out-of-reach" | "not-reported-met";

/** A Definition of Done statement the Task ended with that the user is left to check. */
export interface LeftToCheck {
  readonly number: number;
  readonly statement: string;
  readonly reason: LeftToCheckReason;
  /** The latest why an Agent gave it as Out of reach with, when one did. */
  readonly why: string | undefined;
}

/**
 * What a Task that ends with `standings` leaves on its Check yourself list (spec §2.1.3): every
 * statement of the user's, and each still to meet that the check let through unasked, by its number.
 */
export function leftToCheck(
  standings: readonly StandingStatement[],
  letThrough: ReadonlySet<number>,
): LeftToCheck[] {
  return standings.flatMap((standing) => {
    const reason = leftToCheckReason(standing, letThrough);
    const { number, statement, outOfReachWhy: why } = standing;
    return reason ? [{ number, statement, reason, why }] : [];
  });
}

function leftToCheckReason(
  { number, standing, writtenForTheUser }: StandingStatement,
  letThrough: ReadonlySet<number>,
): LeftToCheckReason | undefined {
  if (standing === "yours") return writtenForTheUser ? "yours" : "out-of-reach";
  return standing === "still-to-meet" && letThrough.has(number) ? "not-reported-met" : undefined;
}

function outcomesOf(runs: readonly StageRun[]): (StageOutcome | undefined)[] {
  return runs.map(({ outcome }) => outcome);
}

/** What every Agent Stage's report so far adds up to. */
interface DefinitionOfDoneReports {
  readonly met: ReadonlySet<number>;
  /** The latest why, by the statement's number; never one in `met`. */
  readonly outOfReach: ReadonlyMap<number, string>;
}

/**
 * Folds the done Agent Stage runs' reports, oldest first: each adds what it reports met, takes back
 * what it lists as no longer met, be it met or Out of reach before, and then records its Out of
 * reach statements. Runs stored before reports counted across Stages fold the same way.
 */
function definitionOfDoneReports(
  outcomes: readonly (StageOutcome | undefined)[],
): DefinitionOfDoneReports {
  const met = new Set<number>();
  const outOfReach = new Map<number, string>();
  for (const outcome of outcomes) {
    if (outcome?.status !== "done" || !outcome.definitionOfDoneMet) continue;
    for (const statement of outcome.definitionOfDoneMet) {
      met.add(statement);
      outOfReach.delete(statement);
    }
    for (const statement of outcome.definitionOfDoneNoLongerMet ?? []) {
      met.delete(statement);
      outOfReach.delete(statement);
    }
    for (const { statement, why } of outcome.definitionOfDoneOutOfReach ?? []) {
      if (!met.has(statement)) outOfReach.set(statement, why);
    }
  }
  return { met, outOfReach };
}
