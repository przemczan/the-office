import { describe, expect, it } from "vitest";
import { readDeclaration } from "./declaration.js";
import { referenceProblems } from "./file-references.js";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import { changeFiles, pathProblem, textOf, type FilesChange, type ToolFile } from "./tool-files.js";

const file = (path: string, text: string): ToolFile => ({
  path,
  content: new TextEncoder().encode(text),
  fetchedFrom: null,
});
const NOTHING: FilesChange = { write: [], edit: [], remove: [] };

function reasonsOf(files: readonly ToolFile[], change: Partial<FilesChange>): readonly string[] {
  try {
    changeFiles(files, { ...NOTHING, ...change });
  } catch (error) {
    if (error instanceof ShelfToolRefused) return error.reasons;
    throw error;
  }
  return [];
}

describe("changeFiles", () => {
  it("writes, edits and deletes in one change and leaves the other files as they were", () => {
    const before = [file("a.js", "one two"), file("b.js", "b"), file("c.js", "c")];
    const after = changeFiles(before, {
      write: [{ path: "lib/d.js", text: "d" }],
      edit: [{ path: "a.js", edits: [{ oldText: "two", newText: "$& three" }] }],
      remove: ["b.js"],
    });
    expect(after.map((each) => [each.path, textOf(each)])).toEqual([
      ["a.js", "one $& three"],
      ["c.js", "c"],
      ["lib/d.js", "d"],
    ]);
    expect(textOf(before[0]!)).toBe("one two");
  });

  it("names every problem at once", () => {
    expect(
      reasonsOf([file("a.js", "x x")], {
        write: [
          { path: "../out.js", text: "" },
          { path: "Office.js", text: "" },
          { path: "big.js", text: "é".repeat(16 * 1024 + 1) },
        ],
        edit: [{ path: "a.js", edits: [{ oldText: "x", newText: "y" }] }],
        remove: ["none.js"],
      }),
    ).toHaveLength(5);
  });

  it.each([
    "/a.js",
    "a//b.js",
    "./a.js",
    ".hidden",
    "a/../b.js",
    "a b.js",
    "a\\b.js",
    "a%2e.js",
    "",
  ])("refuses the path %j", (path) => {
    expect(reasonsOf([], { write: [{ path, text: "" }] })).toHaveLength(1);
  });

  it("refuses paths that differ only by case, a file named twice and too many files", () => {
    expect(reasonsOf([file("a.js", "")], { write: [{ path: "A.js", text: "" }] })).toHaveLength(1);
    expect(
      reasonsOf([file("a.js", "")], { write: [{ path: "a.js", text: "" }], remove: ["a.js"] }),
    ).toHaveLength(1);
    const write = Array.from({ length: 101 }, (_, index) => ({ path: `${index}.js`, text: "" }));
    expect(reasonsOf([], { write })).toEqual(["A tool holds at most 100 files."]);
  });
});

function declared(value: unknown) {
  return readDeclaration([file("tool.json", JSON.stringify(value)), file("index.html", "")]);
}

describe("readDeclaration", () => {
  it("reads what is declared, and what a field left out means", () => {
    expect(declared({ format: 1, page: "index.html" })).toEqual({
      declaration: {
        format: 1,
        page: "index.html",
        dataFormat: 1,
        access: {},
        background: null,
        sites: null,
        secrets: {},
      },
    });
    const access = { "reach-home-network": "To read the meter." };
    expect(declared({ format: 1, page: "index.html", dataFormat: 2, access })).toEqual({
      declaration: {
        format: 1,
        page: "index.html",
        dataFormat: 2,
        access,
        background: null,
        sites: null,
        secrets: {},
      },
    });
  });

  it("refuses what this release can't give a tool, naming it", () => {
    expect(
      declared({ format: 1, page: "index.html", access: { "read-secrets": "x" }, schedule: {} }),
    ).toEqual({
      problems: [
        'tool.json has "schedule", which this Office doesn\'t know.',
        'tool.json asks for "read-secrets", which this Office doesn\'t know. A tool may ask for: read-projects, read-tasks, read-initiatives, read-ideas, read-stats, read-repository, read-threads, read-attachments, read-installed-app-status, read-installed-app-logs, create-ideas, create-tasks, change-work, start-tasks, ask-people, own-folder, reach-home-network, send-notifications, open-records.',
      ],
    });
  });

  it.each([
    ["a newer format", { format: 2, page: "index.html" }],
    ["no format", { page: "index.html" }],
    ["a page that isn't there", { format: 1, page: "other.html" }],
    ["a page that isn't HTML", { format: 1, page: "tool.json" }],
    ["a data format that isn't a whole number", { format: 1, page: "index.html", dataFormat: 0 }],
    [
      "access without a reason",
      { format: 1, page: "index.html", access: { "reach-home-network": " " } },
    ],
    ["no object", []],
  ])("refuses %s", (_, value) => {
    expect(declared(value)).toMatchObject({ problems: [expect.any(String)] });
  });

  it("refuses a tool without one", () => {
    expect(readDeclaration([])).toMatchObject({ problems: [expect.any(String)] });
  });
});

describe("referenceProblems", () => {
  it("accepts the tool's own files, The Office's and what is inline", () => {
    expect(
      referenceProblems([
        file(
          "index.html",
          '<link rel="stylesheet" href="office.css"><img src="data:image/png;base64,AA=="><script type="module" src="./js/main.js?1"></script><!-- <script src="gone.js"></script> -->',
        ),
        file("js/main.js", 'import { a } from "./a.js";\nimport "../office.js";\n'),
        file("js/a.js", "/*\nimport './gone.js'\n*/\nexport const a = 1;"),
        file("look.css", "body { background: url(#shape) }"),
      ]),
    ).toEqual([]);
  });

  it("names each file that is missing, outside the tool or elsewhere", () => {
    expect(
      referenceProblems([
        file("index.html", '<script src="https://cdn.example/x.js"></script><img src="/logo.png">'),
        file("main.js", 'import {\n  a,\n} from "./a.js";\nexport * from "../b.js";'),
        file("look.css", '@import "more.css";'),
      ]),
    ).toEqual([
      "index.html loads https://cdn.example/x.js, and a tool loads only its own files.",
      "index.html loads /logo.png, which isn't in the tool.",
      "main.js loads ./a.js, which isn't in the tool.",
      "main.js loads ../b.js, which isn't in the tool.",
      "look.css loads more.css, which isn't in the tool.",
    ]);
  });
});

describe("a module's imports", () => {
  it("are refused by a bare name, which no browser finds", () => {
    const split = file("split.js", "export const split = 1;");
    expect(
      referenceProblems([split, file("main.js", 'import { split } from "split.js";')]),
    ).toEqual(['main.js imports "split.js". Start its path with "./" or "../".']);
    expect(
      referenceProblems([split, file("js/main.js", 'import { split } from "../split.js";')]),
    ).toEqual([]);
  });
});

describe("pathProblem", () => {
  it("keeps The Office's own names, its fonts' folder among them, from every tool", () => {
    for (const path of ["office.css", "Office.js", "office-fonts/mine.woff2"]) {
      expect(pathProblem(path)).toContain("The Office's own file");
    }
    expect(pathProblem("js/office.js")).toBeUndefined();
  });
});
