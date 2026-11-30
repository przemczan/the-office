import { describe, expect, it } from "vitest";
import { directoryChange } from "./directory-change.js";
import { simpleCommands } from "./shell-commands.js";

function changeOf(commandLine: string) {
  const [command] = simpleCommands(commandLine);
  if (command === undefined) throw new Error(`No command in ${commandLine}`);
  return directoryChange(command);
}

describe("directoryChange", () => {
  it.each([
    ["cd apps/web", "apps/web"],
    ["cd -P -- ../x", "../x"],
    ["pushd src", "src"],
    ["builtin cd src", "src"],
  ])("reads where %s goes", (commandLine, path) => {
    expect(changeOf(commandLine)).toEqual({ kind: "to", path });
  });

  it("goes home on a bare cd, and doesn't follow cd -", () => {
    expect(changeOf("cd")).toEqual({ kind: "home" });
    expect(changeOf("cd -")).toEqual({ kind: "unknown" });
  });

  it("leaves other commands where they are", () => {
    expect(changeOf("cat cd")).toEqual({ kind: "none" });
    expect(changeOf("echo cd src")).toEqual({ kind: "none" });
  });
});
