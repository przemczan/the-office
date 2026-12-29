import { describe, expect, it } from "vitest";
import { ProjectRefused } from "./project-refused.js";
import { aProject } from "./project.fixtures.js";
import { changedSharedCacheSetting } from "./shared-cache-setting.js";

describe("changedSharedCacheSetting", () => {
  it("keeps each file once, a folder without its last /, so a change inside it is found", () => {
    const files = ["./gradle/", "gradle", " settings.gradle.kts "];

    expect(
      changedSharedCacheSetting(aProject(), { commandKey: null, commandsBefore: [], files })?.files,
    ).toEqual(["gradle", "settings.gradle.kts"]);
  });

  it("refuses unknown commands and paths outside the repository", () => {
    const given = { commandKey: "gone", commandsBefore: ["gone-too"], files: ["../other", "/"] };

    expect(() => changedSharedCacheSetting(aProject(), given)).toThrow(ProjectRefused);
    for (const file of given.files) {
      expect(() =>
        changedSharedCacheSetting(aProject(), {
          commandKey: null,
          commandsBefore: [],
          files: [file],
        }),
      ).toThrow(ProjectRefused);
    }
  });
});
