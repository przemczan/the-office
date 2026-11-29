import { describe, expect, it } from "vitest";
import { parkedToastWords, waitSummary } from "./park-words.ts";

describe("waitSummary", () => {
  it("says what the Park window will do by how many Tasks are picked", () => {
    expect(waitSummary(0)).toBe("It waits for no Task: it stays parked until you unpark it.");
    expect(waitSummary(1)).toBe("It waits for 1 Task. Once it's Done, it resumes by itself.");
    expect(waitSummary(3)).toBe("It waits for 3 Tasks. Once each is Done, it resumes by itself.");
  });
});

describe("parkedToastWords", () => {
  it("says a held turn is still ending, and a Paused Task's slot is free at once", () => {
    expect(parkedToastWords("in-progress")).toBe("Parking once the Agent's current turn ends.");
    expect(parkedToastWords("parked")).toBe("Parked: its slot is free.");
  });
});
