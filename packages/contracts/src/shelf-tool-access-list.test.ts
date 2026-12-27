import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  SHELF_TOOL_ACCESS_KEYS,
  SHELF_TOOL_EVENT_KINDS,
  shelfToolAccessEntry,
} from "./shelf-tool-access-list.js";
import { shelfToolCallSchema } from "./shelf-tool-calls.js";

const callNames = shelfToolCallSchema.options.map(({ shape }) => shape.call.value as string);

describe("the access list", () => {
  it("imports nothing, as the service's domain reads it", async () => {
    const source = await readFile(new URL("./shelf-tool-access-list.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/^import\b|\bimport\s*\(|\bfrom\s*["']/m);
  });

  it("guards every call that reads, creates, changes, starts, asks, keeps files, tells or opens a record, each by one entry", () => {
    const guarded = SHELF_TOOL_ACCESS_KEYS.flatMap((key) => shelfToolAccessEntry(key).calls);
    const ofTheOffice = callNames.filter((call) =>
      /^(?:(?:read|repository|threads|attachments|installed-apps|create|change|drop|start|files|people)\.|notify$|open-record$|ask$)/.test(
        call,
      ),
    );
    // It needs any one of two entries, so the service checks it by hand.
    guarded.push("installed-apps.list");
    expect(guarded.toSorted()).toEqual(ofTheOffice.toSorted());
  });

  it("names each event once, and each entry starts at a setting it has", () => {
    expect(new Set(SHELF_TOOL_EVENT_KINDS).size).toBe(SHELF_TOOL_EVENT_KINDS.length);
    for (const key of SHELF_TOOL_ACCESS_KEYS) {
      const { settings, startsAt } = shelfToolAccessEntry(key);
      expect(settings).toContain(startsAt);
      expect(settings[0]).toBe("off");
    }
  });
});
