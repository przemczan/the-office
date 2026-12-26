import { describe, expect, it } from "vitest";
import {
  EXPERIMENTS_OFFICE_ACTIONS,
  experimentFieldSchema,
  experimentSchema,
  experimentSetupSchema,
  NEW_EXPERIMENT_SETUP,
} from "./experiments.js";

describe("an Experiment's set-up", () => {
  it("takes every default of a new one within its bounds", () => {
    const setup = { ...NEW_EXPERIMENT_SETUP, title: "Faster unit tests", roleKey: null };
    expect(experimentSetupSchema.parse(setup)).toEqual(setup);
  });
});

describe("the final check", () => {
  it("is in no action's input, no field and no Experiment but that there is one and it has run", () => {
    const names = [
      ...EXPERIMENTS_OFFICE_ACTIONS.flatMap(({ input }) => Object.keys(input.shape)),
      ...experimentFieldSchema.options,
      ...Object.keys(experimentSchema.shape),
    ];
    expect(new Set(names.filter((name) => /final|data/i.test(name)))).toEqual(
      new Set(["hasFinalCheck", "finalCheckHasRun"]),
    );
  });
});
