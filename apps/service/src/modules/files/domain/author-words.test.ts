import { expect, it } from "vitest";
import { authorWords } from "./author-words.js";

it("names the tool The Office made a change for, and The Office alone otherwise", () => {
  const tool = { id: "tool-radar", name: "Release radar" };
  expect(authorWords({ kind: "office", tool })).toBe("the tool Release radar");
  expect(authorWords({ kind: "office" })).toBe("The Office");
});
