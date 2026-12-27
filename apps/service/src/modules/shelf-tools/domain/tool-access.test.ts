import { describe, expect, it } from "vitest";
import { readDeclaration } from "./declaration.js";
import { askedBeyond, narrowedTo, withAccess, type AskedAccess } from "./tool-access.js";
import { makerLacks, type MakerRights } from "./version-review.js";

const READS: AskedAccess = { "own-folder": { setting: "read-only", why: "To show the reports." } };
const WRITES: AskedAccess = {
  "own-folder": { setting: "read-and-write", why: "To keep the reports." },
};
const EVERY_RIGHT: MakerRights = {
  web: true,
  anyCommand: true,
  captureIdeas: true,
  createTasks: true,
  changeWork: true,
  moveWork: true,
  readFiles: true,
  writeFiles: true,
  lookAtApps: true,
  closedApps: { status: [], logs: [] },
};

function problemsWith(ownFolder: unknown): readonly string[] {
  const content = JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "own-folder": ownFolder },
    sites: {},
  });
  const files = [
    { path: "tool.json", content: new TextEncoder().encode(content), fetchedFrom: null },
    { path: "index.html", content: new Uint8Array(), fetchedFrom: null },
  ];
  const read = readDeclaration(files);
  return read.declaration === undefined ? read.problems : [];
}

describe("the access to Files", () => {
  it("takes a version that asks for more than Read only as asking for more", () => {
    expect(askedBeyond(WRITES, { "own-folder": "read-only" })).toEqual(["own-folder"]);
    expect(askedBeyond(READS, { "own-folder": "read-and-write" })).toEqual([]);
    expect(askedBeyond(WRITES, { "own-folder": "read-and-write" })).toEqual([]);
  });

  it("narrows to what the version asks for, and leaves less as it is", () => {
    expect(narrowedTo(READS, { "own-folder": "read-and-write" })).toEqual({
      "own-folder": "read-only",
    });
    expect(narrowedTo(WRITES, { "own-folder": "read-only" })).toEqual({
      "own-folder": "read-only",
    });
  });

  it("is given as far as the version asks, never more and never as another access is", () => {
    expect(withAccess({}, WRITES, "own-folder", "read-only")).toEqual({
      "own-folder": "read-only",
    });
    expect(() => withAccess({}, READS, "own-folder", "read-and-write")).toThrow(
      /asks for Read only/,
    );
    expect(() => withAccess({}, WRITES, "own-folder", "allowed")).toThrow(/no such setting/);
  });

  it("needs Write files of the maker only for Read and write", () => {
    const readsAlone = { ...EVERY_RIGHT, writeFiles: false };
    expect(makerLacks(READS, readsAlone, {})).toEqual([]);
    expect(makerLacks(WRITES, readsAlone, {})).toEqual([
      { kind: "maker-lacks", lacks: ["own-folder"] },
    ]);
    expect(makerLacks(READS, { ...EVERY_RIGHT, readFiles: false }, {})).toHaveLength(1);
  });

  it("is declared with its setting and its reason, or refused with the right form", () => {
    expect(problemsWith({ setting: "read-only", why: "To show the reports." })).toEqual([]);
    for (const wrong of [
      "To keep the reports.",
      { setting: "read-and-write" },
      { why: "To keep the reports." },
      { setting: "allowed", why: "To keep the reports." },
      { setting: "read-only", why: "To show the reports.", folder: "reports" },
    ]) {
      expect(problemsWith(wrong)).toEqual([
        expect.stringContaining('{ "setting": "read-and-write", "why": "To keep the reports." }'),
      ]);
    }
  });
});

describe("the access to Installed apps", () => {
  const LOGS: AskedAccess = { "read-installed-app-logs": "To find errors." };
  const picked = { "read-installed-app-logs": ["app-1"] };

  it("needs Look at apps of the maker, and that Agents may read each app picked", () => {
    expect(makerLacks(LOGS, EVERY_RIGHT, picked)).toEqual([]);
    const lacks = [{ kind: "maker-lacks", lacks: ["read-installed-app-logs"] }];
    expect(makerLacks(LOGS, { ...EVERY_RIGHT, lookAtApps: false }, {})).toEqual(lacks);

    const closed = { ...EVERY_RIGHT, closedApps: { status: [], logs: ["app-1"] } };
    expect(makerLacks(LOGS, closed, picked)).toEqual(lacks);
    expect(makerLacks(LOGS, closed, {})).toEqual([]);
    const statusClosed = { ...EVERY_RIGHT, closedApps: { status: ["app-1"], logs: [] } };
    expect(makerLacks(LOGS, statusClosed, picked)).toEqual([]);
  });
});
