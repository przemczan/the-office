import { describe, expect, it } from "vitest";
import {
  NAME_PROBLEM_WORDS,
  nameKey,
  nameProblems,
  pathKey,
  pathProblems,
  pathRefusals,
  sameName,
  storedName,
} from "./names.js";

describe("the name rule's comparison", () => {
  it("stores a name in NFC, keeping its case", () => {
    expect(storedName("Café.md")).toBe("Café.md");
  });

  it("treats names differing only by case after NFC as one name", () => {
    expect(sameName("Report.PDF", "report.pdf")).toBe(true);
    expect(sameName("Café", "CAFÉ")).toBe(true);
    expect(sameName("report.pdf", "report.pd")).toBe(false);
  });

  it("folds ß by simple case folding: ẞ folds to ß, and ß never to ss", () => {
    expect(nameKey("STRAẞE")).toBe("straße");
    expect(sameName("straße", "STRAẞE")).toBe(true);
    expect(sameName("straße", "strasse")).toBe(false);
  });

  it("folds the Greek final sigma and both capital and small sigma to one letter", () => {
    expect(nameKey("ΟΔΟΣ")).toBe("οδοσ");
    expect(sameName("οδος", "ΟΔΟΣ")).toBe(true);
    expect(sameName("σ", "ς")).toBe(true);
  });

  it("folds the Kelvin sign to k", () => {
    expect(nameKey("K")).toBe("k");
    expect(sameName("Kelvin", "kelvin")).toBe(true);
  });

  it("keys a path name by name, the root's key empty", () => {
    expect(pathKey("Docs/Spec.MD")).toBe("docs/spec.md");
    expect(pathKey("")).toBe("");
  });
});

describe("the name rule's problems", () => {
  it("passes a good name", () => {
    expect(nameProblems("Quarterly report (final).pdf")).toEqual([]);
  });

  it.each([
    ["a:b", "forbidden-character"],
    ["a*b", "forbidden-character"],
    ['a"b', "forbidden-character"],
    ["a|b", "forbidden-character"],
    ["a\\b", "forbidden-character"],
    ["a\u0007b", "control-character"],
    ["trailing ", "ends-in-space-or-period"],
    ["trailing.", "ends-in-space-or-period"],
    ["CON", "reserved-name"],
    ["con.txt", "reserved-name"],
    ["LPT1.tar.gz", "reserved-name"],
    ["com9", "reserved-name"],
  ] as const)("finds %j breaking it as %s", (name, problem) => {
    expect(nameProblems(name)).toEqual([problem]);
  });

  it("leaves names that only start like a reserved one", () => {
    expect(nameProblems("console.log")).toEqual([]);
    expect(nameProblems("COM10")).toEqual([]);
  });

  it("counts a name's and a path's length in UTF-8 bytes", () => {
    expect(nameProblems("a".repeat(255))).toEqual([]);
    expect(nameProblems("é".repeat(128))).toEqual(["name-too-long"]);
    const longPath = Array.from({ length: 5 }, () => "a".repeat(250)).join("/");
    expect(pathProblems(longPath)).toEqual(["path-too-long"]);
  });

  it("names each problem of a path once", () => {
    expect(pathProblems("a:b/c:d.")).toEqual(["forbidden-character", "ends-in-space-or-period"]);
  });
});

describe("pathRefusals", () => {
  it("refuses with every reason, in the UI's words", () => {
    expect(pathRefusals("con.a:b")).toEqual([
      NAME_PROBLEM_WORDS["forbidden-character"],
      NAME_PROBLEM_WORDS["reserved-name"],
    ]);
  });

  it("refuses an empty name", () => {
    expect(pathRefusals("")).toEqual(["A name can't be empty."]);
    expect(pathRefusals("docs//a.md")).toEqual(["A name can't be empty."]);
  });

  it("refuses .office at the root only, whatever its case", () => {
    expect(pathRefusals(".office")).toHaveLength(1);
    expect(pathRefusals(".OFFICE/notes.md")).toHaveLength(1);
    expect(pathRefusals("docs/.office")).toEqual([]);
  });
});
