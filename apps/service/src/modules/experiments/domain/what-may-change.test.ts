import { describe, expect, it } from "vitest";
import { lockedWords, mayChange, namedByCommands, whyAllLocked } from "./what-may-change.js";

describe("What may change (spec 2.21)", () => {
  it("is what the patterns name, but for what is locked", () => {
    const rules = { files: ["src/**"], locked: ["src/bench.ts", "src/data"], namedFolders: [] };
    expect(mayChange(rules, "src/pricing/rate.ts")).toBe(true);
    expect(mayChange(rules, "README.md")).toBe(false);
    expect(mayChange(rules, "src/bench.ts")).toBe(false);
    expect(mayChange(rules, "src/data/prices.csv")).toBe(false);
  });

  it.each([
    ".git/config",
    "packages/a/.claude/settings.json",
    ".mcp.json",
    "a/.gemini/settings.json",
    ".devcontainer/Dockerfile",
  ])("never is %s", (path) => {
    expect(mayChange({ files: ["**"], locked: [], namedFolders: [] }, path)).toBe(false);
  });

  it("locks the files and folders a command line names, never the whole repository", () => {
    const paths = ["tools/bench.mjs", "bench/data/a.csv", "src/a.ts", "package.json"];
    const lines = ["node ./tools/bench.mjs --data='bench/data/' .", "npm run build"];
    expect(namedByCommands(lines, paths)).toEqual({
      files: ["tools/bench.mjs"],
      folders: ["bench/data"],
    });
  });

  const SERVICE = [
    "apps/service/bench/score.mjs",
    "apps/service/bench/data/a.csv",
    "apps/service/src/rate.ts",
    "apps/web/src/page.ts",
    "tools/bench.mjs",
  ];

  /** The files of SERVICE that `files` leaves open beside a command line. */
  function open(commandLine: string, ...files: string[]): string[] {
    const named = namedByCommands([commandLine], SERVICE);
    const allowed = { files, locked: named.files, namedFolders: named.folders };
    return SERVICE.filter((path) => mayChange(allowed, path));
  }

  it.each([
    ["cd", "cd apps/service && node bench/score.mjs", "apps/service/bench/score.mjs"],
    ["cd twice", "cd apps/service; cd ./bench; node score.mjs", "apps/service/bench/score.mjs"],
    ["--prefix", "npm --prefix=apps/service exec bench/score.mjs", "apps/service/bench/score.mjs"],
    ["../", "cd apps/service && node ../../tools/bench.mjs", "tools/bench.mjs"],
  ])("locks a file named from the folder %s goes into", (_, line, file) => {
    expect(namedByCommands([line], SERVICE).files).toEqual([file]);
    expect(open(line, file)).toEqual([]);
  });

  it.each([
    ["a test in it", "pytest bench/run.py::test_one"],
    ["a line of it", "node --test bench/run.py:12"],
    ["a list", "score --files=x,bench/run.py"],
    ["braces", "node bench/{other,run}.py"],
    ["the working folder", "node $PWD/bench/run.py ${PWD}/x"],
    ["the working folder's command", "node $(pwd)/bench/run.py"],
    ["a line break", "node \\\nbench/run.py"],
    ["a command in quotes", `bash -c "node bench/run.py"`],
  ])("locks a file named with %s", (_, line) => {
    const paths = ["bench/run.py", "bench/kept.py", "src/a.py"];
    expect(namedByCommands([line], paths)).toEqual({ files: ["bench/run.py"], folders: [] });
  });

  it("locks a quoted path with a space, a mounted folder and the folder a wildcard starts in", () => {
    const paths = ["my dir/b.js", "bench/run.js", "tests/a.py", "src/a.ts"];
    const lines = ["node 'my dir/b.js'", "docker run -v ./bench:/b x", "pytest tests/*.py", "ls *"];
    expect(namedByCommands(lines, paths)).toEqual({
      files: ["my dir/b.js"],
      folders: ["bench", "tests"],
    });
  });

  it("looks a word up only from the folders its own line names before it", () => {
    const lines = ["node bench/score.mjs", "cd apps/service", "node bench/score.mjs ../../../x"];
    expect(namedByCommands(lines, SERVICE)).toEqual({ files: [], folders: ["apps/service"] });
  });

  it("opens a named folder only to a pattern that starts at it or inside it", () => {
    const line = "cd apps/service && npm run score";
    expect(open(line, "apps/service/src/**")).toEqual(["apps/service/src/rate.ts"]);
    expect(open(line, "apps/service")).toHaveLength(3);
    const elsewhere = ["apps/web/src/page.ts"];
    expect(open(line, "apps/**")).toEqual(elsewhere);
    expect(open(line, "**/*.ts")).toEqual(elsewhere);
    expect(open(line, "apps/serv*/src/**")).toEqual([]);
    expect(open(line, "**/*.csv", "apps/service/src/**")).toEqual(["apps/service/src/rate.ts"]);
  });

  it("keeps a folder named inside an opened one locked", () => {
    const line = "cd apps/service && node --test bench";
    expect(open(line, "apps/service/**")).toEqual(["apps/service/src/rate.ts"]);
    expect(open(line, "apps/service/bench/data/**")).toEqual(["apps/service/bench/data/a.csv"]);
  });

  it("says which folder locks everything, and tells the Agent what stays open in one", () => {
    const rules = { locked: ["package.json"], namedFolders: ["apps/service"] };
    const broad = { ...rules, files: ["apps/service*/**"] };
    expect(whyAllLocked(broad, SERVICE)).toBe(
      "Every file that may change is locked: a command names the folder apps/service. Name files inside it, such as apps/service/src/**.",
    );
    const inside = { ...rules, files: ["apps/service/src/**"] };
    expect(whyAllLocked(inside, SERVICE)).toBeUndefined();
    expect(whyAllLocked({ ...inside, locked: ["apps/service/src"] }, SERVICE)).toContain(
      "among the locked files",
    );
    expect(lockedWords(broad)).toEqual(["package.json", "apps/service"]);
    expect(lockedWords(inside)).toEqual([
      "package.json",
      "apps/service, but for what apps/service/src/** names",
    ]);
  });
});
