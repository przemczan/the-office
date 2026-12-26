import { describe, expect, it } from "vitest";
import { FilesSpaceRefused } from "./files-space-refused.js";
import { hasKeptFolderName, keptFolderName, keptPath } from "./kept-names.js";
import { pathRefusals } from "./names.js";

describe("keptPath", () => {
  it.each(["", "/a", "a/", "a//b", ".", "..", "../a", "a/../b", "a/./b", "a?.md", "CON", "a/b. "])(
    "refuses %j",
    (path) => {
      expect(() => keptPath(path)).toThrow(FilesSpaceRefused);
    },
  );

  it("keeps a path below the folder, in NFC", () => {
    expect(keptPath("reports/Cafe\u0301.md")).toBe("reports/Café.md");
  });
});

describe("keptFolderName", () => {
  it.each([
    ["Release radar", "Release radar"],
    ["  Release/radar: v2?  ", "Release-radar- v2-"],
    ["Acme Inc.", "Acme Inc-"],
    ["..", "--"],
    ["   ", "-"],
    ["", "-"],
    ["con", "con-"],
    ["AUX.tools", "AUX-.tools"],
    ["a\u0000b", "a-b"],
  ])("makes %j into %j", (given, name) => {
    expect(keptFolderName(given)).toBe(name);
  });

  it("cuts a long name so that a number still fits, and always keeps the name rule", () => {
    const long = keptFolderName(`${"é".repeat(119)} . ${"x".repeat(200)}`);
    expect(pathRefusals(`${long} (1000)`)).toEqual([]);
    expect(pathRefusals(long)).toEqual([]);
  });
});

describe("hasKeptFolderName", () => {
  it.each([
    ["Radar", "Radar", true],
    ["Radar (2)", "Radar", true],
    ["radar (12)", "Radar", true],
    ["radar", "Radar", false],
    ["Radar (1)", "Radar", false],
    ["Radar 2", "Radar", false],
    ["Radar (2) old", "Radar", false],
  ])("judges %j against %j as %s", (held, wanted, expected) => {
    expect(hasKeptFolderName(held, wanted)).toBe(expected);
  });
});
