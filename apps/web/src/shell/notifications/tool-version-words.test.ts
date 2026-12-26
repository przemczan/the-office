import { describe, expect, it } from "vitest";
import { whyToolVersionWaits } from "./tool-version-words.ts";

const whyForSites = (asksForSites: string[]) =>
  whyToolVersionWaits({
    asksFor: [],
    asksForSites,
    waitsFor: [{ kind: "made-from-waiting", version: 7 }],
  });
const whyForAll = (asksFor: "read-tasks"[]) =>
  whyToolVersionWaits({ asksFor, asksForSites: "whole-internet", waitsFor: [] });

describe("whyToolVersionWaits", () => {
  it("names what the version asks for, before anything else it waits for", () => {
    expect(
      whyToolVersionWaits({ asksFor: ["reach-home-network"], asksForSites: [], waitsFor: [] }),
    ).toBe("It asks for your home network.");
    expect(
      whyToolVersionWaits({
        asksFor: ["read-projects", "read-tasks", "read-stats"],
        asksForSites: [],
        waitsFor: [{ kind: "maker-lacks", lacks: ["read-stats"] }],
      }),
    ).toBe("It asks for your Projects, your Tasks, and the Stats figures.");
  });

  it("says every other reason of one that asks for nothing more", () => {
    expect(
      whyToolVersionWaits({
        asksFor: [],
        asksForSites: [],
        waitsFor: [
          { kind: "maker-lacks", lacks: ["web", "reach-home-network"] },
          { kind: "older-data", by: "Ann Lee" },
        ],
      }),
    ).toBe(
      "The tool could reach the internet and reach your home network, which its maker may not do themselves. It reads an older shape of the saved data, so you choose which data it starts with.",
    );
    expect(
      whyToolVersionWaits({
        asksFor: [],
        asksForSites: [],
        waitsFor: [{ kind: "made-from-waiting", version: 7 }],
      }),
    ).toBe("It was made from version 7, which waited for you too.");
  });

  it("names the sites a version asks for, or says how many", () => {
    expect(whyForSites(["github.com"])).toBe("It asks to send things to github.com.");
    expect(whyForSites(["a.example", "b.example", "c.example"])).toBe(
      "It asks to send things to a.example, b.example, and c.example.",
    );
    expect(whyForSites(["a.example", "b.example", "c.example", "d.example"])).toBe(
      "It asks to send things to 4 new sites.",
    );
  });

  it("says the sites after the access it asks for", () => {
    expect(
      whyToolVersionWaits({
        asksFor: ["read-tasks"],
        asksForSites: ["github.com"],
        waitsFor: [],
      }),
    ).toBe("It asks for your Tasks, and to send things to github.com.");
  });

  it("says a version that names no sites any more asks for the whole internet", () => {
    expect(whyForAll([])).toBe("It asks for the whole internet, as it names no sites any more.");
    expect(whyForAll(["read-tasks"])).toBe(
      "It asks for your Tasks. It also asks for the whole internet, as it names no sites any more.",
    );
  });
});
