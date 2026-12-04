import { describe, expect, it } from "vitest";
import {
  autoModeWords,
  changeInitiativeAutoMode,
  changeTaskAutoMode,
  taskAutoMode,
} from "./auto-mode.js";
import { InitiativeRefused } from "./initiative-refused.js";
import { TaskRefused } from "./task-refused.js";
import { ANN_LEE, anInitiative, aTask } from "./work.fixtures.js";

describe("taskAutoMode", () => {
  it("is the Task's own switch when it has one, whatever its Initiative says", () => {
    const on = taskAutoMode(aTask({ ownAutoMode: true }), anInitiative({ autoMode: false }));
    const off = taskAutoMode(aTask({ ownAutoMode: false }), anInitiative({ autoMode: true }));

    expect(on).toEqual({ on: true, from: "task" });
    expect(off).toEqual({ on: false, from: "task" });
  });

  it("is its Initiative's switch when the Task has none of its own", () => {
    expect(taskAutoMode(aTask({ ownAutoMode: null }), anInitiative({ autoMode: true }))).toEqual({
      on: true,
      from: "initiative",
    });
    expect(taskAutoMode(aTask({ ownAutoMode: null }), anInitiative({ autoMode: false }))).toEqual({
      on: false,
      from: "initiative",
    });
  });

  it("is Off for a Task with no switch of its own in no Initiative", () => {
    expect(taskAutoMode(aTask({ ownAutoMode: null }), undefined)).toEqual({
      on: false,
      from: "none",
    });
  });

  it("says where the value comes from in words", () => {
    expect(autoModeWords({ on: true, from: "task" })).toBe("on, set for this Task");
    expect(autoModeWords({ on: false, from: "initiative" })).toBe("off, from its Initiative");
    expect(autoModeWords({ on: false, from: "none" })).toBe("off, not set");
  });
});

describe("changeTaskAutoMode", () => {
  it("sets the Task's own switch and keeps the change with who made it", () => {
    const change = changeTaskAutoMode(aTask({ ownAutoMode: null }), true, ANN_LEE);

    expect(change?.task.ownAutoMode).toBe(true);
    expect(change?.autoModeChanges).toEqual([
      { record: { kind: "task", id: "task-1" }, autoMode: true, at: expect.any(Date), by: ANN_LEE },
    ]);
  });

  it("returns the Task to following its Initiative with null", () => {
    const change = changeTaskAutoMode(aTask({ ownAutoMode: false }), null, ANN_LEE);

    expect(change?.task.ownAutoMode).toBeNull();
    expect(change?.autoModeChanges?.[0]?.autoMode).toBeNull();
  });

  it("changes nothing when the switch is already so", () => {
    expect(changeTaskAutoMode(aTask({ ownAutoMode: true }), true, ANN_LEE)).toBeUndefined();
    expect(changeTaskAutoMode(aTask({ ownAutoMode: null }), null, ANN_LEE)).toBeUndefined();
  });

  it("is refused for a Done or Dropped Task", () => {
    for (const state of ["done", "dropped"] as const) {
      expect(() => changeTaskAutoMode(aTask({ state }), true, ANN_LEE)).toThrow(TaskRefused);
    }
  });
});

describe("changeInitiativeAutoMode", () => {
  it("sets the Initiative's switch and keeps the change with who made it", () => {
    const change = changeInitiativeAutoMode(anInitiative({ state: "active" }), true, ANN_LEE);

    expect(change?.initiative.autoMode).toBe(true);
    expect(change?.autoModeChanges).toEqual([
      {
        record: { kind: "initiative", id: "initiative-1" },
        autoMode: true,
        at: expect.any(Date),
        by: ANN_LEE,
      },
    ]);
  });

  it("changes nothing when the switch is already so", () => {
    expect(
      changeInitiativeAutoMode(anInitiative({ autoMode: false }), false, ANN_LEE),
    ).toBeUndefined();
  });

  it("is refused for a Done or Dropped Initiative", () => {
    for (const state of ["done", "dropped"] as const) {
      expect(() => changeInitiativeAutoMode(anInitiative({ state }), true, ANN_LEE)).toThrow(
        InitiativeRefused,
      );
    }
  });
});
