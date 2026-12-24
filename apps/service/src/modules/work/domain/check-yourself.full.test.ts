import { describe, expect, it } from "vitest";
import { bugTaskFromStatement } from "./check-yourself.js";
import { newTaskProblems } from "./task.js";
import { TITLE_LENGTH } from "./title.js";

const SOURCE = { title: "Offline banner", projectId: "web" };

describe("bugTaskFromStatement", () => {
  it("cuts a long statement of several lines to a title a Task can have, whole in the Description", () => {
    const statement = `The banner\n\nshows ${"everywhere ".repeat(20)}`;

    const bug = bugTaskFromStatement(SOURCE, { statement, why: undefined });

    expect(newTaskProblems(bug)).toEqual([]);
    expect(bug.title).toHaveLength(TITLE_LENGTH);
    expect(bug.title).toMatch(/^Not met: The banner shows everywhere .*…$/);
    expect(bug.description).toBe(
      [
        `This statement of the Definition of Done of "Offline banner" isn't met:`,
        "",
        "> The banner",
        ">",
        `> shows ${"everywhere ".repeat(20).trim()}`,
      ].join("\n"),
    );
  });
});
