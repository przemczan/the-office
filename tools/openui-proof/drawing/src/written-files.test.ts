import { expect, test } from "vitest";
import { readAllSamples } from "../../src/samples.ts";
import { OPENUI_INSTRUCTIONS } from "./instructions.ts";
import { report } from "./score.ts";

// The runner reads the instructions from this file, so it needs no OpenUI to ask.
test("the instructions the runner gives are the library's own", async () => {
  await expect(OPENUI_INSTRUCTIONS).toMatchFileSnapshot("../../src/openui-instructions.md");
});

test("the scores are those of the recorded samples", async () => {
  await expect(report(await readAllSamples())).toMatchFileSnapshot("../../src/samples/scores.md");
});
