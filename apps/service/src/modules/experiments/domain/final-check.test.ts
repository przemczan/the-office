import { describe, expect, it } from "vitest";
import { finalCheckProblems, type FinalCheck } from "./final-check.js";

const FINAL_CHECK: FinalCheck = {
  commandLine: "node score.js",
  better: "lower",
  label: "score",
  timeLimitMinutes: 30,
  dataFolder: "/data/held-back",
};
const AROUND = {
  officeDataDirectory: "/office",
  projectFolders: [{ name: "App", folder: "/code/app" }],
  filesSpaceFolders: ["/files"],
};

function problems(resolved: string | undefined, named = "/data/held-back"): string[] {
  return finalCheckProblems(FINAL_CHECK, { named, resolved }, AROUND);
}

describe("a final check's data folder", () => {
  it("is a folder of its own on the workstation", () => {
    expect(problems("/data/held-back")).toEqual([]);
    expect(problems("/code/app-data")).toEqual([]);
    expect(problems("/x", "data")).toHaveLength(1);
    expect(problems(undefined)).toEqual(["There is no such data folder on the workstation."]);
  });

  it("is neither in nor over a repository, the Office data directory or a Files space", () => {
    const refused = ["/code/app/data", "/code", "/office/x", "/files/x"];
    expect(refused.map((folder) => problems(folder).length)).toEqual([1, 1, 1, 1]);
    expect(problems("/")).toHaveLength(3);
  });
});
