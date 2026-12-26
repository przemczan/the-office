import { describe, expect, it } from "vitest";
import { SHELF_TOOL_LOOK_COLOURS, shelfToolLookSchema } from "./shelf-tools.js";

function lookWith(colour: string): unknown {
  return {
    base: "dark",
    colours: Object.fromEntries(SHELF_TOOL_LOOK_COLOURS.map((name) => [name, colour])),
  };
}

function taken(colours: readonly string[]): string[] {
  return colours.filter((colour) => shelfToolLookSchema.safeParse(lookWith(colour)).success);
}

describe("the look a Shelf tool opens in", () => {
  it("takes each colour as a browser computes one", () => {
    const colours = [
      "#F23D0F",
      "rgb(242, 61, 15)",
      "rgba(15, 15, 14, 0.45)",
      "oklab(0.62 0.17 0.12 / 0.16)",
      "color(srgb 0.94 0.24 0.06 / 0.16)",
    ];
    expect(taken(colours)).toEqual(colours);
  });

  it("refuses anything that could leave its place in office.css, and a look with a colour left out", () => {
    const colours = [
      "red; } body { display: none",
      "url(https://example.com/x)",
      "rgb(1, 2, 3) url(x)",
      "rgb(1, 2, 3)\n}",
      "rgb(1, 2, 3);",
      "var(--accent)",
    ];
    expect(taken(colours)).toEqual([]);
    expect(shelfToolLookSchema.safeParse({ base: "dark", colours: {} }).success).toBe(false);
  });
});
