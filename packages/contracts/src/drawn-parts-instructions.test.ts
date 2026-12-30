import { describe, expect, it } from "vitest";
import { DRAWN_PARTS_INSTRUCTIONS } from "./drawn-parts-instructions.js";
import { drawnBlocksOf } from "./drawn-parts.js";

describe("DRAWN_PARTS_INSTRUCTIONS", () => {
  it("gives an example that draws", () => {
    expect(drawnBlocksOf(DRAWN_PARTS_INSTRUCTIONS).map(({ state }) => state)).toEqual(["drawn"]);
  });
});
