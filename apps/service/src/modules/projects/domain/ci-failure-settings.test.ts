import { describe, expect, it } from "vitest";
import { DEFAULT_CI_FAILURE_SETTINGS } from "./ci-failure-settings.js";
import { aProject } from "./project.fixtures.js";
import { changeCiFailureSettings } from "./project-changes.js";
import { ciFailuresSummary } from "./setting-change-summaries.js";

const ANN = { userId: "ann", name: "Ann" };
const BOB = { userId: "bob", name: "Bob" };
const MONDAY = new Date("2026-12-21T09:00:00.000Z");
const TUESDAY = new Date("2026-12-22T09:00:00.000Z");
const ON = { createTasks: true, autoMode: false };
const OFF = { createTasks: false, autoMode: false };

describe("changeCiFailureSettings", () => {
  it("keeps when and by whom the Tasks were switched on, and a new moment after off and on", () => {
    const project = aProject();
    const on = changeCiFailureSettings(project, ON, ANN, MONDAY)?.project ?? project;
    expect(on.ciFailureSettings).toEqual({
      ...ON,
      createTasksSince: MONDAY,
      createTasksSetBy: ANN,
    });

    const withAutoMode = changeCiFailureSettings(on, { ...ON, autoMode: true }, BOB, TUESDAY);
    expect(withAutoMode?.project.ciFailureSettings).toEqual({
      createTasks: true,
      autoMode: true,
      createTasksSince: MONDAY,
      createTasksSetBy: ANN,
    });

    const off = changeCiFailureSettings(on, OFF, BOB, TUESDAY)?.project ?? on;
    expect(off.ciFailureSettings).toEqual(DEFAULT_CI_FAILURE_SETTINGS);
    expect(changeCiFailureSettings(off, ON, BOB, TUESDAY)?.project.ciFailureSettings).toMatchObject(
      { createTasksSince: TUESDAY, createTasksSetBy: BOB },
    );
  });

  it("refuses Auto mode while failed CI runs create no Tasks", () => {
    expect(() =>
      changeCiFailureSettings(aProject(), { createTasks: false, autoMode: true }, ANN, MONDAY),
    ).toThrow("Auto mode for these Tasks can only be on while failed CI runs create Tasks.");
  });

  it("changes nothing when both are as they were", () => {
    expect(changeCiFailureSettings(aProject(), OFF, ANN, MONDAY)).toBeUndefined();
  });
});

describe("ciFailuresSummary", () => {
  it.each([
    [OFF, ON, "turned Failed CI runs create Tasks On"],
    [
      OFF,
      { createTasks: true, autoMode: true },
      "turned Failed CI runs create Tasks On, with Auto mode On",
    ],
    [{ createTasks: true, autoMode: true }, OFF, "turned Failed CI runs create Tasks Off"],
    [
      ON,
      { createTasks: true, autoMode: true },
      "turned Auto mode of the Tasks failed CI runs create On",
    ],
  ])("says what was turned", (before, after, summary) => {
    expect(
      ciFailuresSummary(
        { ...DEFAULT_CI_FAILURE_SETTINGS, ...before },
        { ...DEFAULT_CI_FAILURE_SETTINGS, ...after },
      ),
    ).toBe(summary);
  });
});
