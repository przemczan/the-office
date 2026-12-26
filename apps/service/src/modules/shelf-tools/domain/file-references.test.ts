import { describe, expect, it } from "vitest";
import { referenceProblems } from "./file-references.js";
import type { ToolFile } from "./tool-files.js";

const file = (path: string, text: string): ToolFile => ({
  path,
  content: new TextEncoder().encode(text),
  fetchedFrom: null,
});

const filled = (part: string) => part.repeat(Math.ceil((2 * 1024 * 1024) / part.length));

describe("what a tool's files load", () => {
  it("is in the tool, by a relative path", () => {
    expect(
      referenceProblems([
        file(
          "index.html",
          `<!-- <script src="old.js"></script> --><script type="module" src="parts/main.js"></script>
           <link rel="stylesheet" href="office.css"><img src="data:image/png;base64,AA">`,
        ),
        file("parts/main.js", `import { split } from "../split.js";\n/* import "./gone.js" */`),
        file("split.js", `export const split = "import x from 'y'";`),
        file("look.css", `p { background: url(split.js) }`),
      ]),
    ).toEqual([]);
  });

  it("is refused by its name when it is missing, elsewhere or bare", () => {
    expect(
      referenceProblems([
        file("index.html", `<script src="https://cdn.example/a.js"></script><img src="no.png">`),
        file("main.js", `import {\n  chart\n} from "chart";\nexport * from "/npm/chart.js";`),
        file("look.css", `@import "//cdn.example/a.css";`),
      ]),
    ).toEqual([
      "index.html loads https://cdn.example/a.js, and a tool loads only its own files.",
      "index.html loads no.png, which isn't in the tool.",
      `main.js imports "chart". Start its path with "./" or "../".`,
      "main.js loads /npm/chart.js, which isn't in the tool.",
      "look.css loads //cdn.example/a.css, and a tool loads only its own files.",
    ]);
  });

  it("is found in a fetched file of 2 MB made to stall it, in seconds", { timeout: 20_000 }, () => {
    expect(
      referenceProblems([
        file("a.html", filled("<script ")),
        file("b.html", filled("<!--")),
        file("c.js", filled("import a\n")),
        file("d.js", filled("/*")),
        file("e.css", filled("url( ")),
        file("f.css", filled("@import ")),
      ]),
    ).toEqual([]);
  });
});
