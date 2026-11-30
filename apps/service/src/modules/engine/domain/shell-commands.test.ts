import { describe, expect, it } from "vitest";
import { programName, programWords, simpleCommands, UnreadableCommand } from "./shell-commands.js";

/** Each simple command's program and arguments. */
function bash(commandLine: string): string[][] {
  return simpleCommands(commandLine).map((command) => [...programWords(command)]);
}

describe("simpleCommands", () => {
  it("splits lists and pipelines, with quotes removed", () => {
    expect(
      bash(`git status && git commit -m "first try" | tee log; echo 'a b' || exit 1 & wait`),
    ).toEqual([
      ["git", "status"],
      ["git", "commit", "-m", "first try"],
      ["tee", "log"],
      ["echo", "a b"],
      ["exit", "1"],
      ["wait"],
    ]);
  });

  it("reads escapes, line continuations and comments as Bash does", () => {
    expect(bash("git com\\mit \\\n  --amend # git push")).toEqual([["git", "commit", "--amend"]]);
  });

  it("reads the commands of substitutions, subshells and groups", () => {
    expect(
      bash('echo "$(git commit)" `git push` && ( cd sub && git tag v1 ) && { git rm x; }'),
    ).toEqual(
      expect.arrayContaining([
        ["git", "commit"],
        ["git", "push"],
        ["git", "tag", "v1"],
        ["git", "rm", "x"],
      ]),
    );
    expect(bash("diff <(git show HEAD:a) b")).toEqual(
      expect.arrayContaining([["git", "show", "HEAD:a"]]),
    );
  });

  it("reads the scripts handed to another shell", () => {
    expect(bash(`bash -lc 'git commit -m "x"'`)).toContainEqual(["git", "commit", "-m", "x"]);
    expect(bash(`eval "git push"`)).toContainEqual(["git", "push"]);
    expect(bash(`pwsh -NoProfile -Command "git push"`)).toContainEqual(["git", "push"]);
  });

  it("finds the program behind assignments and wrappers", () => {
    expect(bash("FOO=1 env -u X BAR=2 sudo -u root nice -n 5 git push")).toEqual([["git", "push"]]);
    expect(bash("find . -name '*.orig' | xargs -n 1 git rm")).toContainEqual(["git", "rm"]);
    expect(bash("timeout 10 git fetch")).toEqual([["git", "fetch"]]);
    expect(bash("if true; then git push; fi")).toContainEqual(["git", "push"]);
  });

  it("reads a here-document's body as data, not as commands", () => {
    expect(bash("cat <<'EOF' > notes.md\ngit commit\nEOF\necho done")).toEqual([
      ["cat"],
      ["echo", "done"],
    ]);
    expect(bash("cat <<-END\n\tgit push\n\tEND\nls")).toEqual([["cat"], ["ls"]]);
  });

  it("names where a command's streams go, without duplications", () => {
    expect(simpleCommands("npm test > out.txt 2>&1 < in.txt &>> all.log")).toEqual([
      {
        words: ["npm", "test"],
        redirects: [
          { target: "out.txt", writes: true },
          { target: "in.txt", writes: false },
          { target: "all.log", writes: true },
        ],
        inMainShell: true,
      },
    ]);
  });

  it("keeps a word that only mentions git as an argument", () => {
    expect(bash(`grep -rn "git commit" . && npm run git-hooks`)).toEqual([
      ["grep", "-rn", "git commit", "."],
      ["npm", "run", "git-hooks"],
    ]);
  });

  it("refuses to read a hidden PowerShell command", () => {
    for (const commandLine of [
      "pwsh -NoProfile -enc ZwBpAHQAIABwAHUAcwBoAA==",
      "powershell -EncodedCommand ZwBpAHQA",
      "powershell -Command -",
      "pwsh -",
      `pwsh -Command "iex 'git push'"`,
      `pwsh -c "Invoke-Expression $line"`,
      `powershell -NoProfile "Start-Process git -ArgumentList push"`,
      `pwsh -c "Get-ChildItem | ForEach-Object { iex $_ }"`,
    ]) {
      expect(() => simpleCommands(commandLine)).toThrow(UnreadableCommand);
    }
  });

  it("tells which commands run in the command line's own shell", () => {
    expect(mainShellOf("cd a && ls; pwd || true")).toEqual([
      ["cd", true],
      ["ls", true],
      ["pwd", true],
      ["true", true],
    ]);
    expect(mainShellOf("cd a | cat & sleep 1")).toEqual([
      ["cd", false],
      ["cat", false],
      ["sleep", true],
    ]);
    expect(mainShellOf("(cd a) && echo $(cd b) `cd c`")).toEqual([
      ["cd", false],
      ["cd", false],
      ["cd", false],
      ["echo", true],
    ]);
    expect(mainShellOf(`bash -c "cd a"`)).toEqual([
      ["bash", true],
      ["cd", false],
    ]);
  });
});

describe("programName", () => {
  it("names a program without its folders or case", () => {
    expect(programName("/usr/bin/GIT")).toBe("git");
    expect(programName("/usr/bin/git")).toBe("git");
    expect(programName("git")).toBe("git");
  });
});

/** Each command's program, with whether it runs in the line's own shell. */
function mainShellOf(commandLine: string): (string | boolean | undefined)[][] {
  return simpleCommands(commandLine).map((command) => [command.words[0], command.inMainShell]);
}
