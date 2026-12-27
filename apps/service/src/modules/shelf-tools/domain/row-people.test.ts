import { describe, expect, it } from "vitest";
import { peopleOfAllowed, withRowPeople } from "./row-people.js";
import { refuseWithoutTokenLimit } from "./token-limit.js";
import type { AskedAccess } from "./tool-access.js";
import { makerLacks } from "./version-review.js";

describe("the people of an access row", () => {
  it("are picked once each, for a row about people that isn't Off", () => {
    expect(withRowPeople({}, { "ask-people": "asked" }, "ask-people", ["cto", "cto"])).toEqual({
      "ask-people": ["cto"],
    });
    expect(() => withRowPeople({}, {}, "ask-people", ["cto"])).toThrow("is Off");
    expect(() => withRowPeople({}, { "read-tasks": "allowed" }, "read-tasks", ["cto"])).toThrow(
      "People aren't picked",
    );
  });

  it("go with the access", () => {
    const people = { "ask-people": ["cto"] };
    expect(peopleOfAllowed(people, { "ask-people": "allowed" })).toEqual(people);
    expect(peopleOfAllowed(people, { "read-tasks": "allowed" })).toEqual({});
  });
});

const limited = (setting: "asked" | "allowed", tokenLimit: number | null) => (): void =>
  refuseWithoutTokenLimit({ access: { "ask-people": setting }, tokenLimit });

describe("the daily token limit", () => {
  it("is needed for asking people, at Asked first too, and for nothing that uses no tokens", () => {
    expect(limited("asked", null)).toThrow("Set a daily token limit first.");
    expect(limited("allowed", null)).toThrow("Set a daily token limit first.");
    expect(limited("allowed", 10_000)).not.toThrow();
    expect(() =>
      refuseWithoutTokenLimit({ access: { "read-tasks": "allowed" }, tokenLimit: null }),
    ).not.toThrow();
  });
});

describe("the maker of a version that asks people", () => {
  it("lacks it whatever they may do, so the version waits", () => {
    const asked: AskedAccess = { "ask-people": "To sum up the day." };
    const everyRight = {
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
    expect(makerLacks(asked, everyRight, {})).toEqual([
      { kind: "maker-lacks", lacks: ["ask-people"] },
    ]);
  });
});
