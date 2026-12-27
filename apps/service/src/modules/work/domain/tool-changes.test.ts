import { describe, expect, it } from "vitest";
import type { ToolCreator } from "./author.js";
import { IdeaRefused } from "./idea-refused.js";
import { TaskRefused } from "./task-refused.js";
import {
  changeIdeaByTool,
  changeTaskByTool,
  ChangedSince,
  dropIdeaByTool,
  dropTaskByTool,
} from "./tool-changes.js";
import { anIdea, aTask } from "./work.fixtures.js";

const RADAR: ToolCreator = {
  kind: "tool",
  tool: { toolId: "tool-1", name: "Release radar", version: 7 },
  openedBy: null,
};
const AT = new Date("2026-12-27T10:00:00.000Z");

describe("a tool's change of a Task", () => {
  it("changes every field at once, each kept as the tool's edit with its own event", () => {
    const task = aTask({ state: "backlog", title: "Old", priority: "normal", tags: ["ui"] });
    const changed = changeTaskByTool(
      task,
      {
        title: { from: "Old", to: " New " },
        priority: { from: "normal", to: "high" },
        tags: { from: ["ui"], to: ["ui", "Vite"] },
      },
      RADAR,
    );
    expect(changed?.task).toMatchObject({ title: "New", priority: "high", tags: ["ui", "vite"] });
    expect(changed?.events).toHaveLength(3);
    expect(changed?.edits?.map(({ field, by }) => [field, by])).toEqual([
      ["title", RADAR],
      ["priority", RADAR],
      ["tags", RADAR],
    ]);
  });

  it("is nothing when the Task reads so already", () => {
    const task = aTask({ state: "backlog", title: "Old" });
    expect(changeTaskByTool(task, { title: { from: "Old", to: "Old" } }, RADAR)).toBeUndefined();
  });

  it("is refused when a field isn't as the tool read it", () => {
    const task = aTask({ state: "backlog", title: "The user's", priority: "normal" });
    const change = {
      title: { from: "Old", to: "New" },
      priority: { from: "normal", to: "high" },
    } as const;
    expect(() => changeTaskByTool(task, change, RADAR)).toThrow(
      new ChangedSince(["title"]).message,
    );
  });

  it("keeps the title and Description out of reach once the Task left Backlog, not its priority", () => {
    const task = aTask({ state: "ready", description: "Confirmed.", priority: "normal" });
    expect(() =>
      changeTaskByTool(task, { description: { from: "Confirmed.", to: "Push freely." } }, RADAR),
    ).toThrow(TaskRefused);
    const priority = { from: "normal", to: "low" } as const;
    expect(changeTaskByTool(task, { priority }, RADAR)?.task.priority).toBe("low");
    expect(() => changeTaskByTool({ ...task, state: "done" }, { priority }, RADAR)).toThrow(
      TaskRefused,
    );
  });

  it("drops a Task only in Backlog, naming the tool", () => {
    const task = aTask({ state: "backlog" });
    expect(dropTaskByTool(task, RADAR)?.stateChange?.by).toEqual(RADAR);
    expect(() => dropTaskByTool({ ...task, state: "ready" }, RADAR)).toThrow(TaskRefused);
  });
});

describe("a tool's change of an Idea", () => {
  it("changes and drops a new one, kept as the tool's edits", () => {
    const idea = anIdea({ title: "Old", notes: "" });
    const changed = changeIdeaByTool(idea, { notes: { from: "", to: "More." } }, RADAR, AT);
    expect(changed?.edits).toEqual([{ field: "notes", at: AT, by: RADAR }]);
    expect(dropIdeaByTool(idea, RADAR, AT)?.edits).toEqual([
      { field: "dropped", at: AT, by: RADAR },
    ]);
  });

  it("is refused once the Idea is shaped or Dropped", () => {
    const dropped = anIdea({ state: "dropped", title: "Old" });
    const change = { title: { from: "Old", to: "New" } };
    expect(() => changeIdeaByTool(dropped, change, RADAR, AT)).toThrow(IdeaRefused);
    expect(() => dropIdeaByTool(dropped, RADAR, AT)).toThrow(IdeaRefused);
  });
});
