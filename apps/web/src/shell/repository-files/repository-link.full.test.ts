import { describe, expect, it } from "vitest";
import { repositoryPathOf } from "./repository-link.ts";

describe("repositoryPathOf", () => {
  it.each([
    ["guide.md", "docs/README.md", "docs/guide.md"],
    ["./guide.md", "docs/README.md", "docs/guide.md"],
    ["../src/app.ts", "docs/README.md", "src/app.ts"],
    ["/src/app.ts", "docs/guides/start.md", "src/app.ts"],
    ["guides/", "docs/README.md", "docs/guides"],
    ["other.md#part", "README.md", "other.md"],
    ["other.md?plain=1", "README.md", "other.md"],
    ["my%20notes.md", "README.md", "my notes.md"],
    ["a//b/./c.md", "README.md", "a/b/c.md"],
  ])("reads %s in %s as %s", (href, fromFile, path) => {
    expect(repositoryPathOf(href, fromFile)).toBe(path);
  });

  it.each([
    "https://example.com/a.md",
    "mailto:someone@example.com",
    "//example.com/a.md",
    "#part",
    "",
    "?plain=1",
    "../../outside.md",
    "bad%E0.md",
  ])("leads %s to no path of the repository", (href) => {
    expect(repositoryPathOf(href, "docs/README.md")).toBeUndefined();
  });
});
