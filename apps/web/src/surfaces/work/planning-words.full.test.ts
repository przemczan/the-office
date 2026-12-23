import { describe, expect, it } from "vitest";
import {
  definitionOfDoneSummary,
  descriptionSummary,
  noDefinitionOfDoneWords,
  planSummary,
  statementsOf,
} from "./planning-words.ts";

describe("statementsOf", () => {
  it("takes one statement per line, trimmed, leaving out blank lines", () => {
    const text = ["  Sign-in returns to the page it left. ", "", "The tests pass.", "   "].join(
      "\n",
    );

    expect(statementsOf(text)).toEqual(["Sign-in returns to the page it left.", "The tests pass."]);
  });
});

describe("definitionOfDoneSummary", () => {
  const statements = ["One.", "Two."];

  it("says when none is written", () => {
    expect(
      definitionOfDoneSummary(
        {
          state: "backlog",
          madeFor: null,
          definitionOfDone: [],
          definitionOfDoneConfirmed: false,
        },
        [],
      ),
    ).toBe("Not written yet");
  });

  it("says a Publishing Task has none, as nobody is to write it", () => {
    expect(
      definitionOfDoneSummary(
        {
          state: "ready",
          madeFor: "publishing",
          definitionOfDone: [],
          definitionOfDoneConfirmed: true,
        },
        [],
      ),
    ).toBe("None");
  });

  it("before Start counts the statements and says if they wait for the user", () => {
    const planned = { state: "planning", madeFor: null, definitionOfDone: statements } as const;

    expect(definitionOfDoneSummary({ ...planned, definitionOfDoneConfirmed: false }, [])).toBe(
      "2 statements · not confirmed yet",
    );
    expect(definitionOfDoneSummary({ ...planned, definitionOfDoneConfirmed: true }, [])).toBe(
      "2 statements",
    );
  });

  it("from Start says how many are Reported met", () => {
    const running = {
      state: "in-progress",
      madeFor: null,
      definitionOfDone: statements,
      definitionOfDoneConfirmed: true,
      commitMessage: "Commit message",
      commitMessageWritten: false,
      commitMessagePublishedAt: null,
    } as const;

    expect(definitionOfDoneSummary(running, [1, 2])).toBe("2 of 2 Reported met");
    expect(definitionOfDoneSummary(running, [2])).toBe("1 of 2 Reported met");
  });
});

describe("noDefinitionOfDoneWords", () => {
  it("says who writes it, and that Ready waits for it", () => {
    expect(noDefinitionOfDoneWords({ state: "backlog", madeFor: null }, "Theo")).toBe(
      "Not written yet. Theo proposes it while planning, or write it yourself; a Task can't be Ready without one.",
    );
  });

  it("says in Shaping that it waits for the Initiative", () => {
    expect(noDefinitionOfDoneWords({ state: "shaping", madeFor: null }, "Theo")).toBe(
      "Not written yet. It is written once the Initiative is confirmed.",
    );
  });

  it("says why a Publishing Task has none", () => {
    expect(noDefinitionOfDoneWords({ state: "ready", madeFor: "publishing" }, "Theo")).toBe(
      "None: the Initiative's Done Tasks in this Project have none.",
    );
  });
});

describe("descriptionSummary", () => {
  it("says when there is none", () => {
    expect(descriptionSummary({ description: "" })).toBe("None");
  });

  it("takes the first line without its Markdown marks", () => {
    expect(descriptionSummary({ description: "Keep **the page**.\n\nAnd its filters." })).toBe(
      "Keep the page.",
    );
  });
});

describe("planSummary", () => {
  it("says when there is no Plan", () => {
    expect(planSummary({ plan: "", filesToChange: [] })).toBe("No Plan yet");
  });

  it("takes the first line without its Markdown marks", () => {
    expect(planSummary({ plan: "## Keep **the path**\n\nThen the rest.", filesToChange: [] })).toBe(
      "Keep the path",
    );
    expect(planSummary({ plan: "1. Read the `redirect`", filesToChange: [] })).toBe(
      "Read the redirect",
    );
  });

  it("counts the files it expects to change", () => {
    expect(planSummary({ plan: "Keep it.", filesToChange: ["src/a.ts"] })).toBe(
      "Keep it. · 1 file",
    );
    expect(planSummary({ plan: "Keep it.", filesToChange: ["src/a.ts", "src/b.ts"] })).toBe(
      "Keep it. · 2 files",
    );
  });
});
