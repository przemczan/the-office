import { describe, expect, it } from "vitest";
import { matchesPattern, pathProblem } from "./file-patterns.js";

describe("the files a pattern names", () => {
  it.each([
    ["src/pricing/**", "src/pricing/a/b.ts", true],
    ["src/pricing/**", "src/pricing2/a.ts", false],
    ["src/pricing", "src/pricing/a/b.ts", true],
    ["src/pricing/", "src/pricing/a.ts", true],
    ["src/pricing", "src/pricing.ts", false],
    ["src/a.ts", "src", false],
    ["**/*.ts", "a.ts", true],
    ["**/*.ts", "src/x/a.ts", true],
    ["src/*.ts", "src/x/a.ts", false],
    ["src/**/test/*.ts", "src/a/test/b/test/c.ts", true],
    ["a?.ts", "ab.ts", true],
    ["app/[id]/*.tsx", "app/[id]/page.tsx", true],
    ["app/[id]/*.tsx", "app/i/page.tsx", false],
  ])("%s and %s", (pattern, path, named) => {
    expect(matchesPattern(pattern, path)).toBe(named);
  });

  it("answers a pattern of many stars at once", () => {
    expect(matchesPattern("*a".repeat(200) + "b", "a".repeat(5_000))).toBe(false);
  });

  it("refuses what isn't a path inside the repository", () => {
    const refused = ["/etc/passwd", "../x", "a/../../b", "C:/x", "a\\b", "."];
    expect(refused.filter((pattern) => pathProblem(pattern) === undefined)).toEqual([]);
    expect(pathProblem("src/**/*.ts")).toBeUndefined();
  });
});
