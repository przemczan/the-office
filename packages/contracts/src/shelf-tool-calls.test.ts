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

  it("fills in what a Task leaves out, and never takes a state for it", () => {
    const task = { call: "create.task", title: "Fix it", project: "p1" };

    expect(shelfToolCallSchema.parse(task)).toEqual({
      ...task,
      description: "",
      priority: "normal",
      kind: "feature",
      tags: [],
    });
    expect(shelfToolCallSchema.safeParse({ ...task, state: "ready" }).success).toBe(false);
  });
});
