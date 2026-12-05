import { describe, expect, it } from "vitest";
import { archivedSearchOf, monthLineWords, pageCountOf, pageOf } from "./archive-words.ts";

describe("the Archived section's address", () => {
  it("keeps the kind, search, state and page, each only when it isn't its default", () => {
    expect(
      archivedSearchOf({ kind: "initiatives", query: "sync", state: "dropped", page: 3 }),
    ).toEqual({ kind: "initiatives", query: "sync", state: "dropped", page: 3 });
    expect(archivedSearchOf({ kind: "tasks", query: " ", state: "all", page: 1 })).toEqual({});
    expect(archivedSearchOf({ state: "active", page: "2" })).toEqual({ page: 2 });
    expect(archivedSearchOf({ page: 0 })).toEqual({});
    expect(archivedSearchOf({ page: 2.5 })).toEqual({});
  });

  it("keeps the search, state and page of the Tasks archive without a kind", () => {
    expect(archivedSearchOf({ query: "sync", state: "done", page: "4" })).toEqual({
      query: "sync",
      state: "done",
      page: 4,
    });
  });
});

describe("pageOf", () => {
  it("reads a page after the first, as a number or as text", () => {
    expect(pageOf({ page: 2 })).toBe(2);
    expect(pageOf({ page: "3" })).toBe(3);
    expect(pageOf({ page: 1 })).toBeUndefined();
    expect(pageOf({ page: "x" })).toBeUndefined();
    expect(pageOf({})).toBeUndefined();
  });
});

describe("the archives", () => {
  it("line their rows up under the month they ended in", () => {
    expect(monthLineWords("2026-11-03T10:00:00.000Z")).toBe("November 2026");
    expect(monthLineWords(null)).toBe("Ended before its end was kept");
  });

  it("count their pages, one at least", () => {
    expect(pageCountOf(0, 25)).toBe(1);
    expect(pageCountOf(25, 25)).toBe(1);
    expect(pageCountOf(1230, 25)).toBe(50);
  });
});
