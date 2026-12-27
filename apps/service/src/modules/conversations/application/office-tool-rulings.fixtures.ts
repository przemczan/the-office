import type { OfficeToolRegistry } from "../../engine/index.js";
import {
  oneOptionAnswer,
  type AnswerGivenBy,
  type Decision,
  type DecisionDraft,
} from "../domain/decision.js";
import { aDecision } from "../domain/decision.fixtures.js";
import { heldCallsWith, type Setup } from "./held-calls.fixtures.js";
import { OfficeToolRulings } from "./office-tool-rulings.js";
import type { ProposalService } from "./proposal-service.js";
import { ToolDayLimit } from "./tool-day-limit.js";
import type { WorkRecords } from "./work-records.js";

/** The ruling step over the registry's tools, for a Planner whose Authority is as `held` says. */
export function officeToolRulingsOver(
  registry: OfficeToolRegistry,
  held: Setup,
  {
    ownTasks = [],
    proposals = {},
    toolDayLimit = new ToolDayLimit(),
  }: {
    ownTasks?: readonly string[];
    proposals?: object;
    toolDayLimit?: ToolDayLimit;
  } = {},
) {
  const heldCalls = heldCallsWith(held);
  const work = {
    isOwnWork: (_roleKey: string, { id }: { id: string }) => Promise.resolve(ownTasks.includes(id)),
  } as unknown as WorkRecords;
  const rulings = new OfficeToolRulings(
    heldCalls.threads,
    heldCalls.roleCards,
    heldCalls.heldCalls,
    work,
    heldCalls.approvalHolds,
    registry,
    proposals as ProposalService,
    toolDayLimit,
  );
  return { ...heldCalls, rulings };
}

/** The approval a held call opened, answered with the option at `option`. */
export function answeredApproval(
  { questions }: DecisionDraft,
  option: number,
  givenBy: AnswerGivenBy = {},
): Decision {
  return aDecision({
    kind: "approval",
    questions,
    answer: {
      ...oneOptionAnswer(option),
      ...givenBy,
      answeredAt: new Date("2026-10-25T09:05:00.000Z"),
    },
  });
}
