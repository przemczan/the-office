import { standingAs, type StandingStatement } from "./definition-of-done-reports.js";
import { agentStageFollowsGate, sendBackTargets } from "./gate.js";
import type { Stage } from "./stage.js";
import type { WalkAnswer } from "./stage-run.js";
import type { WalkDecision } from "./walk-decisions.js";

/** What the person deciding at a Gate reads: the Task's record as it stands as it reaches the Gate. */
export interface GateDecisionRecord {
  /** Each Definition of Done statement, with where it stands. */
  readonly definitionOfDone: readonly StandingStatement[];
  /** A few lines of what the Task's commits changed so far; undefined while nothing. */
  readonly changes: string | undefined;
  readonly worktreePath: string;
  /** The branch the Task's changes are counted from. */
  readonly baseBranch: string;
  /** The Task's Attachments, a line each with the id `read_attachment` reads them by. */
  readonly attachmentLines: readonly string[];
  readonly attachmentIds: readonly string[];
}

const CONTINUE = "Continue";

/**
 * The Decision a Task in Auto mode puts to a person at a Gate, in the user's place (spec §2.3.3):
 * Continue, or Send back to each Stage the Gate allows (`sendBackTargets`), with what they need to
 * judge the work: the Definition of Done, the changes, how to read the whole diff, the Attachments
 * and the Task's Stage history. Continue is recommended: sending back is their call to make with
 * what they find. Their comment becomes the notes of the later Agent Stages, or the feedback of
 * the Stage sent back to.
 */
export function autoModeGateDecision(
  stages: readonly Stage[],
  gate: Stage,
  record: GateDecisionRecord,
): WalkDecision {
  const targets = sendBackTargets(stages, gate.key);
  const notesRead = agentStageFollowsGate(stages, gate.key);
  const options: WalkAnswer[] = [
    { kind: "continue-at-gate", guidance: undefined },
    ...targets.map((target): WalkAnswer => ({
      kind: "send-back",
      to: target.key,
      guidance: undefined,
    })),
  ];
  return {
    kind: "gate",
    draft: {
      question: `At the Gate "${gate.name}": continue, or send the work back?`,
      context: gateContext(gate, record, notesRead),
      options: [CONTINUE, ...targets.map(({ name }) => `Send back to "${name}"`)],
      recommendation: {
        option: 0,
        reason: "Continue unless the diff or the Definition of Done shows something to fix first.",
      },
      ...(record.attachmentIds.length > 0 && { attachments: record.attachmentIds }),
    },
    options,
  };
}

/** The Stage that words of the person's own send the work back to: the last Agent Stage before it. */
export function lastAgentStageBefore(
  stages: readonly Stage[],
  gateKey: string,
): string | undefined {
  return sendBackTargets(stages, gateKey).findLast(({ kind }) => kind === "agent")?.key;
}

function gateContext(gate: Stage, record: GateDecisionRecord, notesRead: boolean): string {
  return [
    `The Task reached the Gate "${gate.name}" in Auto mode, so you decide here in the user's place.`,
    definitionOfDoneWords(record.definitionOfDone),
    `What the Task's commits changed so far:\n${record.changes ?? "Nothing yet."}`,
    `Read the whole diff in the Task's worktree, ${record.worktreePath}, with \`git diff ${record.baseBranch}...HEAD\`, and the files as they stand there.`,
    `The Task's Attachments, which you read with read_attachment by their ids:\n${record.attachmentLines.length === 0 ? "None." : record.attachmentLines.join("\n")}`,
    "What every Stage of the Task did, with its Handover note and commands, is in read_stage_history.",
    notesRead
      ? "Continue goes on to the Stages after the Gate, and your comment becomes the notes the later Agent Stages are briefed with."
      : "Continue goes on to the Stages after the Gate; no Agent Stage comes after it, so a comment would be read by nobody.",
    "Send back runs the Stage again with your comment as its feedback, so say what should change. Or answer in your own words: they go as feedback to the last Agent Stage before the Gate.",
  ].join("\n\n");
}

/** The Definition of Done, the user's own statements apart: nobody but the user can meet those. */
function definitionOfDoneWords(statements: readonly StandingStatement[]): string {
  if (statements.length === 0) return "The Definition of Done:\nNone.";
  const yours = standingAs(statements, "yours");
  const agents = statements
    .filter(({ standing }) => standing !== "yours")
    .map(
      ({ number, statement, standing }) =>
        `${number}. ${statement} (${standing === "met" ? "Reported met" : "not reported met"})`,
    );
  return [
    ...(agents.length > 0 ? [`The Definition of Done:\n${agents.join("\n")}`] : []),
    ...(yours.length > 0
      ? [
          `The user checks these statements of the Definition of Done themselves once the Task is Done, so they are no reason to send the work back:\n${yours.map(usersStatementLine).join("\n")}`,
        ]
      : []),
  ].join("\n\n");
}

function usersStatementLine({ number, statement, outOfReachWhy }: StandingStatement): string {
  return `${number}. ${statement}${outOfReachWhy === undefined ? "" : ` (Out of reach: ${outOfReachWhy})`}`;
}
