import { describe, expect, it } from "vitest";
import { recordTabOf } from "./record-tab.ts";

describe("recordTabOf", () => {
  it("names every tab but Overview", () => {
    for (const tab of ["changes", "attachments", "engine", "devices", "history"]) {
      expect(recordTabOf(tab)).toBe(tab);
    }
  });

  it("leaves Overview and anything unknown out", () => {
    expect(recordTabOf("overview")).toBeUndefined();
    expect(recordTabOf(undefined)).toBeUndefined();
  });
});
