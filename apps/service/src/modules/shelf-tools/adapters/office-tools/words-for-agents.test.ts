import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import type { Declaration } from "../../domain/declaration.js";
import type { ShelfTool } from "../../domain/shelf-tool.js";
import { EVERYWHERE, inProjects } from "../../shelf-tools.fixtures.js";
import { codeWords, GUIDE_CODE } from "./guide-code.js";
import { guideWords, recordWords, toolWords } from "./words-for-agents.js";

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
  secrets: {},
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
  installedApps: {},
  people: {},
  accessGivers: {},
  siteGivers: {},
  tokenLimit: null,
  sites: null,
  switchedOff: null,
  removed: null,
  backgroundStopped: null,
  backgroundResumedAt: null,
  schedule: null,
  scheduleNextDueAt: null,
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
        allowed: null,
        files: 1,
        bytes: 10,
      },
    ],
    [],
    { values: 0, bytes: 0, dataFormat: 1, changedAt: null, copies: [] },
  );
}

describe("the guide", () => {
  it("tells how a tool keeps files, with the declaration's own form", () => {
    const guide = guideWords();
    expect(guide).toContain(
      '"own-folder": { "setting": "read-and-write", "why": "To keep the reports." }',
    );
    expect(guide).toContain("at most 10 MB, else limit");
    for (const call of ["list", "read", "write", "makeFolder", "move", "delete"]) {
      expect(guide).toContain(`await office.files.${call}(`);
    }
    expect(guide).toContain("await office.openFile(path)");
  });

  it("tells how a tool uses a secret it never sees", () => {
    const guide = guideWords();
    expect(guide).toContain('"Prices key": { "site": "api.example.com", "header": "Authorization"');
    expect(guide).toContain("await office.fetch(address, { method, headers, body, secret })");
    expect(guide).toContain("the tool gets [secret <name>]");
  });

  it("has a short example of each power, in code that parses", () => {
    const guide = guideWords();
    for (const [name, code] of Object.entries(GUIDE_CODE)) {
      expect(guide).toContain(codeWords(name as keyof typeof GUIDE_CODE));
      expect(() => new Script(`(async () => {${code}\n})`)).not.toThrow();
    }
  });
});

describe("the record as read_shelf_tool_record answers it", () => {
  it("says what an open tool changed in its folder", () => {
    const changes = {
      id: "22222222-2222-4222-8222-222222222222",
      toolId: TOOL.id,
      version: 3,
      openedBy: { userId: "user-ann", name: "Ann Lee" },
      at: AT,
      firstAt: new Date("2026-12-24T08:30:00Z"),
      repositories: [{ name: "acme/radar", reads: 3 }],
      installedApps: [{ name: "Radar", reads: 2 }],
      files: { written: 3, moved: 0, deleted: 1 },
    };
    expect(recordWords([{ kind: "files", changes }], null)).toContain(
      "- 2026-12-24T09:00:00.000Z, version 3, opened by Ann Lee: files in its own folder, 3 written, 0 moved, 1 deleted since 2026-12-24T08:30:00.000Z.",
    );
  });
});

describe("the questions a tool puts to people", () => {
  it("are in the guide, which has anything from outside go in the material", () => {
    const guide = guideWords();
    expect(guide).toContain('Put anything from outside in "material", never in "question"');
    expect(guide).toContain("await office.ask({ person, question, material })");
    expect(guide).toContain("question.answered (needs none)");
  });

  it("are in the record, with how each ended, its Thread and its tokens", () => {
    const question = {
      id: "22222222-2222-4222-8222-222222222222",
      person: { roleKey: "cto", name: "Andy" },
      question: "How are things?",
      state: "answered",
      threadId: "33333333-3333-4333-8333-333333333333",
      tokens: 1200,
      version: 3,
      openedBy: null,
      at: AT,
      firstAt: AT,
      times: 1,
      allowed: null,
      refusal: null,
    } as const;
    expect(recordWords([{ kind: "question", question }], null)).toContain(
      `- 2026-12-24T09:00:00.000Z, version 3, in the background: the question "How are things?" to Andy was answered. Its Thread is ${question.threadId}. It used 1200 tokens.`,
    );
  });
});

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
