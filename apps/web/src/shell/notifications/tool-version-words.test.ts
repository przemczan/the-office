import { describe, expect, it } from "vitest";
import { whyToolVersionWaits } from "./tool-version-words.ts";

describe("whyToolVersionWaits", () => {
  it("names what the version asks for, before anything else it waits for", () => {
    expect(whyToolVersionWaits({ asksFor: ["reach-home-network"], waitsFor: [] })).toBe(
      "It asks for your home network.",
    );
    expect(
      whyToolVersionWaits({
        asksFor: ["read-projects", "read-tasks", "read-stats"],
        waitsFor: [{ kind: "maker-lacks", lacks: ["read-stats"] }],
      }),
    ).toBe("It asks for your Projects, your Tasks, and the Stats figures.");
  });

  it("says every other reason of one that asks for nothing more", () => {
    expect(
      whyToolVersionWaits({
        asksFor: [],
        waitsFor: [
          { kind: "maker-lacks", lacks: ["web", "reach-home-network"] },
          { kind: "older-data", by: "Ann Lee" },
        ],
      }),
    ).toBe(
      "The tool could reach the internet and reach your home network, which its maker may not do themselves. It reads an older shape of the saved data, so you choose which data it starts with.",
    );
    expect(
      whyToolVersionWaits({ asksFor: [], waitsFor: [{ kind: "made-from-waiting", version: 7 }] }),
    ).toBe("It was made from version 7, which waited for you too.");
  });
});
