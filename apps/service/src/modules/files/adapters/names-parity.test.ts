import {
  FILES_SPACE_COPY_CANCELLED_WORDS,
  filesSpaceNameProblems,
  filesSpacePathRefusals,
} from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { COPY_CANCELLED_ERROR } from "../domain/files-space-copy.js";
import { nameProblems, pathRefusals } from "../domain/names.js";

// The web checks the name rule with contracts' copy before sending; the service's domain decides.
// This holds the two equal.

const NAMES = [
  "",
  " ",
  ".",
  "..",
  "...",
  "notes",
  "notes.",
  "notes ",
  " notes",
  "  notes  ",
  "a.txt",
  ".hidden",
  ".office",
  ".OFFICE",
  "CON",
  "con",
  "con.txt",
  "Con.tar.gz",
  "NUL",
  "aux.",
  "PRN ",
  "COM1",
  "com9.log",
  "COM0",
  "LPT1",
  "lpt9.txt",
  "LPT0",
  "console",
  "a:b",
  "a*b",
  "a?b",
  "a<b",
  "a>b",
  'a"b',
  "a|b",
  "a\\b",
  "a/b",
  "tab\there",
  "new\nline",
  "nul\u0000",
  "\u007f",
  "café",
  "café",
  "日本語.txt",
  "emoji 😀.png",
  "ǅ.txt",
  "İstanbul",
  "ß",
  "x".repeat(255),
  "x".repeat(256),
  "é".repeat(127),
  "é".repeat(128),
  "é".repeat(127),
  "é".repeat(128),
  "😀".repeat(63),
  "😀".repeat(64),
  `${"x".repeat(250)}.txt`,
  `${"x".repeat(251)}.txt`,
];

const PATHS = [
  ...NAMES,
  "a/b",
  "a/b/c.txt",
  "/a",
  "a/",
  "a//b",
  "/",
  "a/./b",
  "a/../b",
  "../a",
  "a/..",
  "a/con",
  "con/a",
  "a/b:c",
  "a./b",
  ".office/x",
  "Office/.office",
  "a/.office",
  ".OFFICE/x",
  ".office ",
  "a/b ",
  `${"x".repeat(255)}/${"y".repeat(255)}/${"z".repeat(255)}/${"w".repeat(255)}`,
  `${"x".repeat(255)}/${"y".repeat(255)}/${"z".repeat(255)}/${"w".repeat(254)}`,
  `${"x".repeat(255)}/${"y".repeat(255)}/${"z".repeat(255)}/${"w".repeat(256)}`,
  `${"é".repeat(127)}/${"é".repeat(127)}/${"é".repeat(127)}/${"é".repeat(127)}/${"é".repeat(5)}`,
];

describe("the name rule in the service and in the contracts", () => {
  it.each(NAMES)("answers the same problems for the name %j", (name) => {
    expect(filesSpaceNameProblems(name)).toEqual(nameProblems(name));
  });

  it.each(PATHS)("answers the same refusals for the path %j", (path) => {
    expect(filesSpacePathRefusals(path)).toEqual(pathRefusals(path));
  });
});

describe("a cancelled copy's words in the service and in the contracts", () => {
  it("are the same", () => {
    expect(COPY_CANCELLED_ERROR).toBe(FILES_SPACE_COPY_CANCELLED_WORDS);
  });
});
