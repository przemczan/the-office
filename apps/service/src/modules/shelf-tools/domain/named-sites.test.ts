import { describe, expect, it } from "vitest";
import { SHELF_TOOL_OTHER_SITES } from "@the-office/contracts";
import { readDeclaration } from "./declaration.js";
import { isPrivateReading, NAMED_SITES } from "./named-sites.js";
import { OTHER_SITES } from "./refused-site.js";

function file(path: string, text: string) {
  return { path, content: new TextEncoder().encode(text), fetchedFrom: null };
}

function many(count: number) {
  return Object.fromEntries(
    Array.from({ length: count }, (_, each) => [`s${each}.example`, "Why."]),
  );
}

const readsTasks = (key: string) => key === "read-tasks";

function declared(more: object, isPrivate = isPrivateReading) {
  return readDeclaration(
    [
      file("tool.json", JSON.stringify({ format: 1, page: "index.html", ...more })),
      file("index.html", ""),
    ],
    isPrivate,
  );
}

const naming = (site: string) => declared({ sites: { [site]: "To read." } });

describe("the sites of tool.json", () => {
  it("are exact host names, each as it is sent", () => {
    for (const site of ["api.example.com", "api.example.com:8443", "xn--bcher-kva.example"]) {
      expect(naming(site).declaration?.sites).toEqual({ [site]: "To read." });
    }
    expect(declared({}).declaration?.sites).toBeNull();
    expect(declared({ sites: {} }).declaration?.sites).toEqual({});
  });

  it.each([
    "*.example.com",
    "https://example.com",
    "example.com/path",
    "me@example.com",
    "example.com:443",
    "Example.com",
    "example.com.",
    "bücher.example",
    "93.184.215.14",
    "[2001:db8::1]",
    "0x7f.1",
    "nas",
    "",
  ])("are refused when written as %j", (site) => {
    expect(naming(site).declaration).toBeUndefined();
  });

  it(`are at most ${NAMED_SITES}, each with a reason`, () => {
    expect(declared({ sites: many(NAMED_SITES) }).declaration).toBeDefined();
    expect(declared({ sites: many(NAMED_SITES + 1) }).declaration).toBeUndefined();
    expect(declared({ sites: { "a.example": "" } }).declaration).toBeUndefined();
    expect(declared({ sites: ["a.example"] }).declaration).toBeUndefined();
  });

  it("must be there once it asks for a private reading", () => {
    const access = { "read-tasks": "To list them." };
    expect(declared({ access }).declaration).toBeDefined();
    const refused = declared({ access }, readsTasks);
    expect("problems" in refused && refused.problems.join()).toContain(
      "A tool that reads private things names the sites it uses.",
    );
    expect(declared({ access, sites: {} }, readsTasks).declaration).toBeDefined();
  });

  it("past the most listed go by the name the contract tells", () => {
    expect(OTHER_SITES).toBe(SHELF_TOOL_OTHER_SITES);
  });
});

describe("a version that asks to read repositories", () => {
  it("names its sites, or is refused", () => {
    const access = { "read-repository": "To list the releases." };
    expect(declared({ access }).declaration).toBeUndefined();
    expect(declared({ access, sites: {} }).declaration).toBeDefined();
  });
});
