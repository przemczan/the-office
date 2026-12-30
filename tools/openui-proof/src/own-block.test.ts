import assert from "node:assert/strict";
import { test } from "node:test";
import { drawnBlocksOf } from "@the-office/contracts";
import { OWN_BLOCK_INSTRUCTIONS } from "./own-block.ts";

test("the instructions' own example draws", () => {
  assert.deepEqual(
    drawnBlocksOf(OWN_BLOCK_INSTRUCTIONS).map(({ state }) => state),
    ["drawn"],
  );
});
