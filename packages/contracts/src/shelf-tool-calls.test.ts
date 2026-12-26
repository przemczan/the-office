import { describe, expect, it } from "vitest";
import { shelfToolCallSchema } from "./shelf-tool-calls.js";

describe("a tool's call", () => {
  it("fills in what a request leaves out", () => {
    expect(shelfToolCallSchema.parse({ call: "fetch", address: "https://example.com" })).toEqual({
      call: "fetch",
      address: "https://example.com",
      method: "GET",
      headers: [],
      body: null,
    });
  });

  it("is refused when it names a tool, as only The Office says which tool calls", () => {
    const get = { call: "data.get", name: "bins" };

    expect(shelfToolCallSchema.safeParse(get).success).toBe(true);
    expect(shelfToolCallSchema.safeParse({ ...get, toolId: "another" }).success).toBe(false);
  });
});
