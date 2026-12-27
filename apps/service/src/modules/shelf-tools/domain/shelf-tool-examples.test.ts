import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shelfToolDetailsSchema } from "@the-office/contracts";
import { readDeclaration } from "./declaration.js";
import { referenceProblems } from "./file-references.js";
import { checkedDetails } from "./shelf-tool.js";
import { changeFiles } from "./tool-files.js";

const EXAMPLES = new URL("../../../../shelf-tool-examples/", import.meta.url);

describe("the example tools", () => {
  it.each(readdirSync(EXAMPLES))("%s passes every check of a tool an Agent makes", (example) => {
    const folder = new URL(`${example}/`, EXAMPLES);
    const details = shelfToolDetailsSchema.parse(
      JSON.parse(readFileSync(new URL("example.json", folder), "utf8")),
    );
    expect(checkedDetails(details).problems).toEqual([]);

    const files = changeFiles([], {
      write: readdirSync(new URL("files/", folder)).map((path) => ({
        path,
        text: readFileSync(new URL(`files/${path}`, folder), "utf8"),
      })),
      edit: [],
      remove: [],
    });
    expect(readDeclaration(files)).not.toHaveProperty("problems");
    expect(referenceProblems(files)).toEqual([]);
  });

  it("lists Release radar made anew beside a copy of the earlier one, whose key it doesn't take", () => {
    expect(readdirSync(EXAMPLES)).toContain("project-release-radar");
    expect(readdirSync(EXAMPLES)).not.toContain("release-radar");
  });
});
