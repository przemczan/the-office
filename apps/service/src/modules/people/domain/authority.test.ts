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
      expect(valuesTakenBy(DEVELOPER, group)).toEqual(["allowed", "consult", "ask-me", "never"]);
    }
  });

  it("takes Ask me or Never only on Discard uncommitted changes, the destructive row", () => {
    expect(valuesTakenBy(DEVELOPER, "discardUncommittedChanges")).toEqual(["ask-me", "never"]);
  });

  it("holds the destructive row's Allowed, Consult and Proposal to Ask me", () => {
    for (const value of [ALLOWED, consult("devops"), PROPOSAL]) {
      expect(heldToCap(DEVELOPER, "discardUncommittedChanges", value)).toEqual(ASK_ME);
    }
    for (const value of [ASK_ME, NEVER]) {
      expect(heldToCap(DEVELOPER, "discardUncommittedChanges", value)).toEqual(value);
    }
  });

  it("reads a hand-edited Proposal as Ask me on a row that takes none, and keeps its other values", () => {
    for (const group of ["branchesAndWorktrees", "workstationCommands"] as const) {
      expect(heldToCap(DEVELOPER, group, PROPOSAL)).toEqual(ASK_ME);
      for (const value of [ALLOWED, consult("devops"), ASK_ME, NEVER]) {
        expect(heldToCap(DEVELOPER, group, value)).toEqual(value);
      }
    }
  });

  it("keeps Proposal on the trust anchor's and the other capped rows", () => {
    expect(heldToCap(DEVELOPER, "changeRoles", PROPOSAL)).toEqual(PROPOSAL);
    expect(heldToCap(DEVELOPER, "publishingSettings", PROPOSAL)).toEqual(PROPOSAL);
    expect(heldToCap(DEVELOPER, "checks", PROPOSAL)).toEqual(PROPOSAL);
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

  it.each(["developer", CARETAKER])(
    "takes only Allowed or Never on Give tools access of %s",
    (key) => {
      for (const value of [ASK_ME, PROPOSAL, consult("cto")]) {
        expect(authorityProblems(key, { giveToolsAccess: value }, CONSULTABLE)).toEqual([
          "Give tools access takes Allowed or Never only.",
        ]);
      }
      expect(authorityProblems(key, { giveToolsAccess: ALLOWED }, CONSULTABLE)).toEqual([]);
    },
  );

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
});

/** The one row that only drafts: the Caretaker's stands at Proposal, like anyone's. */
const ONLY_DRAFTS = "proposeCommandsAndNotes";
const RUNNING_GROUPS = AUTHORITY_GROUPS.filter((group) => group !== ONLY_DRAFTS);

describe("Propose commands and Notes", () => {
  // Spec §6 › Installed apps by Agents: Proposal or Never, so no Agent ever sets a command itself.
  it.each([DEVOPS, CARETAKER])("takes Proposal or Never alone on the card of %s", (roleKey) => {
    expect(valuesTakenBy(roleKey, ONLY_DRAFTS)).toEqual(["proposal", "never"]);
    expect(authorityInEffect(roleKey, {})[ONLY_DRAFTS]).toEqual(PROPOSAL);
    expect(authorityProblems(roleKey, { [ONLY_DRAFTS]: ALLOWED }, CONSULTABLE)).toEqual([
      "Propose commands and Notes takes Proposal or Never only.",
    ]);
  });

  it.each([DEVOPS, CARETAKER])("reads any other value on the card of %s as Proposal", (roleKey) => {
    for (const value of [ALLOWED, consult("cto"), ASK_ME, PROPOSAL]) {
      expect(heldToCap(roleKey, ONLY_DRAFTS, value)).toEqual(PROPOSAL);
    }
    expect(heldToCap(roleKey, ONLY_DRAFTS, NEVER)).toEqual(NEVER);
  });
});

describe("the Caretaker's Authority", () => {
  // Spec §2.2 › Caretaker: Allowed on every row until the user changes one, past every cap.
  it("is Allowed by default on every row but the one that only drafts and Give tools access", () => {
    expect(authorityInEffect(CARETAKER, {}).giveToolsAccess).toEqual(NEVER);
    for (const group of RUNNING_GROUPS.filter((each) => each !== "giveToolsAccess")) {
      expect(authorityInEffect(CARETAKER, {})[group]).toEqual(
        group === "writeFiles" ? placesAndElsewhere(ALLOWED, ALLOWED) : ALLOWED,
      );
    }
  });

  it("takes Allowed on each of those rows, and holds none to a cap", () => {
    for (const group of RUNNING_GROUPS) {
      const setting = group === "writeFiles" ? placesAndElsewhere(ALLOWED, ALLOWED) : ALLOWED;
      expect(authorityProblems(CARETAKER, { [group]: setting }, CONSULTABLE)).toEqual([]);
      expect(valuesTakenBy(CARETAKER, group)).toContain("allowed");
      expect(heldToCap(CARETAKER, group, ALLOWED)).toEqual(ALLOWED);
    }
  });

  it("reads each row the card sets over the default", () => {
    expect(authorityInEffect(CARETAKER, { changeRoles: ASK_ME })).toEqual({
      ...CARETAKER_AUTHORITY,
      changeRoles: ASK_ME,
    });
  });

  it("takes no Proposal to discard and no Consult on approvals, which would mean nothing", () => {
    expect(valuesTakenBy(CARETAKER, "discardUncommittedChanges")).toEqual([
      "allowed",
      "consult",
      "ask-me",
      "never",
    ]);
    expect(heldToCap(CARETAKER, "discardUncommittedChanges", PROPOSAL)).toEqual(ASK_ME);
    expect(valuesTakenBy(CARETAKER, "approveHeldCallsAndApplyProposals")).toEqual([
      "allowed",
      "ask-me",
      "proposal",
      "never",
    ]);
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
    [CARETAKER, [ALLOWED, ALLOWED, ALLOWED, ALLOWED]],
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
