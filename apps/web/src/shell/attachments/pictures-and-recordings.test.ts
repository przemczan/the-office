import { describe, expect, it } from "vitest";
import { recordingLength } from "./pictures-and-recordings.ts";

describe("recordingLength", () => {
  it("reads as a player's clock, and as nothing while it isn't known", () => {
    expect([0.4, 14.2, 59.6, 180].map(recordingLength)).toEqual(["0:01", "0:14", "1:00", "3:00"]);
    expect([Number.NaN, Infinity, 0].map(recordingLength)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});
