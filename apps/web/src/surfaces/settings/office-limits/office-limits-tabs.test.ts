import { describe, expect, it } from "vitest";
import { officeLimitsSearchOf, openTabOf, tabAfterKey } from "./office-limits-tabs.ts";

describe("Settings › Office limits' tab in the address", () => {
  it("keeps a tab it knows", () => {
    expect(officeLimitsSearchOf({ tab: "usage" })).toEqual({ tab: "usage" });
    expect(officeLimitsSearchOf({ tab: "context-policy" })).toEqual({ tab: "context-policy" });
  });

  it("leaves out a tab it doesn't know, and opens At once then", () => {
    expect(officeLimitsSearchOf({ tab: "desks" })).toEqual({});
    expect(officeLimitsSearchOf({ tab: 3 })).toEqual({});
    expect(openTabOf(officeLimitsSearchOf({}))).toBe("at-once");
  });

  it("moves with the arrow keys, round the ends", () => {
    expect(tabAfterKey("at-once", "ArrowRight")).toBe("usage");
    expect(tabAfterKey("at-once", "ArrowLeft")).toBe("keeping");
    expect(tabAfterKey("keeping", "ArrowRight")).toBe("at-once");
    expect(tabAfterKey("services", "Home")).toBe("at-once");
    expect(tabAfterKey("usage", "Enter")).toBeUndefined();
  });
});
