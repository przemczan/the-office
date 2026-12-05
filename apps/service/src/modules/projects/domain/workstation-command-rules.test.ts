import { posix } from "node:path";
import { describe, expect, it } from "vitest";
import {
  workstationCommandProblems,
  type WorkstationCommandContext,
} from "./workstation-command-rules.js";

const context: WorkstationCommandContext = {
  homeFolder: "/home/ann",
  secretPaths: ["/home/ann/.ssh", "/home/ann/.aws"],
  officeDataFolder: "/home/ann/.local/share/the-office",
  officeEnvFile: "/opt/the-office/.env",
  projectFolders: ["/srv/projects/app"],
  paths: {
    resolve: (base, path) => posix.resolve(base, path),
    isWithin: (path, folder) => path === folder || path.startsWith(`${folder}/`),
  },
};

const ALLOWED = [
  "curl -LsSf https://astral.sh/uv/install.sh | sh",
  "uv tool install ruff",
  `echo 'export PATH=$HOME/.local/bin:$PATH' >> ~/.bashrc`,
  "npm install -g pnpm && pnpm --version",
  "git -C ~/tools pull",
  "cat file.txt 2>&1 | head",
  "flatpak --user install x",
  "echo sudo",
  "bash -c 'uv --version'",
];

const REFUSED: [string, RegExp[]][] = [
  ["sudo apt install x", [/"sudo"/, /"apt"/]],
  ["ls | sudo tee x", [/"sudo"/]],
  ["echo $(sudo id)", [/"sudo"/]],
  ["echo `su -`", [/"su"/]],
  ["ls; doas ls", [/"doas"/]],
  ["xargs -n1 pkexec ls", [/"pkexec"/]],
  ["FOO=1 env A=2 run0 ls", [/"run0"/]],
  ["/usr/bin/sudo ls", [/"sudo"/]],
  ['bash -c "sudo ls"', [/"sudo"/]],
  ["sh -lc 'ls && sudo ls'", [/"sudo"/]],
  ["find . -exec sudo rm {} ;", [/"sudo"/]],
  ["apt-get install x", [/"apt-get"/]],
  ["nohup dnf install x &", [/"dnf"/]],
  ["flatpak --system install x", [/flatpak --system/]],
  ["cat ~/.ssh/id_ed25519", [/\/home\/ann\/\.ssh/]],
  ["cat $HOME/.aws/credentials", [/\.aws/]],
  ["cat ${HOME}/.ssh/x", [/\.ssh/]],
  ["tool --config=~/.ssh/config", [/\.ssh/]],
  ["ls .ssh", [/\.ssh/]],
  ["echo hi > ~/.ssh/authorized_keys", [/\.ssh/]],
  ["ls /home/ann/.local/share/the-office/worktrees", [/the-office/]],
  ["cat /opt/the-office/.env", [/\.env/]],
  ["ls /srv/projects/app/src", [/\/srv\/projects\/app/]],
  ["git -C x push origin main", [/git push/]],
  ["git push", [/git push/]],
  ["git -c a=b push", [/git push/]],
];

describe("workstationCommandProblems", () => {
  it.each(ALLOWED)("allows %s", (line) => {
    expect(workstationCommandProblems(line, context)).toEqual([]);
  });

  it.each(REFUSED)("refuses %s", (line, reasons) => {
    const problems = workstationCommandProblems(line, context);
    expect(problems.length).toBeGreaterThanOrEqual(reasons.length);
    for (const reason of reasons) {
      expect(problems.some((problem) => reason.test(problem))).toBe(true);
    }
  });

  it("gives both reasons for a root package manager, once each", () => {
    expect(workstationCommandProblems("sudo apt install x", context)).toHaveLength(2);
  });
});
