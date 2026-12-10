import { AUTHORITY_AREA_GROUPS } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  AUTHORITY_AREAS,
  AUTHORITY_GROUPS,
  authorityInEffect,
  authorityProblems,
  CARETAKER_AUTHORITY,
  FROM_SCRATCH_AUTHORITY,
  hardSwitchesOf,
  heldToCap,
  placesAndElsewhere,
  presetAuthority,
  PROPOSAL,
  valuesTakenBy,
  type AuthorityGroup,
  type AuthoritySetting,
} from "./authority.js";
import { ALLOWED, ASK_ME, consult, NEVER } from "./hard-switches.js";
import {
  CARETAKER,
  CTO,
  DEVELOPER,
  DEVOPS,
  OFFICE_MANAGER,
  PLANNER,
  REVIEWER,
} from "./known-roles.js";
import { consultableRoleKeys } from "./presets.js";

const CONSULTABLE = consultableRoleKeys([]);

const ownAllowedOthersAskMe: AuthoritySetting = {
  kind: "own-and-others",
  own: ALLOWED,
  others: ASK_ME,
};

describe("the Authority's tool areas", () => {
  it("hold the same groups, in the same order, as the contracts' catalog the Office actions name", () => {
    const named = AUTHORITY_AREAS.filter(({ label }) => label !== null).map(({ rows }) =>
      rows.map(({ group }) => group),
    );

    expect(named).toEqual(Object.values(AUTHORITY_AREA_GROUPS));
  });

  it("explain every area and every row", () => {
    const descriptions = AUTHORITY_AREAS.flatMap((area) => [
      area.description,
      ...area.rows.map(({ description }) => description),
    ]);

    expect(descriptions.filter((description) => description.trim() === "")).toEqual([]);
  });
});

describe("Branches and worktrees, Discard uncommitted changes and Workstation commands", () => {
  // Design "agents and git state" › 4: no Proposal on rows whose tools act on state that moves,
  // and the destructive cap's Ask me or Never.
  it("takes every value but Proposal on Branches and worktrees and Workstation commands", () => {
    for (const group of ["branchesAndWorktrees", "workstationCommands"] as const) {
      expect(valuesTakenBy(group)).toEqual(["allowed", "consult", "ask-me", "never"]);
    }
  });

  it("takes Ask me or Never only on Discard uncommitted changes, the destructive row", () => {
    expect(valuesTakenBy("discardUncommittedChanges")).toEqual(["ask-me", "never"]);
  });

  it("holds the destructive row's Allowed, Consult and Proposal to Ask me", () => {
    for (const value of [ALLOWED, consult("devops"), PROPOSAL]) {
      expect(heldToCap("discardUncommittedChanges", value)).toEqual(ASK_ME);
    }
    for (const value of [ASK_ME, NEVER]) {
      expect(heldToCap("discardUncommittedChanges", value)).toEqual(value);
    }
  });

  it("reads a hand-edited Proposal as Ask me on a row that takes none, and keeps its other values", () => {
    for (const group of ["branchesAndWorktrees", "workstationCommands"] as const) {
      expect(heldToCap(group, PROPOSAL)).toEqual(ASK_ME);
      for (const value of [ALLOWED, consult("devops"), ASK_ME, NEVER]) {
        expect(heldToCap(group, value)).toEqual(value);
      }
    }
  });

  it("keeps Proposal on the trust anchor's and the other capped rows", () => {
    expect(heldToCap("changeRoles", PROPOSAL)).toEqual(PROPOSAL);
    expect(heldToCap("publishingSettings", PROPOSAL)).toEqual(PROPOSAL);
    expect(heldToCap("checks", PROPOSAL)).toEqual(PROPOSAL);
  });

  it("is Never on both new rows on every preset and from scratch", () => {
    const presets = [PLANNER, DEVELOPER, REVIEWER, CTO, DEVOPS, OFFICE_MANAGER, "release-manager"];
    for (const roleKey of presets) {
      expect(presetAuthority(roleKey).branchesAndWorktrees).toEqual(NEVER);
      expect(presetAuthority(roleKey).discardUncommittedChanges).toEqual(NEVER);
    }
    expect(FROM_SCRATCH_AUTHORITY.branchesAndWorktrees).toEqual(NEVER);
    expect(FROM_SCRATCH_AUTHORITY.discardUncommittedChanges).toEqual(NEVER);
  });

  it("reads both rows as Never on a stored card from before they were", () => {
    for (const roleKey of [DEVOPS, "release-manager"]) {
      const inEffect = authorityInEffect(roleKey, { checks: ALLOWED });
      expect(inEffect.branchesAndWorktrees).toEqual(NEVER);
      expect(inEffect.discardUncommittedChanges).toEqual(NEVER);
    }
  });

  it("is Ask me on both rows for the Caretaker", () => {
    expect(CARETAKER_AUTHORITY.branchesAndWorktrees).toEqual(ASK_ME);
    expect(CARETAKER_AUTHORITY.discardUncommittedChanges).toEqual(ASK_ME);
  });
});

describe("authorityProblems", () => {
  // Spec §6 › The trust anchor: a capped row takes Proposal, Ask me or Never only.
  it.each([
    "changeRoles",
    "continueAtGateOnOwnWork",
    "secretValues",
    "publishingSettings",
    "approveHeldCallsAndApplyProposals",
  ] as const)(
    "refuses Allowed and Consult on %s, and takes Proposal, Ask me and Never",
    (group) => {
      for (const value of [ALLOWED, consult("devops")]) {
        expect(authorityProblems("developer", { [group]: value }, CONSULTABLE)).toEqual([
          expect.stringContaining("takes Proposal, Ask me or Never only."),
        ]);
      }
      for (const value of [PROPOSAL, ASK_ME, NEVER]) {
        expect(authorityProblems("developer", { [group]: value }, CONSULTABLE)).toEqual([]);
      }
    },
  );

  it("takes Ask me or Never only on the destructive row", () => {
    for (const value of [ALLOWED, consult("devops"), PROPOSAL]) {
      expect(
        authorityProblems("developer", { discardUncommittedChanges: value }, CONSULTABLE),
      ).toEqual(["Discard uncommitted changes takes Ask me or Never only."]);
    }
    for (const value of [ASK_ME, NEVER]) {
      expect(
        authorityProblems("developer", { discardUncommittedChanges: value }, CONSULTABLE),
      ).toEqual([]);
    }
  });

  it.each([
    ["branchesAndWorktrees", "Branches and worktrees"],
    ["workstationCommands", "Workstation commands"],
  ] as const)("refuses Proposal on %s, which acts on state that moves", (group, label) => {
    expect(authorityProblems("developer", { [group]: PROPOSAL }, CONSULTABLE)).toEqual([
      `${label} takes Allowed, Consult, Ask me or Never only.`,
    ]);
    for (const value of [ALLOWED, consult("devops"), ASK_ME, NEVER]) {
      expect(authorityProblems("developer", { [group]: value }, CONSULTABLE)).toEqual([]);
    }
  });

  it.each(["runInstalls", "publishOutsideThePipeline"] as const)(
    "refuses Proposal on the followed %s, which no Office tool drafts",
    (group) => {
      expect(authorityProblems("developer", { [group]: PROPOSAL }, CONSULTABLE)).toEqual([
        expect.stringContaining("can't be Proposal: no Office tool drafts it."),
      ]);
    },
  );

  it("takes only Allowed or Never on a single tool that runs at once", () => {
    expect(authorityProblems("developer", { postLinkCard: ASK_ME }, CONSULTABLE)).toEqual([
      "post_link_card takes Allowed or Never only.",
    ]);
    expect(authorityProblems("developer", { postLinkCard: ALLOWED }, CONSULTABLE)).toEqual([]);
  });

  it("takes own and others' values on a record row only", () => {
    expect(
      authorityProblems("developer", { taskRecords: ownAllowedOthersAskMe }, CONSULTABLE),
    ).toEqual([]);
    expect(
      authorityProblems("developer", { movingWork: ownAllowedOthersAskMe }, CONSULTABLE),
    ).toEqual(["Moving work takes one value, the same on everyone's work."]);
  });

  // Spec §6 › The Files space by Agents: Write files is always a value in the work's places and
  // one elsewhere, each half taking the row's values; no other row takes that pair.
  it("takes only a pair in the work's places and elsewhere on Write files", () => {
    expect(
      authorityProblems(
        "developer",
        { writeFiles: placesAndElsewhere(ALLOWED, consult("cto")) },
        CONSULTABLE,
      ),
    ).toEqual([]);
    expect(
      authorityProblems(
        "developer",
        { writeFiles: placesAndElsewhere(PROPOSAL, NEVER) },
        CONSULTABLE,
      ),
    ).toEqual([]);
    for (const setting of [ALLOWED, NEVER, ownAllowedOthersAskMe]) {
      expect(authorityProblems("developer", { writeFiles: setting }, CONSULTABLE)).toEqual([
        "Write files takes a value in the work's places and one elsewhere.",
      ]);
    }
    expect(
      authorityProblems(
        "developer",
        { writeFiles: placesAndElsewhere(ALLOWED, consult("janitor")) },
        CONSULTABLE,
      ),
    ).toEqual(["Write files consults a Role The Office doesn't know."]);
  });

  it("refuses a pair in the work's places and elsewhere on any other row", () => {
    for (const group of ["readFiles", "taskRecords", "movingWork"] as const) {
      expect(
        authorityProblems(
          "developer",
          { [group]: placesAndElsewhere(ALLOWED, ASK_ME) },
          CONSULTABLE,
        ),
      ).toEqual([
        expect.stringContaining("takes no value in the work's places apart from elsewhere."),
      ]);
    }
  });

  it("marks Write files alone as taking a value in the work's places and one elsewhere", () => {
    const marked = AUTHORITY_AREAS.flatMap(({ rows }) => rows)
      .filter((row) => row.placesAndElsewhere)
      .map(({ group }) => group);

    expect(marked).toEqual(["writeFiles"]);
  });

  it("refuses a Consult of a Role The Office doesn't know, and of the Role itself", () => {
    expect(
      authorityProblems("developer", { runInstalls: consult("janitor") }, CONSULTABLE),
    ).toEqual(["Run installs consults a Role The Office doesn't know."]);
    expect(authorityProblems("devops", { checks: consult("devops") }, CONSULTABLE)).toEqual([
      "Checks can't consult the Role itself.",
    ]);
  });

  // The Plan's choice: a preset Role nobody has hired asks the user until it is.
  it("takes a Consult of a preset Role nobody has hired", () => {
    expect(authorityProblems("developer", { checks: consult("cto") }, CONSULTABLE)).toEqual([]);
  });

  it("refuses any row on the Caretaker, whose Authority is fixed", () => {
    expect(authorityProblems(CARETAKER, {}, CONSULTABLE)).toEqual([]);
    expect(authorityProblems(CARETAKER, { runInstalls: ALLOWED }, CONSULTABLE)).toEqual([
      "The Caretaker's Authority is fixed.",
    ]);
  });
});

describe("the Caretaker's Authority", () => {
  // Spec §2.2 › Caretaker: its reach before Authority, each drafting row Proposal,
  // Workstation commands and the moves of work at Ask me, Continue at a Gate on own work Never.
  it("is its fixed Authority whatever the card sets", () => {
    const askMe: AuthorityGroup[] = [
      "workstationCommands",
      "movingWork",
      "gatesAndRuns",
      "publishBranch",
      "branchesAndWorktrees",
      "discardUncommittedChanges",
      "initiativeRecords",
      "runningAnInitiative",
    ];
    const proposals: AuthorityGroup[] = [
      "changeRoles",
      "officeSettings",
      "skills",
      "pipelinesAndStageTemplates",
      "promptTemplates",
      "projectSettings",
    ];
    const expected = Object.fromEntries(
      AUTHORITY_GROUPS.map((group): [AuthorityGroup, AuthoritySetting] => {
        if (group === "taskRecords" || group === "ideas") return [group, ownAllowedOthersAskMe];
        if (group === "writeFiles") return [group, placesAndElsewhere(NEVER, NEVER)];
        if (askMe.includes(group)) return [group, ASK_ME];
        if (
          [
            "captureIdea",
            "runInstalls",
            "publishOutsideThePipeline",
            "readThePage",
            "operateThePage",
            "readFiles",
          ].includes(group)
        ) {
          return [group, ALLOWED];
        }
        return [group, proposals.includes(group) ? PROPOSAL : NEVER];
      }),
    );

    expect(CARETAKER_AUTHORITY).toEqual(expected);
    expect(CARETAKER_AUTHORITY.continueAtGateOnOwnWork).toEqual(NEVER);
    expect(authorityInEffect(CARETAKER, {})).toEqual(expected);
    expect(authorityInEffect(CARETAKER, { runInstalls: NEVER })).toEqual(expected);
  });
});

describe("hardSwitchesOf", () => {
  // Each preset's Hard switches before Authority (spec §6), Proposal read as Never.
  it.each([
    ["planner", [consult("devops"), NEVER, NEVER, NEVER]],
    ["developer", [consult("devops"), consult("cto"), NEVER, consult("devops")]],
    ["reviewer", [consult("devops"), NEVER, NEVER, NEVER]],
    ["cto", [consult("devops"), ASK_ME, NEVER, consult("devops")]],
    ["devops", [ALLOWED, consult("cto"), NEVER, ALLOWED]],
    ["office-manager", [NEVER, NEVER, NEVER, NEVER]],
    [CARETAKER, [ALLOWED, ALLOWED, NEVER, NEVER]],
  ] as const)("gives the %s preset's Hard switches at its defaults", (roleKey, switches) => {
    const [runInstalls, publishOutsideThePipeline, changeRoles, changeProjectSettings] = switches;
    expect(hardSwitchesOf(roleKey, {})).toEqual({
      runInstalls,
      publishOutsideThePipeline,
      changeRoles,
      changeProjectSettings,
    });
  });
});
