import { describe, expect, it } from "vitest";
import { givenByPerson, type RowToGive } from "./access-by-person.js";
import { DECLARATION_DEFAULTS, type Declaration } from "./declaration.js";
import type { SavedData } from "./saved-data.js";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import type { ShelfTool } from "./shelf-tool.js";
import type { SetSecret } from "./tool-secret.js";

const NOW = new Date("2026-12-27T10:00:00Z");
const ANN = { userId: "user-ann", name: "Ann Lee" };
const TOOL: ShelfTool = {
  id: "tool",
  name: "Bins",
  whatItDoes: "Says which bin goes out.",
  icon: "trash-2",
  colour: "green",
  example: null,
  versionInUse: 1,
  waitingVersion: 2,
  lastVersion: 2,
  access: {},
  projects: {},
  installedApps: {},
  people: {},
  accessGivers: {},
  siteGivers: {},
  tokenLimit: null,
  sites: [],
  switchedOff: null,
  removed: null,
  backgroundStopped: null,
  backgroundResumedAt: null,
  schedule: null,
  scheduleNextDueAt: null,
};
const DATA: SavedData = { values: 0, bytes: 0, dataFormat: 1, changedAt: null, copies: [] };
const KEY = { site: "api.example.com", header: "Authorization", before: "Bearer ", why: "Prices." };
const SET: SetSecret = { ...KEY, name: "Prices key", setBy: ANN, setAt: NOW };
const RIGHTS = {
  web: true,
  anyCommand: true,
  captureIdeas: true,
  createTasks: true,
  changeWork: true,
  moveWork: true,
  readFiles: true,
  writeFiles: true,
  lookAtApps: true,
  closedApps: { status: [], logs: ["ledger"] },
};

interface Given {
  readonly version?: number;
  readonly declares?: Partial<Declaration>;
  readonly data?: Partial<SavedData>;
  readonly secrets?: readonly SetSecret[];
  readonly rows?: readonly RowToGive[];
  readonly sites?: readonly string[];
}

/** The Planner gives access to a version Ann's own version was changed into by the CTO. */
function give({ version = 2, declares, data, secrets = [], rows = [], sites = [] }: Given) {
  const declaration: Declaration = {
    ...DECLARATION_DEFAULTS,
    format: 1,
    page: "index.html",
    sites: {},
    ...declares,
  };
  const byUser = { kind: "user", user: ANN } as const;
  return givenByPerson(
    {
      tool: TOOL,
      versions: new Map([
        [1, { author: byUser, madeFrom: null, declaration, waitsFor: [], allowed: null }],
        [
          2,
          {
            author: { kind: "person", roleKey: "cto", askedBy: ANN },
            madeFrom: 1,
            declaration,
            waitsFor: [],
            allowed: null,
          },
        ],
      ]),
      data: { ...DATA, ...data },
      secrets,
    },
    version,
    { rows, sites },
    { roleKey: "planner", rights: RIGHTS },
  );
}

function refusalOf(given: Given): string {
  try {
    give(given);
  } catch (error) {
    if (error instanceof ShelfToolRefused) return error.reasons.join(" ");
    throw error;
  }
  throw new Error("It wasn't refused.");
}

const logsOf = (app: string): RowToGive => ({
  key: "read-installed-app-logs",
  setting: "allowed",
  projects: [],
  installedApps: [app],
});

describe("what a person may give a tool", () => {
  it("leaves a version with a secret to the user, whether it names one or one is set", () => {
    expect(refusalOf({ declares: { secrets: { "Prices key": KEY } } })).toContain("a secret");
    expect(refusalOf({ secrets: [SET] })).toContain("a secret");
  });

  it("leaves the whole internet to the user for a tool held to named sites", () => {
    expect(refusalOf({ declares: { sites: null } })).toContain("the whole internet");
  });

  it("leaves the choice of the data an older version starts with to the user", () => {
    const newer = { values: 3, dataFormat: 2 };
    expect(refusalOf({ data: newer })).toContain("which saved data it starts with");
    expect(give({ data: { ...newer, values: 0 } })).toMatchObject({ access: {} });
  });

  it("gives the logs of an Installed app only when they are open to the person", () => {
    const declares = { access: { "read-installed-app-logs": "Errors." } };
    expect(refusalOf({ declares, rows: [logsOf("ledger")] })).toContain("by your Role card");
    expect(give({ declares, rows: [logsOf("radar")] }).installedApps).toEqual({
      "read-installed-app-logs": ["radar"],
    });
  });

  it("checks every Installed app of a row named twice, on the version in use too", () => {
    const declares = { access: { "read-installed-app-logs": "Errors." } };
    const rows = [logsOf("ledger"), logsOf("radar")];
    expect(refusalOf({ version: 1, declares, rows })).toContain("by your Role card");
    expect(refusalOf({ version: 2, declares, rows })).toContain("by your Role card");
  });

  it("adds the sites named, and refuses a call that gives the version in use nothing", () => {
    const declares = { sites: { "api.example.com": "Prices." } };
    expect(give({ version: 1, declares, sites: ["api.example.com"] }).sites).toEqual([
      "api.example.com",
    ]);
    expect(refusalOf({ version: 1 })).toContain("Say what to give");
  });
});
