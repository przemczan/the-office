import { describe, expect, it } from "vitest";
import { linkedRecordLines, type TaskLinks } from "./linked-records.js";

const NO_LINKS: TaskLinks = {
  waitsFor: [],
  waitingForIt: [],
  idea: undefined,
  initiative: undefined,
};

describe("the Experiment's try among a Task's linked records", () => {
  it("names the Experiment and how to read it, then only its title once it is removed", () => {
    const fromTry = { experimentId: "experiment-1", experimentTitle: "Faster exits", number: 9 };
    expect(linkedRecordLines({ ...NO_LINKS, fromTry })).toEqual([
      "- Made from: try 9 of the Experiment Faster exits (Experiment experiment-1); read_experiment reads it. The Task's branch starts with the try's change",
    ]);
    expect(
      linkedRecordLines({ ...NO_LINKS, fromTry: { ...fromTry, experimentId: undefined } }),
    ).toEqual([
      "- Made from: try 9 of the Experiment Faster exits, removed since. The Task's branch starts with the try's change",
    ]);
  });
});
