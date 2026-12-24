import {
  authorityGroupSchema,
  type AuthorityArea,
  type AuthorityInEffect,
  type AuthorityRow,
} from "@the-office/contracts";
import { AUTHORITY_ROW_LABELS } from "./role-card-words.ts";

/** Every row Never: what a fixture's Role stands at when its Authority doesn't matter. */
export const NEVER_EVERYWHERE: AuthorityInEffect = Object.fromEntries(
  authorityGroupSchema.options.map((group) => [group, { kind: "never" }]),
) as AuthorityInEffect;

const ALL_VALUES: AuthorityRow["values"] = ["allowed", "consult", "ask-me", "proposal", "never"];
const CAPPED_VALUES: AuthorityRow["values"] = ["proposal", "ask-me", "never"];
const DESTRUCTIVE_VALUES: AuthorityRow["values"] = ["ask-me", "never"];
const NO_PROPOSAL_VALUES: AuthorityRow["values"] = ["allowed", "consult", "ask-me", "never"];

function row(group: AuthorityRow["group"], more: Partial<AuthorityRow> = {}): AuthorityRow {
  const cap = more.cap ?? null;
  return {
    group,
    label: AUTHORITY_ROW_LABELS[group],
    description: `What ${AUTHORITY_ROW_LABELS[group]} holds.`,
    cap,
    ownAndOthers: false,
    placesAndElsewhere: false,
    followed: false,
    enforcedOn: null,
    values: cap === "destructive" ? DESTRUCTIVE_VALUES : cap ? CAPPED_VALUES : ALL_VALUES,
    // No cap holds the Caretaker's rows.
    caretakerValues: cap === "destructive" ? NO_PROPOSAL_VALUES : (more.values ?? ALL_VALUES),
    ...more,
  };
}

/** A few areas of `/role-card-options`' Authority, in the shape the service gives them. */
export const AUTHORITY_AREAS: readonly AuthorityArea[] = [
  {
    label: "Work",
    description: "Tasks and their Gates.",
    rows: [
      row("taskRecords", { ownAndOthers: true }),
      row("movingWork"),
      row("gatesAndRuns"),
      row("continueAtGateOnOwnWork", { cap: "trust-anchor" }),
      row("branchesAndWorktrees", { values: NO_PROPOSAL_VALUES }),
      row("discardUncommittedChanges", { cap: "destructive" }),
    ],
  },
  {
    label: "People and Roles",
    description: "Hiring and changing Roles.",
    rows: [row("changeRoles", { cap: "trust-anchor" }), row("memoryAndAvatar")],
  },
  {
    label: "Files space",
    description: "Reading and writing the Files spaces.",
    rows: [row("readFiles"), row("writeFiles", { placesAndElsewhere: true })],
  },
  {
    label: "Operations",
    description: "The fire alarm, checks, and updates and restarts of The Office.",
    rows: [row("updatesAndRestarts"), row("workstationCommands", { values: NO_PROPOSAL_VALUES })],
  },
  {
    label: null,
    description: "The followed groups.",
    rows: [
      row("runInstalls", {
        followed: true,
        enforcedOn: "run_environment_check",
        values: NO_PROPOSAL_VALUES,
      }),
      row("publishOutsideThePipeline", {
        followed: true,
        values: NO_PROPOSAL_VALUES,
      }),
      row("approveHeldCallsAndApplyProposals", { cap: "trust-anchor" }),
    ],
  },
];
