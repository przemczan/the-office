import { describe, expect, it } from "vitest";
import { readDeclaration } from "./declaration.js";
import { secretValueProblem } from "./tool-secret.js";

const KEY = { site: "api.example.com", header: "Authorization", why: "To read the prices." };

const file = (path: string, text: string) => ({
  path,
  content: new TextEncoder().encode(text),
  fetchedFrom: null,
});

function read(declared: object) {
  const declaration = { format: 1, page: "index.html", ...declared };
  return readDeclaration([
    file("tool.json", JSON.stringify(declaration)),
    file("index.html", "<p>"),
  ]);
}

const SITES = { "api.example.com": "To read the prices." };
const HOME = { "reach-home-network": "To read the meter." };

describe("the secrets a declaration names", () => {
  it("reads one for a named site and one for a device", () => {
    const meter = { ...KEY, site: "http://192.168.1.20:8123", before: "Bearer " };
    const { declaration } = read({ sites: SITES, access: HOME, secrets: { Prices: KEY, meter } });
    expect(declaration?.secrets).toEqual({ Prices: { ...KEY, before: "" }, meter });
  });

  it.each([
    ["a site it doesn't name", { sites: {}, secrets: { Key: KEY } }, `one of the names in "sites"`],
    ["no sites", { secrets: { Key: KEY } }, `Give "sites"`],
    [
      "an internet address",
      { sites: SITES, access: HOME, secrets: { Key: { ...KEY, site: "https://api.example.com" } } },
      "A device is written by",
    ],
    [
      "a device without the home network",
      { sites: {}, secrets: { Key: { ...KEY, site: "http://192.168.1.20" } } },
      `needs "reach-home-network"`,
    ],
    [
      "a device with a path",
      { sites: {}, access: HOME, secrets: { Key: { ...KEY, site: "http://192.168.1.20/api" } } },
      `"http://192.168.1.20"`,
    ],
    [
      "a header The Office sets",
      { sites: SITES, secrets: { Key: { ...KEY, header: "Host" } } },
      "sets the header Host",
    ],
    ["no reason", { sites: SITES, secrets: { Key: { ...KEY, why: "" } } }, `needs "why"`],
    ["a name with a bracket", { sites: SITES, secrets: { "K]": KEY } }, "without [ or ]"],
    ["an unknown field", { sites: SITES, secrets: { Key: { ...KEY, value: "x" } } }, "It is {"],
    [
      "too many",
      {
        sites: SITES,
        secrets: Object.fromEntries(Array.from({ length: 11 }, (_, at) => [`Key ${at}`, KEY])),
      },
      "at most 10 secrets",
    ],
  ])("refuses %s", (_what, declared, words) => {
    const result = read(declared);
    expect(result.declaration).toBeUndefined();
    expect("problems" in result && result.problems.join("\n")).toContain(words);
  });
});

it.each([
  ["", "Type the secret."],
  ["x".repeat(4001), "A secret has at most 4000 characters."],
  ["one\ntwo", "A secret is one line."],
  ["zł", "It has a character that can't be sent in a header."],
  ["pasted ", "A secret has no space before or after it."],
  ["fine", undefined],
])("says what is wrong with the value %j", (value, problem) => {
  expect(secretValueProblem(value)).toBe(problem);
});
