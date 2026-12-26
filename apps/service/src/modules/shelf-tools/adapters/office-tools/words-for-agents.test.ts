import { describe, expect, it } from "vitest";
import type { Declaration } from "../../domain/declaration.js";
import type { ShelfTool } from "../../domain/shelf-tool.js";
import { EVERYWHERE, inProjects } from "../../shelf-tools.fixtures.js";
import { toolWords } from "./words-for-agents.js";

const AT = new Date("2026-12-24T09:00:00Z");

const DECLARATION: Declaration = {
  format: 1,
  page: "index.html",
  dataFormat: 1,
  access: {
    "read-projects": "To list them.",
    "read-tasks": "To count them.",
    "read-ideas": "To count them.",
    "create-tasks": "To add yours.",
    "create-ideas": "To add yours.",
    "reach-home-network": "To read the meter.",
  },
  background: null,
  sites: null,
};

const TOOL: ShelfTool = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Morning report",
  whatItDoes: "Sums up yesterday.",
  icon: "zap",
  colour: "green",
  example: null,
  versionInUse: 1,
  waitingVersion: null,
  lastVersion: 1,
  access: {},
  projects: {},
  sites: null,
  switchedOff: null,
  removed: null,
  backgroundStopped: null,
  backgroundResumedAt: null,
};

function wordsOf(tool: Partial<ShelfTool>, declaration: Partial<Declaration> = {}): string {
  return toolWords(
    { ...TOOL, ...tool },
    [
      {
        number: 1,
        changed: "Made it.",
        filesChanged: 1,
        declaration: { ...DECLARATION, ...declaration },
        author: { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } },
        threadId: null,
        madeAt: AT,
        madeFrom: null,
        waitsFor: [],
        files: 1,
        bytes: 10,
      },
    ],
    [],
    { values: 0, bytes: 0, dataFormat: 1, changedAt: null, copies: [] },
  );
}

describe("a tool as read_shelf_tool answers it", () => {
  it("says in which Projects each access works", () => {
    const words = wordsOf({
      access: {
        "read-projects": "allowed",
        "read-tasks": "allowed",
        "read-ideas": "allowed",
        "create-tasks": "asked",
        "reach-home-network": "allowed",
      },
      projects: {
        "read-projects": { projects: null, officeWide: false },
        "read-tasks": inProjects("lightnet", "notlost"),
        "read-ideas": EVERYWHERE,
      },
    });
    expect(words).toContain("read-projects is allowed in every Project,");
    expect(words).toContain("read-tasks is allowed in 2 Projects,");
    expect(words).toContain("read-ideas is allowed in every Project and Office-wide,");
    expect(words).toContain("create-tasks is asked in no Project yet,");
    expect(words).toContain("create-ideas is off,");
    expect(words).toContain("reach-home-network is allowed. Only a user allows it");
  });

  it("says which sites it may reach, and which its version names", () => {
    expect(wordsOf({})).toContain(
      "The internet sites it may reach: any. Version 1 names none, so it asks for the whole internet.",
    );
    expect(
      wordsOf(
        { sites: ["api.example.com"] },
        { sites: { "api.example.com": "Prices.", "cdn.example.com": "Pictures." } },
      ),
    ).toContain(
      "The internet sites it may reach: api.example.com alone. Version 1 names api.example.com, cdn.example.com.",
    );
    expect(wordsOf({ sites: [] }, { sites: {} })).toContain(
      "The internet sites it may reach: none. Version 1 names no site, so it uses none.",
    );
  });
});
